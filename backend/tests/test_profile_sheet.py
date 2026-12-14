"""Caso de uso: perfilar la hoja del payload."""

from __future__ import annotations

from datetime import date

from src.application.profile_sheet import (
    CategoricalCount,
    NumericStatistics,
    TemporalSpan,
    profile_sheet,
)
from src.application.sheet_payload import SheetPayload

PARSED_TEXTS = {"03/01/2026": date(2026, 1, 3)}


class StubDateText:
    def parse(self, text: str) -> date | None:
        return PARSED_TEXTS.get(text)


class RecordingStatistics:
    def __init__(self) -> None:
        self.numeric_calls: list[tuple[float, ...]] = []
        self.categorical_calls: list[tuple[str, ...]] = []
        self.temporal_calls: list[tuple[date, ...]] = []

    def numeric_statistics(self, values: tuple[float, ...]) -> NumericStatistics:
        self.numeric_calls.append(tuple(values))
        return NumericStatistics(
            mean=1.0, median=1.0, minimum=1.0, maximum=1.0, std=None, total=1.0
        )

    def categorical_counts(self, labels: tuple[str, ...], limit: int) -> tuple[CategoricalCount, ...]:
        self.categorical_calls.append(tuple(labels))
        return tuple(CategoricalCount(value=label, count=1) for label in labels[:limit])

    def temporal_span(self, dates: tuple[date, ...]) -> TemporalSpan:
        self.temporal_calls.append(tuple(dates))
        return TemporalSpan(min_date=date(2026, 1, 3), max_date=date(2026, 1, 3))


def make_payload(
    values: list[list[object]],
    text: list[list[object]],
    has_header: bool = True,
) -> SheetPayload:
    return SheetPayload(
        sheet_name="Hoja",
        address="A1:B4",
        values=tuple(tuple(row) for row in values),
        formulas=tuple(tuple("" for _ in row) for row in values),
        text=tuple(tuple("" if cell is None else str(cell) for cell in row) for row in text),
        row_count=len(values),
        column_count=len(values[0]),
        has_header=has_header,
    )


def test_profile_uses_only_cells_of_the_column_type() -> None:
    payload = make_payload(
        values=[["importe", "ciudad"], [3, "Madrid"], ["n/d", "Barcelona"], [10, ""]],
        text=[["importe", "ciudad"], [3, "Madrid"], ["n/d", "Barcelona"], [10, ""]],
    )
    statistics = RecordingStatistics()

    profile = profile_sheet(payload, StubDateText(), statistics)

    importe, ciudad = profile.columns
    assert profile.sheet_name == "Hoja"
    assert profile.address == "A1:B4"
    assert importe.column_type == "numeric"
    assert importe.unique_count == 2
    assert importe.unique_sample == (3.0, 10.0)
    assert statistics.numeric_calls == [(3.0, 10.0)]
    assert ciudad.column_type == "categorical"
    assert ciudad.unique_count == 2
    assert statistics.categorical_calls == [("Madrid", "Barcelona")]


def test_empty_column_is_categorical_without_values() -> None:
    payload = make_payload(values=[["vacia"], [None], [""]], text=[["vacia"], [None], [""]])
    statistics = RecordingStatistics()

    column = profile_sheet(payload, StubDateText(), statistics).columns[0]

    assert column.column_type == "categorical"
    assert column.unique_count == 0
    assert column.unique_sample == ()
    assert column.categorical == ()
    assert statistics.categorical_calls == [()]


def test_temporal_column_samples_iso_dates_and_asks_for_the_span() -> None:
    payload = make_payload(
        values=[["fecha"], [46025], [46025]],
        text=[["fecha"], ["03/01/2026"], ["03/01/2026"]],
    )
    statistics = RecordingStatistics()

    column = profile_sheet(payload, StubDateText(), statistics).columns[0]

    assert column.column_type == "temporal"
    assert column.unique_count == 1
    assert column.unique_sample == ("2026-01-03",)
    assert statistics.temporal_calls == [(date(2026, 1, 3), date(2026, 1, 3))]


def test_the_first_row_names_the_columns_and_leaves_the_rest_as_data() -> None:
    payload = make_payload(
        values=[[10, 20], [30, 40]],
        text=[["10", "20"], ["30", "40"]],
    )
    statistics = RecordingStatistics()

    profile = profile_sheet(payload, StubDateText(), statistics)
    first, second = profile.columns

    assert (first.name, second.name) == ("10", "20")
    assert statistics.numeric_calls == [(30.0,), (40.0,)]
    assert first.unique_sample == (30.0,)


def test_a_numeric_column_sends_one_value_to_the_statistics() -> None:
    payload = make_payload(values=[["unidades"], [7]], text=[["unidades"], ["7"]])
    statistics = RecordingStatistics()

    column = profile_sheet(payload, StubDateText(), statistics).columns[0]

    assert column.column_type == "numeric"
    assert statistics.numeric_calls == [(7.0,)]


def test_without_header_names_columns_by_position_and_profiles_the_first_row() -> None:
    payload = make_payload(
        values=[[10, 20], [30, 40]],
        text=[["10", "20"], ["30", "40"]],
        has_header=False,
    )
    statistics = RecordingStatistics()

    profile = profile_sheet(payload, StubDateText(), statistics)
    first, second = profile.columns

    assert (first.name, second.name) == ("Columna 1", "Columna 2")
    assert statistics.numeric_calls == [(10.0, 30.0), (20.0, 40.0)]
    assert first.unique_sample == (10.0, 30.0)
