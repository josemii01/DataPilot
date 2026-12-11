"""Lectura del texto de fecha del adaptador de Pandas."""

from __future__ import annotations

from datetime import date

import pytest

from src.infrastructure.pandas_date_text import PandasDateText


@pytest.fixture
def date_text() -> PandasDateText:
    return PandasDateText()


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("2026-01-03", date(2026, 1, 3)),
        ("03/01/2026", date(2026, 1, 3)),
        ("03-01-2026", date(2026, 1, 3)),
        ("2026-01-03 10:30:00", date(2026, 1, 3)),
        (" 03/01/2026 ", date(2026, 1, 3)),
    ],
)
def test_parse_reads_iso_and_day_first_formats(
    date_text: PandasDateText, text: str, expected: date
) -> None:
    assert date_text.parse(text) == expected


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("31/12/2025", date(2025, 12, 31)),
        ("03-04-2026", date(2026, 4, 3)),
        ("1900-01-01", date(1900, 1, 1)),
    ],
)
def test_parse_reads_dates_with_the_day_first(
    date_text: PandasDateText, text: str, expected: date
) -> None:
    assert date_text.parse(text) == expected


@pytest.mark.parametrize(
    "text",
    ["29/02/1900", "31/04/2026", "2026-02-30", "13/13/2026", "2026"],
)
def test_parse_returns_nothing_for_dates_out_of_the_calendar(
    date_text: PandasDateText, text: str
) -> None:
    assert date_text.parse(text) is None


@pytest.mark.parametrize("text", ["", "   ", "no es fecha", "32/01/2026", "Madrid"])
def test_parse_returns_nothing_for_unreadable_text(date_text: PandasDateText, text: str) -> None:
    assert date_text.parse(text) is None
