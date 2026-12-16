"""Caso de uso: comparar periodos de la hoja activa.

Recibe el payload de siete campos, la granularidad y, si vienen, dos
intervalos. Detecta la columna temporal y la medida con el criterio de
clasificación de celdas de la fase 3, recorre las filas de datos una sola vez y
agrega la medida por periodo. Sin columna temporal o sin columna numérica no
devuelve comparaciones ni inventa fechas ni valores.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Callable, Sequence

from src.application.sheet_payload import SheetPayload
from src.domain.column_type import (
    ClassifiedCell,
    ColumnType,
    DateTextParser,
    classify_cell,
    column_type_of,
)
from src.domain.period_comparison import (
    PERIOD_COMPARISON_KINDS,
    PeriodGranularity,
    PeriodIntervals,
    PeriodKey,
    interval_contains,
    interval_label,
    period_key,
    period_label,
    period_value,
    previous_period_key,
    variation,
)
from src.domain.sheet_profile import cell_at, column_names

_LATEST_KIND = PERIOD_COMPARISON_KINDS[0]
_INTERVALS_KIND = PERIOD_COMPARISON_KINDS[1]


@dataclass(frozen=True)
class PeriodValue:
    """Valor y recuento de filas de un periodo, con su etiqueta."""

    period: str
    value: float | None
    rows: int


@dataclass(frozen=True)
class PeriodComparison:
    """Comparación entre el periodo actual y el anterior del calendario."""

    kind: str
    current: PeriodValue
    previous: PeriodValue
    absolute_change: float | None
    percentage_change: float | None


@dataclass(frozen=True)
class SheetPeriodComparison:
    """Comparaciones de la hoja y columnas usadas como fecha y medida."""

    sheet_name: str
    address: str
    date_column: str | None
    measure_column: str | None
    comparisons: tuple[PeriodComparison, ...]


ComparePeriods = Callable[
    [SheetPayload, PeriodGranularity, PeriodIntervals | None], SheetPeriodComparison
]

_DatedMeasure = tuple[date, float | None]
_ClassifiedRow = tuple[ClassifiedCell | None, ...]


def compare_periods(
    payload: SheetPayload,
    granularity: PeriodGranularity,
    intervals: PeriodIntervals | None,
    date_text: DateTextParser,
    *,
    measure_column_index: int | None = None,
) -> SheetPeriodComparison:
    """Compara los periodos de la hoja con las reglas de dominio."""
    first_data_row = 1 if payload.has_header else 0
    names = _column_names(payload)
    classified_rows = _classified_rows(payload, date_text, first_data_row)
    column_types = _column_types(classified_rows, payload.column_count)
    date_index = _first_column_index(column_types, ColumnType.TEMPORAL)
    measure_index = (
        measure_column_index
        if measure_column_index is not None
        else _first_column_index(column_types, ColumnType.NUMERIC)
    )
    if measure_index is not None and (
        measure_index < 0 or measure_index >= len(column_types)
    ):
        measure_index = None
    elif measure_index is not None and column_types[measure_index] is not ColumnType.NUMERIC:
        measure_index = None
    date_column = names[date_index] if date_index is not None else None
    measure_column = names[measure_index] if measure_index is not None else None
    if date_index is None or measure_index is None:
        return SheetPeriodComparison(
            sheet_name=payload.sheet_name,
            address=payload.address,
            date_column=date_column,
            measure_column=measure_column,
            comparisons=(),
        )
    dated_measures = _dated_measures(classified_rows, date_index, measure_index)
    return SheetPeriodComparison(
        sheet_name=payload.sheet_name,
        address=payload.address,
        date_column=date_column,
        measure_column=measure_column,
        comparisons=_comparisons(dated_measures, granularity, intervals),
    )


def _classified_rows(
    payload: SheetPayload,
    date_text: DateTextParser,
    first_data_row: int,
) -> tuple[_ClassifiedRow, ...]:
    """Clasifica una sola vez las filas de datos de la hoja."""
    return tuple(
        tuple(
            classify_cell(
                cell_at(_grid_row(payload.values, row_index), index),
                _text_cell(payload, row_index, index),
                date_text,
            )
            for index in range(payload.column_count)
        )
        for row_index in range(first_data_row, payload.row_count)
    )


def _dated_measures(
    classified_rows: Sequence[_ClassifiedRow],
    date_index: int,
    measure_index: int,
) -> list[_DatedMeasure]:
    """Fechas válidas con su medida numérica o nula, sin repetir la clasificación."""
    dated: list[_DatedMeasure] = []
    for row in classified_rows:
        date_cell = row[date_index]
        if (
            date_cell is None
            or date_cell.column_type is not ColumnType.TEMPORAL
            or date_cell.moment is None
        ):
            continue
        measure_cell = row[measure_index]
        number = (
            measure_cell.number
            if measure_cell is not None and measure_cell.column_type is ColumnType.NUMERIC
            else None
        )
        dated.append((date_cell.moment, number))
    return dated


def _comparisons(
    dated_measures: Sequence[_DatedMeasure],
    granularity: PeriodGranularity,
    intervals: PeriodIntervals | None,
) -> tuple[PeriodComparison, ...]:
    comparisons: list[PeriodComparison] = []
    latest = _latest_comparison(dated_measures, granularity)
    if latest is not None:
        comparisons.append(latest)
    if intervals is not None:
        comparisons.append(_interval_comparison(dated_measures, intervals))
    return tuple(comparisons)


def _latest_comparison(
    dated_measures: Sequence[_DatedMeasure],
    granularity: PeriodGranularity,
) -> PeriodComparison | None:
    """Periodo más reciente de la hoja frente al anterior del calendario."""
    totals_by_period: dict[PeriodKey, list[float]] = {}
    for moment, number in dated_measures:
        bucket = totals_by_period.setdefault(period_key(moment, granularity), [])
        if number is not None:
            bucket.append(number)
    if not totals_by_period:
        return None
    latest_key = max(totals_by_period)
    previous_key = previous_period_key(latest_key, granularity)
    return _comparison(
        _LATEST_KIND,
        _period_value(period_label(latest_key, granularity), totals_by_period.get(latest_key, [])),
        _period_value(period_label(previous_key, granularity), totals_by_period.get(previous_key, [])),
    )


def _interval_comparison(
    dated_measures: Sequence[_DatedMeasure],
    intervals: PeriodIntervals,
) -> PeriodComparison:
    """Comparación que agrega las filas dentro de cada intervalo, extremos incluidos."""
    return _comparison(
        _INTERVALS_KIND,
        _interval_value(
            intervals.current_start, intervals.current_end, dated_measures
        ),
        _interval_value(
            intervals.previous_start, intervals.previous_end, dated_measures
        ),
    )


def _interval_value(
    start: date,
    end: date,
    dated_measures: Sequence[_DatedMeasure],
) -> PeriodValue:
    numbers = [
        number
        for moment, number in dated_measures
        if number is not None and interval_contains(moment, start, end)
    ]
    return _period_value(interval_label(start, end), numbers)


def _period_value(period: str, numbers: Sequence[float]) -> PeriodValue:
    totals = period_value(numbers)
    return PeriodValue(period=period, value=totals.value, rows=totals.rows)


def _comparison(kind: str, current: PeriodValue, previous: PeriodValue) -> PeriodComparison:
    absolute_change, percentage_change = variation(current.value, previous.value)
    return PeriodComparison(
        kind=kind,
        current=current,
        previous=previous,
        absolute_change=absolute_change,
        percentage_change=percentage_change,
    )


def _column_names(payload: SheetPayload) -> tuple[str, ...]:
    header_row = 0 if payload.has_header else None
    return column_names(
        _grid_row(payload.text, header_row),
        _grid_row(payload.values, header_row),
        payload.column_count,
    )


def _column_types(
    classified_rows: Sequence[_ClassifiedRow], column_count: int
) -> tuple[ColumnType, ...]:
    """Tipo mayoritario de cada columna, ya clasificada en la pasada única."""
    return tuple(
        column_type_of([row[index] for row in classified_rows])
        for index in range(column_count)
    )


def _first_column_index(
    column_types: Sequence[ColumnType], wanted: ColumnType
) -> int | None:
    """Primera columna del tipo pedido, o nada si no hay ninguna."""
    for index, column_type in enumerate(column_types):
        if column_type is wanted:
            return index
    return None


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
