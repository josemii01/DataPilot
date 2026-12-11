"""Adaptador de estadísticas con Pandas y NumPy."""

from __future__ import annotations

import math
from datetime import date

import pytest

from src.application.profile_sheet import CategoricalCount
from src.infrastructure.pandas_column_statistics import PandasColumnStatistics

UNIDADES_STD = 3.5023801430836525


@pytest.fixture
def column_statistics() -> PandasColumnStatistics:
    return PandasColumnStatistics()


def test_numeric_statistics_use_the_sample_deviation(column_statistics: PandasColumnStatistics) -> None:
    statistics = column_statistics.numeric_statistics([3, 10, 4, 5, 1, 9])

    assert statistics.mean == pytest.approx(5.333333333333333)
    assert statistics.median == pytest.approx(4.5)
    assert statistics.minimum == pytest.approx(1.0)
    assert statistics.maximum == pytest.approx(10.0)
    assert statistics.std == pytest.approx(UNIDADES_STD)


def test_numeric_statistics_with_one_value_have_no_deviation(
    column_statistics: PandasColumnStatistics,
) -> None:
    statistics = column_statistics.numeric_statistics([7.5])

    assert statistics.mean == pytest.approx(7.5)
    assert statistics.median == pytest.approx(7.5)
    assert statistics.std is None


def test_categorical_counts_sort_by_count_and_keep_first_appearance_on_ties(
    column_statistics: PandasColumnStatistics,
) -> None:
    counts = column_statistics.categorical_counts(["b", "a", "b", "c", "a"], 20)

    assert counts == (
        CategoricalCount(value="b", count=2),
        CategoricalCount(value="a", count=2),
        CategoricalCount(value="c", count=1),
    )


def test_categorical_counts_are_limited(column_statistics: PandasColumnStatistics) -> None:
    labels = [f"valor-{index}" for index in range(25)]

    counts = column_statistics.categorical_counts(labels, 20)

    assert len(counts) == 20
    assert counts[0].value == "valor-0"
    assert counts[19].value == "valor-19"


def test_numeric_statistics_with_two_values_use_the_sample_deviation(
    column_statistics: PandasColumnStatistics,
) -> None:
    statistics = column_statistics.numeric_statistics([1, 3])

    assert statistics.std == pytest.approx(math.sqrt(2))


def test_categorical_counts_of_no_labels_are_empty(column_statistics: PandasColumnStatistics) -> None:
    assert column_statistics.categorical_counts([], 20) == ()


def test_temporal_span_returns_the_extreme_dates(column_statistics: PandasColumnStatistics) -> None:
    span = column_statistics.temporal_span(
        [date(2026, 2, 7), date(2026, 1, 3), date(2026, 3, 27)]
    )

    assert span.min_date == date(2026, 1, 3)
    assert span.max_date == date(2026, 3, 27)
