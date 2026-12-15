"""Caso de uso: perfilar la hoja activa.

Recibe el payload de siete campos que entrega el add-in y devuelve una entrada
por columna con su tipo, sus valores únicos y las estadísticas del tipo. La
primera fila nombra las columnas; las estadísticas se calculan solo con las
celdas del tipo de la columna.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Callable, Protocol, Sequence

from src.application.sheet_payload import SheetPayload
from src.domain.column_type import (
    ClassifiedCell,
    ColumnType,
    DateTextParser,
    classify_cell,
    column_type_of,
)
from src.domain.sheet_profile import UNIQUE_SAMPLE_LIMIT, cell_at, column_names, unique_values


@dataclass(frozen=True)
class NumericStatistics:
    """Estadísticas de una columna numérica."""

    mean: float
    median: float
    minimum: float
    maximum: float
    std: float | None
    total: float


@dataclass(frozen=True)
class CategoricalCount:
    """Recuento de un valor categórico."""

    value: str
    count: int


@dataclass(frozen=True)
class TemporalSpan:
    """Rango temporal de una columna de fechas."""

    min_date: date | None
    max_date: date | None


class ColumnStatistics(Protocol):
    """Puerto de cálculo de las estadísticas de una columna."""

    def numeric_statistics(self, values: Sequence[float]) -> NumericStatistics:
        """Media, mediana, mínimo, máximo y desviación muestral."""
        ...

    def categorical_counts(self, labels: Sequence[str], limit: int) -> tuple[CategoricalCount, ...]:
        """Recuentos por valor, del más frecuente al menos y con tope."""
        ...

    def temporal_span(self, dates: Sequence[date]) -> TemporalSpan:
        """Fecha mínima y máxima."""
        ...


@dataclass(frozen=True)
class ColumnProfile:
    """Perfil de una columna listo para presentación."""

    name: str
    column_type: str
    unique_count: int
    unique_sample: tuple[object, ...]
    numeric: NumericStatistics | None = None
    categorical: tuple[CategoricalCount, ...] = ()
    temporal: TemporalSpan | None = None


@dataclass(frozen=True)
class SheetProfile:
    """Perfil de la hoja: metadatos y una entrada por columna."""

    sheet_name: str
    address: str
    columns: tuple[ColumnProfile, ...]


ProfileSheet = Callable[[SheetPayload], SheetProfile]


def profile_sheet(
    payload: SheetPayload,
    date_text: DateTextParser,
    column_statistics: ColumnStatistics,
) -> SheetProfile:
    """Perfila la hoja del payload con los adaptadores recibidos."""
    header_row = 0 if payload.has_header else None
    first_data_row = 1 if payload.has_header else 0
    names = column_names(
        _cell_row(payload.text, header_row),
        _cell_row(payload.values, header_row),
        payload.column_count,
    )
    columns = tuple(
        _column_profile(
            names[index],
            _column_cells(payload, index, date_text, first_data_row),
            column_statistics,
        )
        for index in range(payload.column_count)
    )
    return SheetProfile(sheet_name=payload.sheet_name, address=payload.address, columns=columns)


def _cell_row(
    grid: Sequence[Sequence[object]], index: int | None
) -> Sequence[object] | None:
    """Fila de una rejilla, o nada si no hay encabezado o la rejilla no llega."""
    if index is None:
        return None
    if index >= len(grid):
        return ()
    return grid[index]


def _column_cells(
    payload: SheetPayload,
    index: int,
    date_text: DateTextParser,
    first_data_row: int,
) -> list[ClassifiedCell | None]:
    return [
        classify_cell(
            cell_at(_cell_row(payload.values, row), index),
            _text_cell(payload, row, index),
            date_text,
        )
        for row in range(first_data_row, payload.row_count)
    ]


def _text_cell(payload: SheetPayload, row: int, index: int) -> str | None:
    text = cell_at(_cell_row(payload.text, row), index)
    return text if isinstance(text, str) else None


def _column_profile(
    name: str,
    cells: Sequence[ClassifiedCell | None],
    column_statistics: ColumnStatistics,
) -> ColumnProfile:
    column_type = column_type_of(cells)
    typed_cells = [cell for cell in cells if cell is not None and cell.column_type is column_type]
    if column_type is ColumnType.NUMERIC:
        numbers = [cell.number for cell in typed_cells if cell.number is not None]
        sample = unique_values(numbers)
        return ColumnProfile(
            name=name,
            column_type=column_type.value,
            unique_count=sample.count,
            unique_sample=sample.sample,
            numeric=column_statistics.numeric_statistics(numbers),
        )
    if column_type is ColumnType.TEMPORAL:
        moments = [cell.moment for cell in typed_cells if cell.moment is not None]
        sample = unique_values([moment.isoformat() for moment in moments])
        return ColumnProfile(
            name=name,
            column_type=column_type.value,
            unique_count=sample.count,
            unique_sample=sample.sample,
            temporal=column_statistics.temporal_span(moments),
        )
    labels = [cell.label for cell in typed_cells]
    sample = unique_values(labels)
    return ColumnProfile(
        name=name,
        column_type=column_type.value,
        unique_count=sample.count,
        unique_sample=sample.sample,
        categorical=column_statistics.categorical_counts(labels, UNIQUE_SAMPLE_LIMIT),
    )
