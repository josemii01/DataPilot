"""Resumen construido a partir de los cuatro análisis deterministas."""

from __future__ import annotations

from dataclasses import asdict
from datetime import date, timedelta
from typing import Any

from tests.conftest import make_summary
from src.application.build_summary import _best_period
from src.application.compare_periods import (
    PeriodComparison,
    PeriodValue,
    SheetPeriodComparison,
)
from src.domain.insight_summary import Evidence, InsightSummary, find_evidence


def _grid_payload(
    values: list[list[Any]],
    has_header: bool = True,
    text: list[list[str]] | None = None,
) -> dict[str, Any]:
    return {
        "sheetName": "Hoja",
        "address": "A1:B3",
        "values": values,
        "formulas": [["" for _ in row] for row in values],
        "text": (
            text
            if text is not None
            else [
                ["" if cell is None else str(cell) for cell in row] for row in values
            ]
        ),
        "rowCount": len(values),
        "columnCount": len(values[0]),
        "hasHeader": has_header,
    }


def test_the_summary_has_evidence_from_the_four_analyses(
    sales_summary: InsightSummary,
) -> None:
    ids = {evidence.id for evidence in sales_summary.evidence}

    assert {
        "profile.column-3.mean",
        "profile.column-4.max",
        "quality.empty-cell",
        "quality.duplicate-row",
        "periods.latest.percentage-change",
        "anomalies.count",
        "anomalies.method.iqr",
    } <= ids


def test_the_evidence_values_are_the_calculated_ones(sales_summary: InsightSummary) -> None:
    assert find_evidence(sales_summary, "profile.column-3.min") == Evidence(
        id="profile.column-3.min",
        source="profile",
        label="Mínimo de unidades",
        value=1.0,
        number=1.0,
    )
    assert find_evidence(sales_summary, "quality.duplicate-row").number == 0
    assert find_evidence(sales_summary, "anomalies.count").number == 1
    assert find_evidence(sales_summary, "anomalies.method.moving-average").number == 1
    variation = find_evidence(sales_summary, "periods.latest.percentage-change")
    assert variation is not None
    assert variation.number == 50.0


def test_the_anomaly_methods_get_an_evidence_per_column_with_findings(
    sales_summary: InsightSummary,
) -> None:
    # Cada combinación método/columna con hallazgos tiene su propia evidencia,
    # con el nombre de la columna en la etiqueta; un método sin hallazgos no
    # genera evidencias por columna.
    column = find_evidence(sales_summary, "anomalies.method.moving-average.column-3")
    assert column == Evidence(
        id="anomalies.method.moving-average.column-3",
        source="anomalies",
        label="Anomalías por media móvil en unidades",
        value=1.0,
        number=1.0,
    )
    assert not any(
        evidence.id.startswith(f"anomalies.method.{method}.column-")
        for method in ("iqr", "z-score", "modified-z-score")
        for evidence in sales_summary.evidence
    )


def test_the_summary_has_the_row_count_and_spanish_period_labels(
    sales_summary: InsightSummary,
) -> None:
    assert find_evidence(sales_summary, "profile.row-count").number == 6
    labels = {evidence.id: evidence.label for evidence in sales_summary.evidence}
    assert labels["periods.latest.current-value"] == (
        "Suma de unidades del último periodo 2026-03"
    )
    assert labels["periods.latest.previous-rows"] == (
        "Filas del periodo anterior 2026-02"
    )


def test_category_values_are_published_with_their_counts(
    sales_summary: InsightSummary,
) -> None:
    column = find_evidence(sales_summary, "profile.column-1.top-values")
    assert column == Evidence(
        id="profile.column-1.top-values",
        source="profile",
        label="Valores de producto",
        value="Teclado (3) · Ratón (1) · Monitor (1) · Portátil (1)",
    )


def test_date_values_are_published_as_distinct_iso_dates(
    sales_summary: InsightSummary,
) -> None:
    column = find_evidence(sales_summary, "profile.column-0.date-values")
    assert column == Evidence(
        id="profile.column-0.date-values",
        source="profile",
        label="Fechas de fecha",
        value=(
            "2026-01-03 · 2026-01-10 · 2026-01-17 · "
            "2026-02-07 · 2026-02-14 · 2026-03-27"
        ),
    )


def test_profile_top_values_are_capped_at_twenty() -> None:
    values = [["producto"]] + [[f"Producto {index}"] for index in range(1, 26)]
    summary = make_summary(_grid_payload(values))

    column = find_evidence(summary, "profile.column-0.top-values")
    assert column == Evidence(
        id="profile.column-0.top-values",
        source="profile",
        label="Valores de producto",
        value=" · ".join(
            f"Producto {index} (1)" for index in range(1, 21)
        )
        + " · y 5 más",
    )


def test_a_single_category_value_has_no_cap_notice() -> None:
    summary = make_summary(_grid_payload([["producto"], ["Teclado"]]))

    column = find_evidence(summary, "profile.column-0.top-values")
    assert column == Evidence(
        id="profile.column-0.top-values",
        source="profile",
        label="Valores de producto",
        value="Teclado (1)",
    )


def test_date_values_are_capped_at_twenty() -> None:
    start = date(2026, 3, 1)
    values: list[list[Any]] = [["fecha"]]
    text = [["fecha"]]
    for offset in range(25):
        day = start + timedelta(days=offset)
        values.append([(day - date(1899, 12, 30)).days])
        text.append([day.strftime("%d/%m/%Y")])
    summary = make_summary(_grid_payload(values, text=text))

    column = find_evidence(summary, "profile.column-0.date-values")
    assert column == Evidence(
        id="profile.column-0.date-values",
        source="profile",
        label="Fechas de fecha",
        value=" · ".join(
            (start + timedelta(days=offset)).isoformat() for offset in range(20)
        )
        + " · y 5 más",
    )


def test_the_summary_does_not_carry_sheet_rows(sales_summary: InsightSummary) -> None:
    serializable = asdict(sales_summary)

    assert "values" not in serializable
    assert "text" not in serializable
    assert "formulas" not in serializable
    assert all(
        not isinstance(evidence.value, (list, tuple, dict))
        for evidence in sales_summary.evidence
    )


def test_a_sheet_without_dates_has_no_period_evidence() -> None:
    summary = make_summary(
        _grid_payload([["producto", "unidades"], ["Teclado", 3], ["Ratón", 10]])
    )

    assert not any(
        evidence.source == "periods" for evidence in summary.evidence
    )


def test_the_same_sheet_produces_the_same_summary(
    sales_sheet_payload: dict[str, Any],
) -> None:
    assert make_summary(sales_sheet_payload) == make_summary(sales_sheet_payload)


def test_without_header_counts_every_row_as_data() -> None:
    summary = make_summary(
        _grid_payload([["Teclado", 3], ["Ratón", 10], ["Monitor", 5]], has_header=False)
    )

    assert find_evidence(summary, "profile.row-count").number == 3
    labels = {evidence.id: evidence.label for evidence in summary.evidence}
    assert labels["profile.column-1.mean"] == "Media de Columna 2"


def test_the_empty_cell_ratio_is_the_percentage_of_sheet_cells() -> None:
    summary = make_summary(
        _grid_payload(
            [["producto", "unidades"], ["Teclado", 3], ["Ratón", None]]
        )
    )

    assert find_evidence(summary, "profile.row-count").number == 2
    assert find_evidence(summary, "quality.empty-cell").number == 1
    ratio = find_evidence(summary, "derived.empty-cell-ratio")
    assert ratio is not None
    assert ratio.number == 25.0


def test_the_empty_cell_ratio_is_omitted_without_data_rows() -> None:
    summary = make_summary(
        _grid_payload([["producto", "unidades"]])
    )

    assert find_evidence(summary, "profile.row-count").number == 0
    assert find_evidence(summary, "derived.empty-cell-ratio") is None


def test_the_empty_cell_ratio_is_omitted_without_columns() -> None:
    summary = make_summary(
        {
            "sheetName": "Hoja",
            "address": "A1",
            "values": [[]],
            "formulas": [[]],
            "text": [[]],
            "rowCount": 1,
            "columnCount": 0,
            "hasHeader": True,
        }
    )

    assert find_evidence(summary, "derived.empty-cell-ratio") is None


def test_the_best_period_keeps_the_largest_period_and_its_label(
    sales_summary: InsightSummary,
) -> None:
    best = find_evidence(sales_summary, "derived.best-period")

    assert best is not None
    assert best.source == "periods"
    assert best.number == 9.0
    assert best.motor_label == "2026-03"
    assert "2026-03" in best.label


def test_the_best_period_ignores_chosen_intervals() -> None:
    def comparison(
        kind: str, current: str, previous: str, current_value: float = 9.0
    ) -> PeriodComparison:
        return PeriodComparison(
            kind=kind,
            current=PeriodValue(current, current_value, 2),
            previous=PeriodValue(previous, 6.0, 1),
            absolute_change=3.0,
            percentage_change=50.0,
        )

    summary = SheetPeriodComparison(
        sheet_name="Hoja",
        address="A1:B3",
        date_column="fecha",
        measure_column="unidades",
        comparisons=(
            comparison("latest", "2026-03", "2026-02"),
            comparison("intervals", "2026-01-01..2026-03-31", "2025-10-01..2025-12-31", 500.0),
        ),
    )

    assert _best_period(summary) == ("2026-03", 9.0)


def test_the_best_period_is_omitted_with_a_single_period_with_value() -> None:
    summary = make_summary(
        _grid_payload(
            [["fecha", "unidades"], [46025, 3], [46032, 10]],
            text=[
                ["fecha", "unidades"],
                ["03/01/2026", "3"],
                ["10/01/2026", "10"],
            ],
        )
    )

    assert find_evidence(summary, "derived.best-period") is None


def test_the_numeric_total_sum_adds_the_column_totals(
    sales_summary: InsightSummary,
) -> None:
    total_sum = find_evidence(sales_summary, "derived.numeric-total-sum")

    assert total_sum is not None
    assert total_sum.number == 683.25
    assert find_evidence(sales_summary, "profile.column-3.total").number == 32.0
    assert find_evidence(sales_summary, "profile.column-4.total").number == 651.25
