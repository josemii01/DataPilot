"""Caso de uso: comparar periodos de la hoja del payload."""

from __future__ import annotations

from datetime import date
from typing import Any

from src.application.compare_periods import SheetPeriodComparison, compare_periods
from src.application.sheet_payload import SheetPayload
from src.domain.period_comparison import PeriodGranularity, PeriodIntervals
from src.infrastructure.pandas_date_text import PandasDateText

PARSED_TEXTS = {
    "03/01/2026": date(2026, 1, 3),
    "10/01/2026": date(2026, 1, 10),
    "17/01/2026": date(2026, 1, 17),
    "07/02/2026": date(2026, 2, 7),
    "14/02/2026": date(2026, 2, 14),
    "27/03/2026": date(2026, 3, 27),
}


class StubDateText:
    def parse(self, text: str) -> date | None:
        return PARSED_TEXTS.get(text)


def make_payload(
    values: list[list[object]],
    text: list[list[object]],
    has_header: bool = True,
) -> SheetPayload:
    return SheetPayload(
        sheet_name="Ventas",
        address="A1:B7",
        values=tuple(tuple(row) for row in values),
        formulas=tuple(tuple("" for _ in row) for row in values),
        text=tuple(
            tuple("" if cell is None else str(cell) for cell in row) for row in text
        ),
        row_count=len(values),
        column_count=len(values[0]) if values else 0,
        has_header=has_header,
    )


def sales_payload() -> SheetPayload:
    return make_payload(
        values=[
            ["fecha", "unidades"],
            [46025, 3],
            [46032, 10],
            [46039, 4],
            [46060, 5],
            [46067, 1],
            [46108, 9],
        ],
        text=[
            ["fecha", "unidades"],
            ["03/01/2026", "3"],
            ["10/01/2026", "10"],
            ["17/01/2026", "4"],
            ["07/02/2026", "5"],
            ["14/02/2026", "1"],
            ["27/03/2026", "9"],
        ],
    )


def sheet_payload_of(payload: dict[str, Any]) -> SheetPayload:
    """Payload de siete campos convertido en el modelo del caso de uso."""
    return SheetPayload(
        sheet_name=payload["sheetName"],
        address=payload["address"],
        values=tuple(tuple(row) for row in payload["values"]),
        formulas=tuple(tuple(row) for row in payload["formulas"]),
        text=tuple(tuple(str(cell) for cell in row) for row in payload["text"]),
        row_count=payload["rowCount"],
        column_count=payload["columnCount"],
        has_header=payload["hasHeader"],
    )


def compare(
    payload: SheetPayload,
    granularity: PeriodGranularity,
    intervals: PeriodIntervals | None = None,
) -> SheetPeriodComparison:
    return compare_periods(payload, granularity, intervals, StubDateText())


def test_the_latest_month_is_compared_with_the_previous_one() -> None:
    comparison = compare(sales_payload(), PeriodGranularity.MONTH)

    assert comparison.sheet_name == "Ventas"
    assert comparison.date_column == "fecha"
    assert comparison.measure_column == "unidades"
    assert len(comparison.comparisons) == 1
    latest = comparison.comparisons[0]
    assert latest.kind == "latest"
    assert latest.current.period == "2026-03"
    assert (latest.current.value, latest.current.rows) == (9.0, 1)
    assert latest.previous.period == "2026-02"
    assert (latest.previous.value, latest.previous.rows) == (6.0, 2)
    assert latest.absolute_change == 3.0
    assert latest.percentage_change == 50.0


def test_quarter_and_year_compare_with_the_calendar_without_data() -> None:
    quarter = compare(sales_payload(), PeriodGranularity.QUARTER).comparisons[0]
    year = compare(sales_payload(), PeriodGranularity.YEAR).comparisons[0]

    assert quarter.current.period == "2026-Q1"
    assert (quarter.current.value, quarter.current.rows) == (32.0, 6)
    assert quarter.previous.period == "2025-Q4"
    assert (quarter.previous.value, quarter.previous.rows) == (None, 0)
    assert (quarter.absolute_change, quarter.percentage_change) == (None, None)

    assert year.current.period == "2026"
    assert (year.current.value, year.current.rows) == (32.0, 6)
    assert year.previous.period == "2025"
    assert (year.previous.value, year.previous.rows) == (None, 0)
    assert (year.absolute_change, year.percentage_change) == (None, None)


def test_a_sheet_without_a_temporal_column_has_no_comparisons() -> None:
    payload = make_payload(
        values=[["producto", "unidades"], ["Teclado", 3], ["Ratón", 10]],
        text=[["producto", "unidades"], ["Teclado", "3"], ["Ratón", "10"]],
    )

    comparison = compare(payload, PeriodGranularity.MONTH)

    assert comparison.date_column is None
    assert comparison.measure_column == "unidades"
    assert comparison.comparisons == ()


def test_a_sheet_without_a_numeric_column_has_no_comparisons() -> None:
    payload = make_payload(
        values=[["fecha", "producto"], [46025, "Teclado"], [46032, "Ratón"]],
        text=[
            ["fecha", "producto"],
            ["03/01/2026", "Teclado"],
            ["10/01/2026", "Ratón"],
        ],
    )

    comparison = compare(payload, PeriodGranularity.MONTH)

    assert comparison.date_column == "fecha"
    assert comparison.measure_column is None
    assert comparison.comparisons == ()


def test_the_intervals_add_a_second_comparison() -> None:
    intervals = PeriodIntervals(
        current_start=date(2026, 1, 1),
        current_end=date(2026, 1, 31),
        previous_start=date(2026, 2, 1),
        previous_end=date(2026, 2, 28),
    )

    comparisons = compare(sales_payload(), PeriodGranularity.MONTH, intervals).comparisons

    assert [comparison.kind for comparison in comparisons] == ["latest", "intervals"]
    intervals_comparison = comparisons[1]
    assert intervals_comparison.current.period == "2026-01-01..2026-01-31"
    assert (intervals_comparison.current.value, intervals_comparison.current.rows) == (17.0, 3)
    assert intervals_comparison.previous.period == "2026-02-01..2026-02-28"
    assert (intervals_comparison.previous.value, intervals_comparison.previous.rows) == (6.0, 2)
    assert intervals_comparison.absolute_change == 11.0
    assert intervals_comparison.percentage_change == 183.33


def test_non_numeric_measure_cells_do_not_sum_or_count() -> None:
    payload = make_payload(
        values=[
            ["fecha", "unidades"],
            [46025, 3],
            [46032, 10],
            [46039, 4],
            [46060, 5],
            [46067, "n/d"],
        ],
        text=[
            ["fecha", "unidades"],
            ["03/01/2026", "3"],
            ["10/01/2026", "10"],
            ["17/01/2026", "4"],
            ["07/02/2026", "5"],
            ["14/02/2026", "n/d"],
        ],
    )

    latest = compare(payload, PeriodGranularity.MONTH).comparisons[0]

    assert (latest.current.value, latest.current.rows) == (5.0, 1)
    assert (latest.previous.value, latest.previous.rows) == (17.0, 3)


def test_a_previous_period_that_sums_zero_keeps_the_absolute_change() -> None:
    payload = make_payload(
        values=[["fecha", "unidades"], [46025, 0], [46032, 0], [46060, 5]],
        text=[
            ["fecha", "unidades"],
            ["03/01/2026", "0"],
            ["10/01/2026", "0"],
            ["07/02/2026", "5"],
        ],
    )

    latest = compare(payload, PeriodGranularity.MONTH).comparisons[0]

    assert (latest.previous.value, latest.previous.rows) == (0.0, 2)
    assert latest.absolute_change == 5.0
    assert latest.percentage_change is None


def test_the_sales_sheet_compares_the_three_granularities_with_real_dates(
    sales_sheet_payload: dict[str, Any],
) -> None:
    payload = sheet_payload_of(sales_sheet_payload)
    date_text = PandasDateText()

    month = compare_periods(payload, PeriodGranularity.MONTH, None, date_text)
    assert month.date_column == "fecha"
    assert month.measure_column == "unidades"
    latest = month.comparisons[0]
    assert (latest.current.period, latest.current.value, latest.current.rows) == (
        "2026-03",
        9.0,
        1,
    )
    assert (latest.previous.period, latest.previous.value, latest.previous.rows) == (
        "2026-02",
        6.0,
        2,
    )
    assert (latest.absolute_change, latest.percentage_change) == (3.0, 50.0)

    quarter = compare_periods(
        payload, PeriodGranularity.QUARTER, None, date_text
    ).comparisons[0]
    assert (quarter.current.period, quarter.current.value, quarter.current.rows) == (
        "2026-Q1",
        32.0,
        6,
    )
    assert (quarter.previous.period, quarter.previous.value, quarter.previous.rows) == (
        "2025-Q4",
        None,
        0,
    )
    assert (quarter.absolute_change, quarter.percentage_change) == (None, None)

    year = compare_periods(payload, PeriodGranularity.YEAR, None, date_text).comparisons[0]
    assert (year.current.period, year.current.value, year.current.rows) == (
        "2026",
        32.0,
        6,
    )
    assert (year.previous.period, year.previous.value, year.previous.rows) == (
        "2025",
        None,
        0,
    )
    assert (year.absolute_change, year.percentage_change) == (None, None)


def test_the_calendar_year_step_keeps_the_data_of_both_periods() -> None:
    payload = make_payload(
        values=[["fecha", "unidades"], [46006, 10], [46011, 20], [46027, 5]],
        text=[
            ["fecha", "unidades"],
            ["15/12/2025", "10"],
            ["20/12/2025", "20"],
            ["05/01/2026", "5"],
        ],
    )
    date_text = PandasDateText()

    month = compare_periods(payload, PeriodGranularity.MONTH, None, date_text).comparisons[0]
    assert (month.current.period, month.current.value, month.current.rows) == (
        "2026-01",
        5.0,
        1,
    )
    assert (month.previous.period, month.previous.value, month.previous.rows) == (
        "2025-12",
        30.0,
        2,
    )
    assert (month.absolute_change, month.percentage_change) == (-25.0, -83.33)

    quarter = compare_periods(
        payload, PeriodGranularity.QUARTER, None, date_text
    ).comparisons[0]
    assert (quarter.current.period, quarter.current.value, quarter.current.rows) == (
        "2026-Q1",
        5.0,
        1,
    )
    assert (quarter.previous.period, quarter.previous.value, quarter.previous.rows) == (
        "2025-Q4",
        30.0,
        2,
    )
    assert (quarter.absolute_change, quarter.percentage_change) == (-25.0, -83.33)


def test_a_sheet_with_a_single_period_faces_an_empty_calendar_period() -> None:
    payload = make_payload(
        values=[["fecha", "unidades"], [46082, 9], [46096, 4]],
        text=[["fecha", "unidades"], ["01/03/2026", "9"], ["15/03/2026", "4"]],
    )

    latest = compare_periods(
        payload, PeriodGranularity.MONTH, None, PandasDateText()
    ).comparisons[0]

    assert (latest.current.period, latest.current.value, latest.current.rows) == (
        "2026-03",
        13.0,
        2,
    )
    assert (latest.previous.period, latest.previous.value, latest.previous.rows) == (
        "2026-02",
        None,
        0,
    )
    assert (latest.absolute_change, latest.percentage_change) == (None, None)


def test_an_interval_without_dates_has_null_value_and_zero_rows(
    sales_sheet_payload: dict[str, Any],
) -> None:
    payload = sheet_payload_of(sales_sheet_payload)
    intervals = PeriodIntervals(
        current_start=date(2026, 1, 1),
        current_end=date(2026, 1, 31),
        previous_start=date(2026, 4, 1),
        previous_end=date(2026, 4, 30),
    )

    intervals_comparison = compare_periods(
        payload, PeriodGranularity.MONTH, intervals, PandasDateText()
    ).comparisons[1]

    assert intervals_comparison.kind == "intervals"
    assert intervals_comparison.current.period == "2026-01-01..2026-01-31"
    assert (intervals_comparison.current.value, intervals_comparison.current.rows) == (
        17.0,
        3,
    )
    assert intervals_comparison.previous.period == "2026-04-01..2026-04-30"
    assert (intervals_comparison.previous.value, intervals_comparison.previous.rows) == (
        None,
        0,
    )
    assert (
        intervals_comparison.absolute_change,
        intervals_comparison.percentage_change,
    ) == (None, None)


def test_the_interval_extremes_are_included_and_outside_dates_stay_out() -> None:
    payload = make_payload(
        values=[
            ["fecha", "unidades"],
            [46023, 1],
            [46053, 2],
            [46054, 4],
            [46068, 8],
            [46069, 16],
        ],
        text=[
            ["fecha", "unidades"],
            ["01/01/2026", "1"],
            ["31/01/2026", "2"],
            ["01/02/2026", "4"],
            ["15/02/2026", "8"],
            ["16/02/2026", "16"],
        ],
    )
    intervals = PeriodIntervals(
        current_start=date(2026, 1, 1),
        current_end=date(2026, 1, 31),
        previous_start=date(2026, 2, 1),
        previous_end=date(2026, 2, 15),
    )

    intervals_comparison = compare_periods(
        payload, PeriodGranularity.MONTH, intervals, PandasDateText()
    ).comparisons[1]

    assert (intervals_comparison.current.value, intervals_comparison.current.rows) == (
        3.0,
        2,
    )
    assert (intervals_comparison.previous.value, intervals_comparison.previous.rows) == (
        12.0,
        2,
    )
    assert (
        intervals_comparison.absolute_change,
        intervals_comparison.percentage_change,
    ) == (-9.0, -75.0)


def test_boolean_and_empty_measure_cells_do_not_sum_or_count() -> None:
    payload = make_payload(
        values=[
            ["fecha", "unidades"],
            [46025, 2],
            [46032, 3],
            [46039, True],
            [46060, 5],
            [46067, None],
            [46074, 1],
        ],
        text=[
            ["fecha", "unidades"],
            ["03/01/2026", "2"],
            ["10/01/2026", "3"],
            ["17/01/2026", "TRUE"],
            ["07/02/2026", "5"],
            ["14/02/2026", ""],
            ["21/02/2026", "1"],
        ],
    )

    comparison = compare_periods(payload, PeriodGranularity.MONTH, None, PandasDateText())
    latest = comparison.comparisons[0]

    assert comparison.measure_column == "unidades"
    assert (latest.current.value, latest.current.rows) == (6.0, 2)
    assert (latest.previous.value, latest.previous.rows) == (5.0, 2)
    assert latest.percentage_change == 20.0


def test_rows_with_unreadable_dates_stay_out_of_every_period() -> None:
    payload = make_payload(
        values=[
            ["fecha", "unidades"],
            [46025, 3],
            [46032, 4],
            [50, 100],
            ["sin fecha", 200],
            [46060, 5],
            [46067, 6],
        ],
        text=[
            ["fecha", "unidades"],
            ["03/01/2026", "3"],
            ["10/01/2026", "4"],
            ["18/02/1900", "100"],
            ["sin fecha", "200"],
            ["07/02/2026", "5"],
            ["14/02/2026", "6"],
        ],
    )

    comparison = compare_periods(payload, PeriodGranularity.MONTH, None, PandasDateText())

    assert comparison.date_column == "fecha"
    assert comparison.measure_column == "unidades"
    latest = comparison.comparisons[0]
    assert (latest.previous.value, latest.previous.rows) == (7.0, 2)
    assert (latest.current.value, latest.current.rows) == (11.0, 2)


def test_without_header_uses_generated_names_and_counts_the_first_row() -> None:
    payload = make_payload(
        values=[[46025, 3], [46032, 10], [46060, 5]],
        text=[["03/01/2026", "3"], ["10/01/2026", "10"], ["07/02/2026", "5"]],
        has_header=False,
    )

    comparison = compare(payload, PeriodGranularity.MONTH)

    assert comparison.date_column == "Columna 1"
    assert comparison.measure_column == "Columna 2"
    latest = comparison.comparisons[0]
    assert latest.current.period == "2026-02"
    assert (latest.current.value, latest.current.rows) == (5.0, 1)
    assert latest.previous.period == "2026-01"
    assert (latest.previous.value, latest.previous.rows) == (13.0, 2)
