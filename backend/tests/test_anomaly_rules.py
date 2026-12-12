"""Reglas puras de detección de anomalías potenciales."""

from __future__ import annotations

from collections.abc import Callable, Sequence

import pytest

from src.domain.anomaly_rules import (
    ANOMALY_METHODS,
    DEFAULT_ANOMALY_THRESHOLDS,
    MODIFIED_Z_SCORE_FACTOR,
    AnomalyThresholds,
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

Rule = Callable[[Sequence[float], AnomalyThresholds], tuple[tuple[int, float], ...]]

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

    assert iqr_deviations(numbers, DEFAULT_ANOMALY_THRESHOLDS) == ((10, 94.0),)


def test_iqr_flags_values_below_the_lower_bound() -> None:
    numbers = [-50, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

    assert iqr_deviations(numbers, DEFAULT_ANOMALY_THRESHOLDS) == ((0, -55.0),)


def test_iqr_keeps_values_sitting_on_the_bounds() -> None:
    # Con factor 0.5 los límites quedan exactamente en 1 y 4; con 0.4 se estrechan.
    assert iqr_deviations([1, 2, 3, 4], AnomalyThresholds(iqr_factor=0.5)) == ()
    assert iqr_deviations([1, 2, 3, 4], AnomalyThresholds(iqr_factor=0.4)) == (
        (0, -1.5),
        (3, 1.5),
    )


def test_z_score_flags_values_past_the_threshold_deviations() -> None:
    numbers = [0, 0, 0, 0, 0, 0, 0, 0, 0, 10]

    assert z_score_deviations(
        numbers, AnomalyThresholds(z_score_threshold=2.5)
    ) == ((9, 9.0),)


def test_z_score_keeps_a_value_sitting_on_the_threshold() -> None:
    # La media es 1 y la desviación poblacional 3: el 10 está justo a 3 desviaciones.
    numbers = [0, 0, 0, 0, 0, 0, 0, 0, 0, 10]

    assert z_score_deviations(numbers, DEFAULT_ANOMALY_THRESHOLDS) == ()


def test_z_score_on_a_constant_column_has_no_scale() -> None:
    assert z_score_deviations([5, 5, 5], DEFAULT_ANOMALY_THRESHOLDS) == ()


def test_modified_z_score_uses_the_mad_as_scale() -> None:
    numbers = [1, 2, 3, 4, 5, 6, 7, 8, 9, 100]

    assert modified_z_score_deviations(numbers, DEFAULT_ANOMALY_THRESHOLDS) == (
        (9, 94.5),
    )


def test_modified_z_score_falls_back_to_the_mean_absolute_deviation() -> None:
    # MAD cero: con el límite en cero el 4 se señalaría; el cambio de escala lo evita.
    numbers = [1, 1, 1, 1, 1, 1, 4]

    assert modified_z_score_deviations(numbers, DEFAULT_ANOMALY_THRESHOLDS) == ()


def test_modified_z_score_flags_with_the_fallback_scale_when_it_reaches() -> None:
    numbers = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 10]

    assert modified_z_score_deviations(numbers, DEFAULT_ANOMALY_THRESHOLDS) == (
        (11, 9.0),
    )


def test_modified_z_score_without_any_scale_flags_nothing() -> None:
    assert modified_z_score_deviations([7, 7, 7], DEFAULT_ANOMALY_THRESHOLDS) == ()


def test_moving_average_flags_a_jump_against_the_previous_window() -> None:
    found = moving_average_deviations([4, 5, 1, 9], DEFAULT_ANOMALY_THRESHOLDS)

    assert len(found) == 1
    position, deviation = found[0]
    assert position == 3
    assert deviation == pytest.approx(17 / 3)


def test_moving_average_needs_a_full_window_before_flagging() -> None:
    # Los tres primeros valores no tienen ventana previa completa.
    found = moving_average_deviations([4, 5, 1, 9], DEFAULT_ANOMALY_THRESHOLDS)

    assert all(position >= 3 for position, _ in found)
    assert moving_average_deviations([4, 5, 1], DEFAULT_ANOMALY_THRESHOLDS) == ()


def test_moving_average_on_a_constant_window_flags_any_difference() -> None:
    assert moving_average_deviations(
        [5, 5, 5, 7], DEFAULT_ANOMALY_THRESHOLDS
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
