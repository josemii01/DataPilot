"""Reglas puras de comparación de periodos.

Agrupa fechas por mes, trimestre o año de calendario, calcula el periodo
anterior y agrega una medida numérica por suma y recuento. Las variaciones
quedan nulas cuando falta un valor o el periodo anterior suma cero: nunca hay
división por cero.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from enum import Enum
from typing import Sequence

# Catálogo compartido: el router HTTP deriva su Literal de estas tuplas y el
# add-in mantiene el mismo orden e ids en src/shared/sheetPeriods.ts.
PERIOD_GRANULARITIES = ("month", "quarter", "year")
PERIOD_COMPARISON_KINDS = ("latest", "intervals")

MONTHS_PER_YEAR = 12
MONTHS_PER_QUARTER = 3
QUARTERS_PER_YEAR = 4
PERCENTAGE_DECIMALS = 2

PeriodKey = tuple[int, ...]


class PeriodGranularity(Enum):
    """Granularidad de calendario de la comparación."""

    MONTH = "month"
    QUARTER = "quarter"
    YEAR = "year"


@dataclass(frozen=True)
class PeriodIntervals:
    """Dos intervalos de fechas con los extremos incluidos."""

    current_start: date
    current_end: date
    previous_start: date
    previous_end: date


@dataclass(frozen=True)
class PeriodTotals:
    """Suma y recuento de la medida dentro de un periodo."""

    value: float | None
    rows: int


def period_key(moment: date, granularity: PeriodGranularity) -> PeriodKey:
    """Clave comparable de la fecha según la granularidad."""
    if granularity is PeriodGranularity.MONTH:
        return (moment.year, moment.month)
    if granularity is PeriodGranularity.QUARTER:
        return (moment.year, (moment.month - 1) // MONTHS_PER_QUARTER + 1)
    return (moment.year,)


def previous_period_key(key: PeriodKey, granularity: PeriodGranularity) -> PeriodKey:
    """Periodo inmediatamente anterior del calendario, con paso de año."""
    year = key[0]
    if granularity is PeriodGranularity.MONTH:
        month = key[1]
        if month == 1:
            return (year - 1, MONTHS_PER_YEAR)
        return (year, month - 1)
    if granularity is PeriodGranularity.QUARTER:
        quarter = key[1]
        if quarter == 1:
            return (year - 1, QUARTERS_PER_YEAR)
        return (year, quarter - 1)
    return (year - 1,)


def period_label(key: PeriodKey, granularity: PeriodGranularity) -> str:
    """Etiqueta legible del periodo: YYYY-MM, YYYY-QN o YYYY."""
    if granularity is PeriodGranularity.MONTH:
        return f"{key[0]:04d}-{key[1]:02d}"
    if granularity is PeriodGranularity.QUARTER:
        return f"{key[0]:04d}-Q{key[1]}"
    return f"{key[0]:04d}"


def interval_label(start: date, end: date) -> str:
    """Etiqueta de un intervalo con extremos incluidos, en ISO."""
    return f"{start.isoformat()}..{end.isoformat()}"


def interval_contains(moment: date, start: date, end: date) -> bool:
    """La fecha cae dentro del intervalo, extremos incluidos."""
    return start <= moment <= end


def period_value(measure_numbers: Sequence[float]) -> PeriodTotals:
    """Suma y recuento de la medida; sin números, valor nulo y cero filas."""
    if not measure_numbers:
        return PeriodTotals(value=None, rows=0)
    return PeriodTotals(value=float(sum(measure_numbers)), rows=len(measure_numbers))


def variation(current: float | None, previous: float | None) -> tuple[float | None, float | None]:
    """Variación absoluta y porcentual; nulas sin valor o con anterior cero."""
    if current is None or previous is None:
        return None, None
    absolute = current - previous
    if previous == 0:
        return absolute, None
    return absolute, round(absolute / previous * 100, PERCENTAGE_DECIMALS)
