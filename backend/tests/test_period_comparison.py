"""Reglas puras de comparación de periodos."""

from __future__ import annotations

from dataclasses import FrozenInstanceError
from datetime import date

import pytest

from src.domain.period_comparison import (
    PERIOD_COMPARISON_KINDS,
    PERIOD_GRANULARITIES,
    PeriodGranularity,
    PeriodIntervals,
    interval_contains,
    interval_label,
    period_key,
    period_label,
    period_value,
    previous_period_key,
    variation,
)


def test_the_catalogs_keep_their_order() -> None:
    assert PERIOD_GRANULARITIES == ("month", "quarter", "year")
    assert PERIOD_COMPARISON_KINDS == ("latest", "intervals")
    assert [granularity.value for granularity in PeriodGranularity] == list(
        PERIOD_GRANULARITIES
    )


@pytest.mark.parametrize(
    ("moment", "granularity", "expected"),
    [
        (date(2026, 3, 27), PeriodGranularity.MONTH, (2026, 3)),
        (date(2026, 3, 27), PeriodGranularity.QUARTER, (2026, 1)),
        (date(2026, 5, 1), PeriodGranularity.QUARTER, (2026, 2)),
        (date(2026, 3, 27), PeriodGranularity.YEAR, (2026,)),
    ],
)
def test_period_key_groups_the_date(
    moment: date, granularity: PeriodGranularity, expected: tuple[int, ...]
) -> None:
    assert period_key(moment, granularity) == expected


@pytest.mark.parametrize(
    ("key", "granularity", "expected"),
    [
        ((2026, 3), PeriodGranularity.MONTH, (2026, 2)),
        ((2026, 1), PeriodGranularity.MONTH, (2025, 12)),
        ((2026, 2), PeriodGranularity.QUARTER, (2026, 1)),
        ((2026, 1), PeriodGranularity.QUARTER, (2025, 4)),
        ((2026,), PeriodGranularity.YEAR, (2025,)),
    ],
)
def test_previous_period_key_steps_back_one_calendar_period(
    key: tuple[int, ...], granularity: PeriodGranularity, expected: tuple[int, ...]
) -> None:
    assert previous_period_key(key, granularity) == expected


@pytest.mark.parametrize(
    ("key", "granularity", "expected"),
    [
        ((2026, 3), PeriodGranularity.MONTH, "2026-03"),
        ((2026, 1), PeriodGranularity.QUARTER, "2026-Q1"),
        ((2026,), PeriodGranularity.YEAR, "2026"),
    ],
)
def test_period_label_reads_the_period(
    key: tuple[int, ...], granularity: PeriodGranularity, expected: str
) -> None:
    assert period_label(key, granularity) == expected


def test_interval_label_and_membership_include_both_ends() -> None:
    start, end = date(2026, 1, 1), date(2026, 1, 31)

    assert interval_label(start, end) == "2026-01-01..2026-01-31"
    assert interval_contains(date(2026, 1, 1), start, end)
    assert interval_contains(date(2026, 1, 31), start, end)
    assert not interval_contains(date(2026, 2, 1), start, end)


def test_an_empty_measure_has_no_value_and_zero_rows() -> None:
    totals = period_value([])

    assert totals.value is None
    assert totals.rows == 0


def test_period_value_sums_and_counts_only_the_numbers() -> None:
    totals = period_value([3.0, 10.0, 4.0])

    assert totals.value == 17.0
    assert totals.rows == 3


@pytest.mark.parametrize(
    ("current", "previous", "expected"),
    [
        (9.0, 6.0, (3.0, 50.0)),
        (17.0, 6.0, (11.0, 183.33)),
        (None, 6.0, (None, None)),
        (9.0, None, (None, None)),
        (5.0, 0.0, (5.0, None)),
    ],
)
def test_variation_never_divides_by_zero(
    current: float | None,
    previous: float | None,
    expected: tuple[float | None, float | None],
) -> None:
    assert variation(current, previous) == expected


@pytest.mark.parametrize(
    "moment",
    [date(2025, 12, 31), date(2026, 2, 1)],
)
def test_interval_contains_rejects_dates_outside_the_range(moment: date) -> None:
    start, end = date(2026, 1, 1), date(2026, 1, 31)

    assert not interval_contains(moment, start, end)


@pytest.mark.parametrize(
    ("key", "granularity", "expected"),
    [
        ((2026, 1), PeriodGranularity.MONTH, "2026-01"),
        ((2026, 4), PeriodGranularity.QUARTER, "2026-Q4"),
    ],
)
def test_period_label_pads_single_digit_periods(
    key: tuple[int, ...], granularity: PeriodGranularity, expected: str
) -> None:
    assert period_label(key, granularity) == expected


def test_period_intervals_are_immutable() -> None:
    intervals = PeriodIntervals(
        current_start=date(2026, 1, 1),
        current_end=date(2026, 1, 31),
        previous_start=date(2026, 2, 1),
        previous_end=date(2026, 2, 28),
    )

    with pytest.raises(FrozenInstanceError):
        intervals.current_end = date(2026, 3, 1)
