"""Nombres de columna y muestra de valores únicos."""

from __future__ import annotations

from src.domain.sheet_profile import (
    UNIQUE_SAMPLE_LIMIT,
    cell_at,
    column_names,
    unique_values,
)


def test_first_row_names_the_columns() -> None:
    names = column_names(["fecha", "producto"], ["fecha", "producto"], 2)

    assert names == ("fecha", "producto")


def test_empty_header_names_the_column_with_empty_text() -> None:
    names = column_names(["", None], [None, None], 2)

    assert names == ("", "")


def test_header_falls_back_to_the_value_when_text_is_missing() -> None:
    names = column_names([None, ""], ["fecha", 2026], 2)

    assert names == ("fecha", "2026")


def test_unique_sample_keeps_first_appearance_and_limit() -> None:
    values = [f"valor-{index}" for index in range(UNIQUE_SAMPLE_LIMIT + 5)]

    sample = unique_values(values)

    assert sample.count == UNIQUE_SAMPLE_LIMIT + 5
    assert sample.sample == tuple(values[:UNIQUE_SAMPLE_LIMIT])


def test_unique_values_count_duplicates_once() -> None:
    sample = unique_values(["Teclado", "Ratón", "Teclado", "Monitor", "Ratón"])

    assert sample.count == 3
    assert sample.sample == ("Teclado", "Ratón", "Monitor")


def test_unique_sample_takes_twenty_values_by_default() -> None:
    values = [f"valor-{index}" for index in range(UNIQUE_SAMPLE_LIMIT + 5)]

    sample = unique_values(values)

    assert sample.count == len(values)
    assert len(sample.sample) == UNIQUE_SAMPLE_LIMIT


def test_cell_at_reads_the_position_or_nothing() -> None:
    assert cell_at(("a", "b"), 1) == "b"
    assert cell_at(("a",), 5) is None
    assert cell_at(None, 0) is None


def test_column_names_of_an_empty_row_are_empty_strings() -> None:
    assert column_names((), (), 3) == ("", "", "")
