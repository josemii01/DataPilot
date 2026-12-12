"""Reglas puras de detección de anomalías potenciales."""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence

import pytest

from src.domain.anomaly_rules import (
    ANOMALY_METHODS,
    DEFAULT_ANOMALY_THRESHOLDS,
    MODIFIED_Z_SCORE_FACTOR,
    AnomalyThresholds,
    IqrFinding,
    ModifiedZScoreFinding,
    ScaledFinding,
    iqr_deviations,
    mean,
    mean_absolute_deviation,
    median,
    median_absolute_deviation,
    modified_z_score_deviations,
    moving_average_deviations,
    population_stddev,
    quartile,
    z_score_deviations,
)

Finding = IqrFinding | ScaledFinding | ModifiedZScoreFinding

Rule = Callable[[Sequence[float], AnomalyThresholds], tuple[Finding, ...]]


def located(findings: Sequence[Finding]) -> tuple[tuple[int, float], ...]:
    """Posición y desviación de cada hallazgo, el contrato que comparten las reglas."""
    return tuple((finding.position, finding.deviation) for finding in findings)

RULES: tuple[Rule, ...] = (
    iqr_deviations,
    z_score_deviations,
    modified_z_score_deviations,
    moving_average_deviations,
)


def test_the_catalog_lists_the_four_methods_in_order() -> None:
    assert ANOMALY_METHODS == ("iqr", "z-score", "modified-z-score", "moving-average")


def test_the_default_thresholds_match_the_contract() -> None:
    assert DEFAULT_ANOMALY_THRESHOLDS == AnomalyThresholds(
        iqr_factor=1.5,
        z_score_threshold=3.0,
        modified_z_score_threshold=3.0,
        moving_average_window=3,
        moving_average_threshold=3.0,
    )


def test_the_modified_z_score_factor_is_the_documented_one() -> None:
    assert MODIFIED_Z_SCORE_FACTOR == 0.6745


def test_mean_is_the_arithmetic_mean() -> None:
    assert mean([1, 2, 3, 4]) == 2.5


def test_median_takes_the_middle_value_or_the_midpoint_of_the_two() -> None:
    assert median([3, 1, 2]) == 2
    assert median([4, 1, 3, 2]) == 2.5


def test_population_stddev_uses_the_n_divisor() -> None:
    assert population_stddev([2, 4, 4, 4, 5, 5, 7, 9]) == 2.0


def test_quartile_interpolates_between_the_ordered_values() -> None:
    assert quartile([1, 2, 3, 4], 0.25) == 1.75
    assert quartile([1, 2, 3, 4], 0.5) == 2.5
    assert quartile([1, 2, 3, 4], 0.75) == 3.25


def test_quartile_takes_the_value_at_an_exact_position() -> None:
    assert quartile([1, 2, 3], 0.25) == 1.5
    assert quartile([5], 0.75) == 5


def test_median_absolute_deviation_is_the_median_of_the_distances() -> None:
    assert median_absolute_deviation([1, 2, 3, 4, 5]) == 1


def test_mean_absolute_deviation_is_the_mean_of_the_distances() -> None:
    assert mean_absolute_deviation([1, 2, 3, 4, 5]) == 1.2


def test_iqr_flags_values_beyond_the_interpolated_bounds() -> None:
    numbers = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 100]

    assert located(iqr_deviations(numbers, DEFAULT_ANOMALY_THRESHOLDS)) == ((10, 94.0),)


def test_iqr_flags_values_below_the_lower_bound() -> None:
    numbers = [-50, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

    assert located(iqr_deviations(numbers, DEFAULT_ANOMALY_THRESHOLDS)) == ((0, -55.0),)


def test_iqr_keeps_values_sitting_on_the_bounds() -> None:
    # Con factor 0.5 los límites quedan exactamente en 1 y 4; con 0.4 se estrechan.
    assert located(iqr_deviations([1, 2, 3, 4], AnomalyThresholds(iqr_factor=0.5))) == ()
    assert located(iqr_deviations([1, 2, 3, 4], AnomalyThresholds(iqr_factor=0.4))) == (
        (0, -1.5),
        (3, 1.5),
    )


def test_z_score_flags_values_past_the_threshold_deviations() -> None:
    numbers = [0, 0, 0, 0, 0, 0, 0, 0, 0, 10]

    assert located(
        z_score_deviations(numbers, AnomalyThresholds(z_score_threshold=2.5))
    ) == ((9, 9.0),)


def test_z_score_keeps_a_value_sitting_on_the_threshold() -> None:
    # La media es 1 y la desviación poblacional 3: el 10 está justo a 3 desviaciones.
    numbers = [0, 0, 0, 0, 0, 0, 0, 0, 0, 10]

    assert located(z_score_deviations(numbers, DEFAULT_ANOMALY_THRESHOLDS)) == ()


def test_z_score_on_a_constant_column_has_no_scale() -> None:
    assert located(z_score_deviations([5, 5, 5], DEFAULT_ANOMALY_THRESHOLDS)) == ()


def test_modified_z_score_uses_the_mad_as_scale() -> None:
    numbers = [1, 2, 3, 4, 5, 6, 7, 8, 9, 100]

    assert located(
        modified_z_score_deviations(numbers, DEFAULT_ANOMALY_THRESHOLDS)
    ) == ((9, 94.5),)


def test_modified_z_score_falls_back_to_the_mean_absolute_deviation() -> None:
    # MAD cero: con el límite en cero el 4 se señalaría; el cambio de escala lo evita.
    numbers = [1, 1, 1, 1, 1, 1, 4]

    assert located(
        modified_z_score_deviations(numbers, DEFAULT_ANOMALY_THRESHOLDS)
    ) == ()


def test_modified_z_score_flags_with_the_fallback_scale_when_it_reaches() -> None:
    numbers = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 10]

    assert located(
        modified_z_score_deviations(numbers, DEFAULT_ANOMALY_THRESHOLDS)
    ) == ((11, 9.0),)


def test_modified_z_score_without_any_scale_flags_nothing() -> None:
    assert located(
        modified_z_score_deviations([7, 7, 7], DEFAULT_ANOMALY_THRESHOLDS)
    ) == ()


def test_moving_average_flags_a_jump_against_the_previous_window() -> None:
    found = moving_average_deviations([4, 5, 1, 9], DEFAULT_ANOMALY_THRESHOLDS)

    assert len(found) == 1
    assert found[0].position == 3
    assert found[0].deviation == pytest.approx(17 / 3)


def test_moving_average_needs_a_full_window_before_flagging() -> None:
    # Los tres primeros valores no tienen ventana previa completa.
    found = moving_average_deviations([4, 5, 1, 9], DEFAULT_ANOMALY_THRESHOLDS)

    assert all(finding.position >= 3 for finding in found)
    assert moving_average_deviations([4, 5, 1], DEFAULT_ANOMALY_THRESHOLDS) == ()


def test_moving_average_on_a_constant_window_flags_any_difference() -> None:
    assert located(
        moving_average_deviations([5, 5, 5, 7], DEFAULT_ANOMALY_THRESHOLDS)
    ) == ((3, 2.0),)
    assert moving_average_deviations([5, 5, 5, 5], DEFAULT_ANOMALY_THRESHOLDS) == ()


def test_moving_average_respects_its_threshold() -> None:
    found = moving_average_deviations(
        [4, 5, 1, 9], AnomalyThresholds(moving_average_threshold=10.0)
    )

    assert found == ()


def test_moving_average_needs_a_window_smaller_than_the_sequence() -> None:
    assert moving_average_deviations(
        [1, 2, 3], AnomalyThresholds(moving_average_window=5)
    ) == ()


@pytest.mark.parametrize("rule", RULES, ids=[rule.__name__ for rule in RULES])
@pytest.mark.parametrize("numbers", [[5.0], [5.0, 100.0]], ids=["one", "two"])
def test_no_rule_flags_a_short_sequence(rule: Rule, numbers: list[float]) -> None:
    assert rule(numbers, DEFAULT_ANOMALY_THRESHOLDS) == ()


def test_iqr_finding_carries_the_bounds_it_applied() -> None:
    # Columna sesgada: dos límites distintos; columna plana: los dos coinciden.
    skewed = iqr_deviations(
        [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 100], DEFAULT_ANOMALY_THRESHOLDS
    )
    flat = iqr_deviations([10] * 11 + [500], DEFAULT_ANOMALY_THRESHOLDS)

    assert len(skewed) == 1
    assert skewed[0].lower_bound == pytest.approx(-4.0)
    assert skewed[0].upper_bound == pytest.approx(16.0)
    assert len(flat) == 1
    assert flat[0].lower_bound == pytest.approx(-102.29, abs=0.01)
    assert flat[0].upper_bound == pytest.approx(122.29, abs=0.01)


def test_iqr_flags_the_known_outlier_with_a_degenerate_range() -> None:
    # Escenario 1: once 10 y un 500; Q1 = Q3 y la reserva ensancha los límites.
    numbers = [10] * 11 + [500]

    found = iqr_deviations(numbers, DEFAULT_ANOMALY_THRESHOLDS)

    assert len(found) == 1
    assert found[0].position == 11
    assert found[0].deviation == pytest.approx(490)
    assert found[0].lower_bound == pytest.approx(-102.29, abs=0.01)
    assert found[0].upper_bound == pytest.approx(122.29, abs=0.01)
    assert found[0].scale == pytest.approx(74.86, abs=0.01)
    assert found[0].scale_origin == "mean-absolute-deviation"


def test_iqr_with_a_normal_range_carries_the_interquartile_range_as_scale() -> None:
    # CB-03: con IQR normal, la señal lleva el IQR como escala y su origen.
    numbers = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 100]

    found = iqr_deviations(numbers, DEFAULT_ANOMALY_THRESHOLDS)

    assert len(found) == 1
    assert found[0].scale == pytest.approx(5.0)
    assert found[0].scale_origin == "interquartile-range"


def test_a_higher_iqr_factor_widens_the_bounds_with_the_reserve() -> None:
    # Escenario 2: con IQR cero, el factor vuelve a tener efecto y puede retirar el hallazgo.
    numbers = [10] * 11 + [500]

    wider = iqr_deviations(numbers, AnomalyThresholds(iqr_factor=6.0))

    assert len(wider) == 1
    assert wider[0].lower_bound == pytest.approx(-439.17, abs=0.01)
    assert wider[0].upper_bound == pytest.approx(459.17, abs=0.01)
    assert iqr_deviations(numbers, AnomalyThresholds(iqr_factor=7.0)) == ()


def test_a_value_close_to_the_median_is_flagged_with_the_reserve() -> None:
    # Escenario 3 y CB-06: con once 10 y un 9, la reserva es 0.15 y los límites
    # con el factor por defecto quedan en 9.77 y 10.23; el 9 se señala, en línea
    # con Z-Score y Modified Z-Score, y un factor de 6.55 retira el hallazgo.
    numbers = [10] * 11 + [9]

    found = iqr_deviations(numbers, DEFAULT_ANOMALY_THRESHOLDS)

    assert len(found) == 1
    assert found[0].position == 11
    assert found[0].deviation == pytest.approx(-1.0)
    assert found[0].lower_bound == pytest.approx(9.7708, abs=0.01)
    assert found[0].upper_bound == pytest.approx(10.2292, abs=0.01)
    assert found[0].scale == pytest.approx(0.15278, abs=0.01)
    assert found[0].scale_origin == "mean-absolute-deviation"
    assert iqr_deviations(numbers, AnomalyThresholds(iqr_factor=6.55)) == ()
    assert iqr_deviations(numbers, AnomalyThresholds(iqr_factor=6.54)) != ()
    assert located(z_score_deviations(numbers, DEFAULT_ANOMALY_THRESHOLDS)) == (
        (11, -0.9166666666666661),
    )
    assert located(modified_z_score_deviations(numbers, DEFAULT_ANOMALY_THRESHOLDS)) == (
        (11, -1.0),
    )


def test_iqr_on_a_constant_column_flags_nothing() -> None:
    # CB-02: todos iguales; la reserva también cero no inventa hallazgos.
    assert iqr_deviations([7] * 12, DEFAULT_ANOMALY_THRESHOLDS) == ()


def test_z_score_finding_carries_its_scale() -> None:
    numbers = [0, 0, 0, 0, 0, 0, 0, 0, 0, 10]

    found = z_score_deviations(numbers, AnomalyThresholds(z_score_threshold=2.5))

    assert len(found) == 1
    assert found[0].scale == pytest.approx(3.0)


def test_modified_z_score_finding_carries_the_median_absolute_deviation() -> None:
    numbers = [1, 2, 3, 4, 5, 6, 7, 8, 9, 100]

    found = modified_z_score_deviations(numbers, DEFAULT_ANOMALY_THRESHOLDS)

    assert len(found) == 1
    assert found[0].scale == pytest.approx(2.5)
    assert found[0].scale_origin == "median-absolute-deviation"


def test_modified_z_score_finding_carries_the_mean_absolute_deviation_as_reserve() -> None:
    # MAD cero: la escala de reserva es la desviación absoluta media.
    numbers = [1] * 11 + [10]

    found = modified_z_score_deviations(numbers, DEFAULT_ANOMALY_THRESHOLDS)

    assert len(found) == 1
    assert found[0].scale == pytest.approx(1.375)
    assert found[0].scale_origin == "mean-absolute-deviation"


def test_moving_average_finding_carries_the_window_scale() -> None:
    found = moving_average_deviations([4, 5, 1, 9], DEFAULT_ANOMALY_THRESHOLDS)

    assert len(found) == 1
    assert found[0].scale == pytest.approx(math.sqrt(26 / 9))


def test_moving_average_constant_window_carries_a_zero_scale() -> None:
    found = moving_average_deviations([5, 5, 5, 7], DEFAULT_ANOMALY_THRESHOLDS)

    assert len(found) == 1
    assert found[0].scale == 0
