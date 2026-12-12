"""Reglas puras de detección de anomalías potenciales.

Catálogo de métodos, umbrales y estadísticas deterministas sobre la secuencia
numérica de una columna. Un valor atípico es siempre una anomalía potencial,
nunca un error de calidad. Sin entrada/salida ni frameworks: la misma secuencia
produce siempre los mismos hallazgos.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Literal, Sequence

# Catálogo compartido: el router HTTP deriva su Literal de esta tupla y el
# add-in mantiene el mismo orden e ids en src/shared/sheetAnomalies.ts.
ANOMALY_METHODS = ("iqr", "z-score", "modified-z-score", "moving-average")

MODIFIED_Z_SCORE_FACTOR = 0.6745

ScaleOrigin = Literal[
    "interquartile-range",
    "median-absolute-deviation",
    "mean-absolute-deviation",
]


@dataclass(frozen=True)
class AnomalyThresholds:
    """Umbrales de los cuatro métodos, con los valores por defecto del dominio."""

    iqr_factor: float = 1.5
    z_score_threshold: float = 3.0
    modified_z_score_threshold: float = 3.0
    moving_average_window: int = 3
    moving_average_threshold: float = 3.0


DEFAULT_ANOMALY_THRESHOLDS = AnomalyThresholds()


@dataclass(frozen=True)
class IqrFinding:
    """Hallazgo del rango intercuartílico con sus límites, escala y origen."""

    position: int
    deviation: float
    lower_bound: float
    upper_bound: float
    scale: float
    scale_origin: ScaleOrigin


@dataclass(frozen=True)
class ScaledFinding:
    """Hallazgo con la escala con la que se midió su desviación."""

    position: int
    deviation: float
    scale: float


@dataclass(frozen=True)
class ModifiedZScoreFinding:
    """Hallazgo del score modificado con su escala y el origen de esa escala."""

    position: int
    deviation: float
    scale: float
    scale_origin: ScaleOrigin


def mean(numbers: Sequence[float]) -> float:
    """Media aritmética de la secuencia."""
    return sum(numbers) / len(numbers)


def median(numbers: Sequence[float]) -> float:
    """Mediana; con una longitud par, media de los dos valores centrales."""
    ordered = sorted(numbers)
    middle = len(ordered) // 2
    if len(ordered) % 2 == 1:
        return ordered[middle]
    return (ordered[middle - 1] + ordered[middle]) / 2


def population_stddev(numbers: Sequence[float]) -> float:
    """Desviación típica poblacional, con divisor n."""
    average = mean(numbers)
    return math.sqrt(
        sum((number - average) ** 2 for number in numbers) / len(numbers)
    )


def quartile(numbers: Sequence[float], fraction: float) -> float:
    """Cuartil por interpolación lineal en la posición fracción × (longitud − 1)."""
    ordered = sorted(numbers)
    position = fraction * (len(ordered) - 1)
    lower = math.floor(position)
    upper = math.ceil(position)
    if lower == upper:
        return ordered[lower]
    return ordered[lower] + (position - lower) * (ordered[upper] - ordered[lower])


def median_absolute_deviation(numbers: Sequence[float]) -> float:
    """Desviación absoluta mediana: mediana de las distancias a la mediana."""
    center = median(numbers)
    return median([abs(number - center) for number in numbers])


def mean_absolute_deviation(numbers: Sequence[float]) -> float:
    """Desviación absoluta media: media de las distancias a la media."""
    average = mean(numbers)
    return mean([abs(number - average) for number in numbers])


def iqr_deviations(
    numbers: Sequence[float], thresholds: AnomalyThresholds
) -> tuple[IqrFinding, ...]:
    """Valores fuera del rango intercuartílico, con su desviación y sus límites.

    La escala es el rango intercuartílico y, cuando es cero, la desviación
    absoluta media. Sin ninguna escala la regla no señala nada. Cada hallazgo
    lleva la escala usada y su origen.
    """
    first_quartile = quartile(numbers, 0.25)
    third_quartile = quartile(numbers, 0.75)
    scale = third_quartile - first_quartile
    scale_origin: ScaleOrigin = "interquartile-range"
    if scale == 0:
        scale = mean_absolute_deviation(numbers)
        scale_origin = "mean-absolute-deviation"
    if scale == 0:
        return ()
    lower_bound = first_quartile - thresholds.iqr_factor * scale
    upper_bound = third_quartile + thresholds.iqr_factor * scale
    center = median(numbers)
    return tuple(
        IqrFinding(
            position, value - center, lower_bound, upper_bound, scale, scale_origin
        )
        for position, value in enumerate(numbers)
        if value < lower_bound or value > upper_bound
    )


def z_score_deviations(
    numbers: Sequence[float], thresholds: AnomalyThresholds
) -> tuple[ScaledFinding, ...]:
    """Valores a más de las desviaciones típicas pedidas de la media.

    Cada hallazgo lleva la desviación típica poblacional usada como escala.
    """
    average = mean(numbers)
    scale = population_stddev(numbers)
    if scale == 0:
        return ()
    limit = thresholds.z_score_threshold * scale
    return tuple(
        ScaledFinding(position, value - average, scale)
        for position, value in enumerate(numbers)
        if abs(value - average) > limit
    )


def modified_z_score_deviations(
    numbers: Sequence[float], thresholds: AnomalyThresholds
) -> tuple[ModifiedZScoreFinding, ...]:
    """Valores a más de las escalas pedidas según el score modificado.

    La escala es el MAD y, cuando es cero, la desviación absoluta media. Sin
    ninguna escala la regla no señala nada. Cada hallazgo lleva la escala usada
    y su origen.
    """
    center = median(numbers)
    scale = median_absolute_deviation(numbers)
    scale_origin: ScaleOrigin = "median-absolute-deviation"
    if scale == 0:
        scale = mean_absolute_deviation(numbers)
        scale_origin = "mean-absolute-deviation"
    if scale == 0:
        return ()
    limit = thresholds.modified_z_score_threshold * scale
    return tuple(
        ModifiedZScoreFinding(position, value - center, scale, scale_origin)
        for position, value in enumerate(numbers)
        if MODIFIED_Z_SCORE_FACTOR * abs(value - center) > limit
    )


def moving_average_deviations(
    numbers: Sequence[float], thresholds: AnomalyThresholds
) -> tuple[ScaledFinding, ...]:
    """Valores que se separan de la media de sus valores previos.

    La referencia y la escala salen de la ventana anterior completa; los
    primeros valores de la columna, sin ventana, no se señalan. Con escala cero
    cualquier desviación distinta de cero es anomalía potencial. Cada hallazgo
    lleva la escala de su ventana.
    """
    window = thresholds.moving_average_window
    found: list[ScaledFinding] = []
    for position in range(window, len(numbers)):
        previous = numbers[position - window : position]
        reference = mean(previous)
        scale = population_stddev(previous)
        deviation = numbers[position] - reference
        if scale == 0:
            if deviation != 0:
                found.append(ScaledFinding(position, deviation, scale))
            continue
        if abs(deviation) > thresholds.moving_average_threshold * scale:
            found.append(ScaledFinding(position, deviation, scale))
    return tuple(found)
