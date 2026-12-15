"""Resumen construido a partir de los cuatro análisis deterministas."""

from __future__ import annotations

from dataclasses import asdict
from typing import Any

from tests.conftest import make_summary
from src.domain.insight_summary import Evidence, InsightSummary, find_evidence


def _grid_payload(values: list[list[Any]], has_header: bool = True) -> dict[str, Any]:
    return {
        "sheetName": "Hoja",
        "address": "A1:B3",
        "values": values,
        "formulas": [["" for _ in row] for row in values],
        "text": [["" if cell is None else str(cell) for cell in row] for row in values],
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


def test_the_summary_does_not_carry_sheet_rows(sales_summary: InsightSummary) -> None:
    serializable = asdict(sales_summary)

    assert "values" not in serializable
    assert "text" not in serializable
    assert "formulas" not in serializable
    assert all("Teclado" not in str(evidence) for evidence in sales_summary.evidence)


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
