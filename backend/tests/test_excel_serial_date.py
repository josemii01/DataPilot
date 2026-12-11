"""Seriales de fecha de Excel: época, frontera de 61 y valores no finitos."""

from __future__ import annotations

import math
from datetime import date

from src.domain.excel_serial_date import (
    EXCEL_EPOCH,
    FIRST_TEMPORAL_SERIAL,
    excel_serial_to_date,
)


def test_epoch_is_the_thirtieth_of_december_of_1899() -> None:
    assert EXCEL_EPOCH == date(1899, 12, 30)


def test_first_temporal_serial_is_the_first_of_march_of_1900() -> None:
    assert excel_serial_to_date(float(FIRST_TEMPORAL_SERIAL)) == date(1900, 3, 1)


def test_serials_before_the_first_temporal_are_not_dates() -> None:
    assert excel_serial_to_date(60) is None
    assert excel_serial_to_date(45) is None
    assert excel_serial_to_date(0) is None
    assert excel_serial_to_date(-5) is None


def test_fractional_serial_keeps_the_whole_day() -> None:
    assert excel_serial_to_date(46025.75) == excel_serial_to_date(46025)


def test_non_finite_serial_is_not_a_date() -> None:
    assert excel_serial_to_date(math.nan) is None
    assert excel_serial_to_date(math.inf) is None
    assert excel_serial_to_date(-math.inf) is None


def test_serial_beyond_the_calendar_is_not_a_date() -> None:
    assert excel_serial_to_date(1e15) is None
