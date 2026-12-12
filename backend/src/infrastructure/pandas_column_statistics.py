"""Estadísticas de columna con Pandas y NumPy.

Numérica: media, mediana, mínimo, máximo y desviación muestral (ddof=1), nula
con un solo valor. Categórica: recuentos con tope, por frecuencia descendente
y empates por primera aparición. Temporal: fecha mínima y máxima.
"""

from __future__ import annotations

from datetime import date
from typing import Sequence

import numpy as np
import pandas as pd

from src.application.profile_sheet import CategoricalCount, NumericStatistics, TemporalSpan


class PandasColumnStatistics:
    """Implementa el puerto ColumnStatistics con Pandas y NumPy."""

    def numeric_statistics(self, values: Sequence[float]) -> NumericStatistics:
        """Estadísticas de la columna numérica, sin redondeo."""
        numbers = np.asarray(list(values), dtype="float64")
        if numbers.size == 0:
            raise ValueError("numeric statistics need at least one value")
        return NumericStatistics(
            mean=float(np.mean(numbers)),
            median=float(np.median(numbers)),
            minimum=float(np.min(numbers)),
            maximum=float(np.max(numbers)),
            std=float(np.std(numbers, ddof=1)) if numbers.size > 1 else None,
            total=float(numbers.sum()),
        )

    def categorical_counts(self, labels: Sequence[str], limit: int) -> tuple[CategoricalCount, ...]:
        """Recuentos por valor, con tope y empates por primera aparición."""
        series = pd.Series(list(labels), dtype="object")
        first_seen: dict[object, int] = {}
        for position, label in enumerate(series):
            first_seen.setdefault(label, position)
        counts = series.value_counts(sort=False)
        ordered = sorted(counts.items(), key=lambda item: (-int(item[1]), first_seen[item[0]]))
        return tuple(CategoricalCount(value=str(label), count=int(count)) for label, count in ordered[:limit])

    def temporal_span(self, dates: Sequence[date]) -> TemporalSpan:
        """Fecha mínima y máxima de la columna temporal."""
        if len(dates) == 0:
            return TemporalSpan(min_date=None, max_date=None)
        series = pd.Series(pd.to_datetime(list(dates)))
        return TemporalSpan(min_date=series.min().date(), max_date=series.max().date())
