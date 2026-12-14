"""Caso de uso: diagnosticar la calidad de la hoja activa.

Recibe el payload de siete campos y devuelve el resumen por tipo de incidencia
y la lista de incidencias con columna, fila 1-based y motivo. La primera fila
nombra las columnas y el diagnóstico usa solo las filas restantes. Todo el
cálculo es determinista: incidencias ordenadas por fila, índice de columna y
orden del catálogo de tipos.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Callable

from src.application.sheet_payload import SheetPayload
from src.domain.column_type import (
    ColumnType,
    DateTextParser,
    classify_cell,
    column_type_of,
    is_empty_cell,
)
from src.domain.quality_rules import (
    QUALITY_ISSUE_TYPES,
    category_key,
    comparable_cell,
    is_excel_error,
    text_represents_number,
)
from src.domain.sheet_profile import cell_at, column_names

NO_COLUMN_INDEX = -1

_ISSUE_TYPE_ORDER = {
    issue_type: order for order, issue_type in enumerate(QUALITY_ISSUE_TYPES)
}


@dataclass(frozen=True)
class QualityIssue:
    """Incidencia de calidad de una celda o de una fila."""

    type: str
    column: str
    row: int
    reason: str


_LocatedIssue = tuple[tuple[int, int, int], QualityIssue]


@dataclass(frozen=True)
class SheetQuality:
    """Resumen por tipo e incidencias de la hoja."""

    sheet_name: str
    address: str
    summary: Mapping[str, int]
    issues: tuple[QualityIssue, ...]


DiagnoseQuality = Callable[[SheetPayload], SheetQuality]


def diagnose_quality(payload: SheetPayload, date_text: DateTextParser) -> SheetQuality:
    """Diagnostica la calidad de la hoja con las reglas de dominio."""
    header_row = 0 if payload.has_header else None
    first_data_row = 1 if payload.has_header else 0
    names = column_names(
        _grid_row(payload.text, header_row),
        _grid_row(payload.values, header_row),
        payload.column_count,
    )
    column_types = _column_types(payload, date_text, first_data_row)
    located: list[_LocatedIssue] = []
    seen_rows: dict[tuple[object, ...], int] = {}
    for row_index in range(first_data_row, payload.row_count):
        located.extend(_cell_issues(payload, names, column_types, row_index))
        duplicate = _duplicate_issue(payload, row_index, seen_rows)
        if duplicate is not None:
            located.append(duplicate)
    for index, name in enumerate(names):
        if column_types[index] is ColumnType.CATEGORICAL:
            located.extend(
                _category_issues(payload, name, index, date_text, first_data_row)
            )
    located.sort(key=lambda located_issue: located_issue[0])
    issues = tuple(issue for _, issue in located)
    return SheetQuality(
        sheet_name=payload.sheet_name,
        address=payload.address,
        summary=_summary(issues),
        issues=issues,
    )


def _column_types(
    payload: SheetPayload,
    date_text: DateTextParser,
    first_data_row: int,
) -> tuple[ColumnType, ...]:
    """Tipo mayoritario de cada columna, con la regla del perfilado de la fase 3."""
    return tuple(
        column_type_of(
            [
                classify_cell(
                    cell_at(_grid_row(payload.values, row_index), index),
                    _text_cell(payload, row_index, index),
                    date_text,
                )
                for row_index in range(first_data_row, payload.row_count)
            ]
        )
        for index in range(payload.column_count)
    )


def _cell_issues(
    payload: SheetPayload,
    names: Sequence[str],
    column_types: Sequence[ColumnType],
    row_index: int,
) -> list[_LocatedIssue]:
    located: list[_LocatedIssue] = []
    for index, name in enumerate(names):
        issue = _cell_issue(payload, name, column_types[index], row_index, index)
        if issue is not None:
            located.append(((row_index + 1, index, _ISSUE_TYPE_ORDER[issue.type]), issue))
    return located


def _cell_issue(
    payload: SheetPayload,
    name: str,
    column_type: ColumnType,
    row_index: int,
    index: int,
) -> QualityIssue | None:
    """Incidencia de la celda: el error de Excel manda y descarta las demás reglas."""
    literal = _excel_error_literal(payload, row_index, index)
    if literal is not None:
        return QualityIssue(
            type="excel-error",
            column=name,
            row=row_index + 1,
            reason=f"La celda contiene el error de Excel {literal}.",
        )
    value = cell_at(_grid_row(payload.values, row_index), index)
    if is_empty_cell(value):
        return QualityIssue(
            type="empty-cell",
            column=name,
            row=row_index + 1,
            reason="La celda está vacía.",
        )
    if (
        column_type is ColumnType.NUMERIC
        and isinstance(value, str)
        and text_represents_number(value)
    ):
        return QualityIssue(
            type="wrong-type",
            column=name,
            row=row_index + 1,
            reason=f"El texto «{value.strip()}» debería ser un número.",
        )
    return None


def _duplicate_issue(
    payload: SheetPayload,
    row_index: int,
    seen_rows: dict[tuple[object, ...], int],
) -> _LocatedIssue | None:
    """Incidencia de una fila que repite los valores de otra anterior."""
    row = _grid_row(payload.values, row_index)
    current = tuple(
        comparable_cell(row, index) for index in range(payload.column_count)
    )
    original_row = seen_rows.get(current)
    if original_row is None:
        seen_rows[current] = row_index + 1
        return None
    issue = QualityIssue(
        type="duplicate-row",
        column="",
        row=row_index + 1,
        reason=f"Repite los valores de la fila {original_row}.",
    )
    return (row_index + 1, NO_COLUMN_INDEX, _ISSUE_TYPE_ORDER[issue.type]), issue


def _category_issues(
    payload: SheetPayload,
    name: str,
    index: int,
    date_text: DateTextParser,
    first_data_row: int,
) -> list[_LocatedIssue]:
    """Una incidencia por cada etiqueta posterior a la canónica de su categoría."""
    labels_by_category: dict[str, dict[str, int]] = {}
    for row_index in range(first_data_row, payload.row_count):
        if _excel_error_literal(payload, row_index, index) is not None:
            continue
        value = cell_at(_grid_row(payload.values, row_index), index)
        if is_empty_cell(value):
            continue
        classified = classify_cell(value, _text_cell(payload, row_index, index), date_text)
        if classified is None or classified.column_type is not ColumnType.CATEGORICAL:
            continue
        labels = labels_by_category.setdefault(category_key(classified.label), {})
        labels.setdefault(classified.label, row_index + 1)
    located: list[_LocatedIssue] = []
    for canonical, labels in labels_by_category.items():
        for _, row_number in list(labels.items())[1:]:
            issue = QualityIssue(
                type="inconsistent-category",
                column=name,
                row=row_number,
                reason=f"Categoría ya escrita como «{canonical}».",
            )
            located.append(((row_number, index, _ISSUE_TYPE_ORDER[issue.type]), issue))
    return located


def _excel_error_literal(payload: SheetPayload, row_index: int, index: int) -> str | None:
    """Literal de error de Excel que lleva la celda en el valor, el texto o la fórmula."""
    candidates = (
        cell_at(_grid_row(payload.values, row_index), index),
        cell_at(_grid_row(payload.text, row_index), index),
        cell_at(_grid_row(payload.formulas, row_index), index),
    )
    for candidate in candidates:
        if is_excel_error(candidate):
            return str(candidate).strip().upper()
    return None


def _summary(issues: Sequence[QualityIssue]) -> dict[str, int]:
    """Recuento por tipo con las cinco claves, a cero incluidas y en orden del catálogo."""
    counts = {issue_type: 0 for issue_type in QUALITY_ISSUE_TYPES}
    for issue in issues:
        counts[issue.type] += 1
    return counts


def _grid_row(
    grid: Sequence[Sequence[object]], index: int | None
) -> Sequence[object] | None:
    """Fila de una rejilla, o nada si no hay encabezado o la rejilla no llega."""
    if index is None:
        return None
    if index >= len(grid):
        return ()
    return grid[index]


def _text_cell(payload: SheetPayload, row_index: int, index: int) -> str | None:
    text = cell_at(_grid_row(payload.text, row_index), index)
    return text if isinstance(text, str) else None
