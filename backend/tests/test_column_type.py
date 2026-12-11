"""Reglas de tipo por celda y por columna."""

from __future__ import annotations

from datetime import date

from src.domain.column_type import (
    ClassifiedCell,
    ColumnType,
    classify_cell,
    column_type_of,
    is_numeric_cell,
)

PARSED_TEXTS = {
    "03/01/2026": date(2026, 1, 3),
    "13/02/1900": date(1900, 2, 13),
}


class StubDateText:
    def parse(self, text: str) -> date | None:
        return PARSED_TEXTS.get(text)


def test_empty_cell_does_not_count() -> None:
    date_text = StubDateText()

    assert classify_cell(None, None, date_text) is None
    assert classify_cell("", None, date_text) is None
    assert classify_cell("   ", "   ", date_text) is None


def test_boolean_cell_is_categorical() -> None:
    cell = classify_cell(True, "TRUE", StubDateText())

    assert cell is not None
    assert cell.column_type is ColumnType.CATEGORICAL
    assert cell.label == "TRUE"


def test_text_cell_is_categorical() -> None:
    cell = classify_cell("Madrid", "Madrid", StubDateText())

    assert cell is not None
    assert cell.column_type is ColumnType.CATEGORICAL
    assert cell.label == "Madrid"


def test_numeric_cell_without_date_text_is_numeric() -> None:
    cell = classify_cell(3, "3", StubDateText())

    assert cell is not None
    assert cell.column_type is ColumnType.NUMERIC
    assert cell.number == 3.0


def test_numeric_cell_with_date_text_is_temporal() -> None:
    cell = classify_cell(46025, "03/01/2026", StubDateText())

    assert cell is not None
    assert cell.column_type is ColumnType.TEMPORAL
    assert cell.moment == date(2026, 1, 3)


def test_serial_below_sixty_one_is_numeric() -> None:
    cell = classify_cell(45, "13/02/1900", StubDateText())

    assert cell is not None
    assert cell.column_type is ColumnType.NUMERIC
    assert cell.number == 45.0


def test_boolean_is_not_a_numeric_cell() -> None:
    assert not is_numeric_cell(True)
    assert not is_numeric_cell(False)
    assert is_numeric_cell(0)


def test_column_type_is_the_majority() -> None:
    cells = [
        ClassifiedCell(ColumnType.NUMERIC, number=3.0),
        ClassifiedCell(ColumnType.NUMERIC, number=4.0),
        ClassifiedCell(ColumnType.CATEGORICAL, label="n/d"),
        None,
    ]

    assert column_type_of(cells) is ColumnType.NUMERIC


def test_column_type_tie_is_categorical() -> None:
    cells = [
        ClassifiedCell(ColumnType.NUMERIC, number=3.0),
        ClassifiedCell(ColumnType.CATEGORICAL, label="n/d"),
    ]

    assert column_type_of(cells) is ColumnType.CATEGORICAL


def test_column_type_without_data_is_categorical() -> None:
    assert column_type_of([None, None]) is ColumnType.CATEGORICAL


def test_date_text_on_a_non_numeric_cell_keeps_it_categorical() -> None:
    cell = classify_cell("03/01/2026", "03/01/2026", StubDateText())

    assert cell is not None
    assert cell.column_type is ColumnType.CATEGORICAL
    assert cell.label == "03/01/2026"


def test_unreadable_text_keeps_the_numeric_cell() -> None:
    cell = classify_cell(3, "n/d", StubDateText())

    assert cell is not None
    assert cell.column_type is ColumnType.NUMERIC
    assert cell.number == 3.0


def test_boolean_cell_without_text_is_labeled_true_or_false() -> None:
    without_text = classify_cell(False, "", StubDateText())
    without_cell_text = classify_cell(True, None, StubDateText())

    assert without_text is not None
    assert without_text.label == "FALSE"
    assert without_cell_text is not None
    assert without_cell_text.label == "TRUE"


def test_majority_of_temporal_cells_types_the_column_temporal() -> None:
    cells = [
        ClassifiedCell(ColumnType.TEMPORAL, moment=date(2026, 1, 3)),
        ClassifiedCell(ColumnType.TEMPORAL, moment=date(2026, 1, 10)),
        ClassifiedCell(ColumnType.NUMERIC, number=1.0),
        None,
    ]

    assert column_type_of(cells) is ColumnType.TEMPORAL
