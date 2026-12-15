"""Caso de uso: detectar anomalías potenciales en la hoja activa.

Recibe el payload de siete campos y los umbrales de los métodos. Clasifica las
filas de datos en una sola pasada con el criterio de la fase 3, selecciona las
columnas de tipo numérico y aplica las cuatro reglas del dominio sobre sus
valores numéricos en orden de fila. Los hallazgos se ordenan por fila, índice
de columna y orden del catálogo de métodos. Un valor atípico es siempre una
anomalía potencial, nunca una incidencia de calidad.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass

from src.application.sheet_payload import SheetPayload
from src.domain.anomaly_rules import (
    ANOMALY_METHODS,
    MODIFIED_Z_SCORE_FACTOR,
    AnomalyThresholds,
    ScaleOrigin,
    iqr_deviations,
    mean,
    median,
    modified_z_score_deviations,
    moving_average_deviations,
    z_score_deviations,
)
from src.domain.column_type import (
    ClassifiedCell,
    ColumnType,
    DateTextParser,
    classify_cell,
    column_type_of,
)
from src.domain.sheet_profile import cell_at, column_names

_MAX_DECIMALS = 15

_METHOD_ORDER = {
    method: order for order, method in enumerate(ANOMALY_METHODS)
}

_SCALE_ORIGIN_TEXT: dict[ScaleOrigin, str] = {
    "interquartile-range": "rango intercuartílico",
    "median-absolute-deviation": "desviación absoluta mediana",
    "mean-absolute-deviation": "desviación absoluta media de reserva",
}

_ClassifiedRow = tuple[ClassifiedCell | None, ...]


@dataclass(frozen=True)
class PotentialAnomaly:
    """Hallazgo de un método sobre una celda numérica."""

    column: str
    column_index: int
    row: int
    value: float
    method: str
    deviation: float
    reason: str


@dataclass(frozen=True)
class SheetAnomalies:
    """Anomalías potenciales de la hoja."""

    sheet_name: str
    address: str
    anomalies: tuple[PotentialAnomaly, ...]


DetectAnomalies = Callable[[SheetPayload, AnomalyThresholds], SheetAnomalies]

_LocatedAnomaly = tuple[tuple[int, int, int], PotentialAnomaly]


def detect_anomalies(
    payload: SheetPayload,
    thresholds: AnomalyThresholds,
    date_text: DateTextParser,
) -> SheetAnomalies:
    """Detecta las anomalías potenciales de las columnas numéricas."""
    first_data_row = 1 if payload.has_header else 0
    names = _column_names(payload)
    classified_rows = _classified_rows(payload, date_text, first_data_row)
    column_types = _column_types(classified_rows, payload.column_count)
    located: list[_LocatedAnomaly] = []
    for index in range(payload.column_count):
        if column_types[index] is not ColumnType.NUMERIC:
            continue
        numbers, rows = _numeric_sequence(classified_rows, index, first_data_row)
        if not numbers:
            continue
        located.extend(
            _column_anomalies(names[index], index, numbers, rows, thresholds)
        )
    located.sort(key=lambda located_anomaly: located_anomaly[0])
    return SheetAnomalies(
        sheet_name=payload.sheet_name,
        address=payload.address,
        anomalies=tuple(anomaly for _, anomaly in located),
    )


def _column_names(payload: SheetPayload) -> tuple[str, ...]:
    header_row = 0 if payload.has_header else None
    return column_names(
        _grid_row(payload.text, header_row),
        _grid_row(payload.values, header_row),
        payload.column_count,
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


def _column_types(
    classified_rows: Sequence[_ClassifiedRow], column_count: int
) -> tuple[ColumnType, ...]:
    """Tipo mayoritario de cada columna, con el criterio de la fase 3."""
    return tuple(
        column_type_of([row[index] for row in classified_rows])
        for index in range(column_count)
    )


def _numeric_sequence(
    classified_rows: Sequence[_ClassifiedRow], index: int, first_data_row: int
) -> tuple[list[float], list[int]]:
    """Valores numéricos de la columna y su fila 1-based, en orden de fila."""
    numbers: list[float] = []
    rows: list[int] = []
    for offset, row in enumerate(classified_rows):
        cell = row[index]
        if (
            cell is None
            or cell.column_type is not ColumnType.NUMERIC
            or cell.number is None
        ):
            continue
        numbers.append(cell.number)
        rows.append(first_data_row + offset + 1)
    return numbers, rows


def _column_anomalies(
    name: str,
    column_index: int,
    numbers: Sequence[float],
    rows: Sequence[int],
    thresholds: AnomalyThresholds,
) -> list[_LocatedAnomaly]:
    """Aplica los cuatro métodos del catálogo a la secuencia numérica."""
    located: list[_LocatedAnomaly] = []
    column_mean = mean(numbers)
    column_median = median(numbers)
    window = thresholds.moving_average_window
    for finding in iqr_deviations(numbers, thresholds):
        value = numbers[finding.position]
        bounds = (
            f"los límites son {_number_text(finding.lower_bound)} y "
            f"{_number_text(finding.upper_bound)}."
        )
        if finding.scale_origin == "mean-absolute-deviation":
            bounds = (
                f"el rango intercuartílico es cero, así que los límites se "
                f"ensanchan con la {_SCALE_ORIGIN_TEXT[finding.scale_origin]} de "
                f"{_number_text(finding.scale)}: {bounds}"
            )
        reason = (
            f"El valor {_number_text(value)} se aleja "
            f"{_number_text(abs(finding.deviation))} de la mediana "
            f"{_number_text(column_median)} y queda fuera del rango "
            f"intercuartílico con factor {_number_text(thresholds.iqr_factor)}; "
            f"{bounds}"
        )
        located.append(
            _located_anomaly(
                name,
                column_index,
                rows[finding.position],
                value,
                "iqr",
                finding.deviation,
                reason,
            )
        )
    for finding in z_score_deviations(numbers, thresholds):
        value = numbers[finding.position]
        deviations = abs(finding.deviation) / finding.scale
        reason = (
            f"El valor {_number_text(value)} se aleja "
            f"{_number_text(abs(finding.deviation))} de la media "
            f"{_number_text(column_mean)}, {_number_text(deviations)} desviaciones "
            f"típicas poblacionales, más del umbral de "
            f"{_number_text(thresholds.z_score_threshold)}."
        )
        located.append(
            _located_anomaly(
                name,
                column_index,
                rows[finding.position],
                value,
                "z-score",
                finding.deviation,
                reason,
            )
        )
    for finding in modified_z_score_deviations(numbers, thresholds):
        value = numbers[finding.position]
        origin = _SCALE_ORIGIN_TEXT[finding.scale_origin]
        reason = (
            f"El valor {_number_text(value)} se aleja "
            f"{_number_text(abs(finding.deviation))} de la mediana "
            f"{_number_text(column_median)}; el factor {MODIFIED_Z_SCORE_FACTOR} "
            f"del score modificado, aplicado a esa distancia, supera el umbral "
            f"de {_number_text(thresholds.modified_z_score_threshold)} veces la "
            f"escala del score modificado, la {origin} de "
            f"{_number_text(finding.scale)}."
        )
        located.append(
            _located_anomaly(
                name,
                column_index,
                rows[finding.position],
                value,
                "modified-z-score",
                finding.deviation,
                reason,
            )
        )
    for finding in moving_average_deviations(numbers, thresholds):
        value = numbers[finding.position]
        reference = mean(numbers[finding.position - window : finding.position])
        if finding.scale == 0:
            reason = (
                f"El valor {_number_text(value)} se aleja "
                f"{_number_text(abs(finding.deviation))} de la media móvil "
                f"{_number_text(reference)} de la ventana de {window} valores: "
                f"la ventana no tiene dispersión, así que cualquier diferencia "
                f"se señala."
            )
        else:
            reason = (
                f"El valor {_number_text(value)} se aleja "
                f"{_number_text(abs(finding.deviation))} de la media móvil "
                f"{_number_text(reference)} de la ventana de {window} valores, "
                f"más del umbral de "
                f"{_number_text(thresholds.moving_average_threshold)} "
                f"desviaciones típicas poblacionales."
            )
        located.append(
            _located_anomaly(
                name,
                column_index,
                rows[finding.position],
                value,
                "moving-average",
                finding.deviation,
                reason,
            )
        )
    return located


def _located_anomaly(
    name: str,
    column_index: int,
    row: int,
    value: float,
    method: str,
    deviation: float,
    reason: str,
) -> _LocatedAnomaly:
    anomaly = PotentialAnomaly(
        column=name,
        column_index=column_index,
        row=row,
        value=value,
        method=method,
        deviation=deviation,
        reason=reason,
    )
    return (row, column_index, _METHOD_ORDER[method]), anomaly


def _number_text(value: float) -> str:
    """Número en prosa: entero sin decimales y el resto con los que lo distinguen.

    Sin notación científica: si dos decimales dejan la cifra en cero, se suben
    hasta que se distinga, con el tope de ``_MAX_DECIMALS``.
    """
    if float(value).is_integer():
        return f"{value:.0f}"
    for decimals in range(2, _MAX_DECIMALS + 1):
        text = f"{value:.{decimals}f}"
        if float(text) != 0.0:
            return text
    return f"{value:.{_MAX_DECIMALS}f}"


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
