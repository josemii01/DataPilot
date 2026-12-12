"""Informe: solo pasan las conclusiones con evidencias y cifras del resumen."""

from __future__ import annotations

import pytest

from src.application.explain_results import explain_results
from src.domain.explanation import (
    Explanation,
    ExplanationUnavailable,
    ProposedInsight,
)
from src.domain.insight_summary import (
    SOURCE_MODEL,
    SOURCE_SUMMARY,
    InsightSummary,
    evidence_text,
)
from tests.conftest import RecordingExplain


def _valid() -> Explanation:
    return Explanation(
        insights=(
            ProposedInsight(
                text="Hay 0 celdas vacías.",
                evidence_ids=("quality.empty-cell",),
            ),
        )
    )


def test_a_valid_conclusion_is_accepted(sales_summary: InsightSummary) -> None:
    report = explain_results(sales_summary, RecordingExplain(_valid()))

    assert report.source == SOURCE_MODEL
    assert report.insights[0].text == "Hay 0 celdas vacías."
    assert report.insights[0].evidence_ids == ("quality.empty-cell",)
    assert report.evidence == sales_summary.evidence


def test_the_model_only_receives_the_summary(sales_summary: InsightSummary) -> None:
    explainer = RecordingExplain(_valid())

    explain_results(sales_summary, explainer)

    assert len(explainer.requests) == 1
    request = explainer.requests[0]
    assert request.summary is sales_summary
    assert request.kind == "report"
    assert not hasattr(request, "payload")


def test_an_unknown_evidence_id_falls_back_to_calculated_data(
    sales_summary: InsightSummary,
) -> None:
    explanation = Explanation(
        insights=(
            ProposedInsight(
                text="Hay 0 celdas vacías.",
                evidence_ids=("quality.invented",),
            ),
        )
    )

    report = explain_results(sales_summary, RecordingExplain(explanation))

    assert report.source == SOURCE_SUMMARY
    assert len(report.insights) == len(sales_summary.evidence)


@pytest.mark.parametrize(
    "text",
    [
        "Hay 99 celdas vacías.",
        "Hay 10 celdas vacías.",
        "Hay -3 celdas vacías.",
        "Hay 0 celdas vacías porque falló la carga.",
        "",
    ],
)
def test_an_invalid_conclusion_falls_back_to_calculated_data(
    sales_summary: InsightSummary, text: str
) -> None:
    explanation = Explanation(
        insights=(
            ProposedInsight(text=text, evidence_ids=("quality.empty-cell",)),
        )
    )

    report = explain_results(sales_summary, RecordingExplain(explanation))

    assert report.source == SOURCE_SUMMARY
    assert len(report.insights) == len(sales_summary.evidence)


def test_without_a_model_the_report_is_built_from_the_summary(
    sales_summary: InsightSummary,
) -> None:
    report = explain_results(
        sales_summary, RecordingExplain(error=ExplanationUnavailable("sin Ollama"))
    )

    assert report.source == SOURCE_SUMMARY
    assert report.insights[0].text == "Filas de la hoja: 7."
    for insight, evidence in zip(report.insights, sales_summary.evidence):
        assert insight.text == f"{evidence.label}: {evidence_text(evidence)}."
        assert insight.evidence_ids == (evidence.id,)


def test_two_runs_without_a_model_produce_the_same_report(
    sales_summary: InsightSummary,
) -> None:
    first = explain_results(sales_summary, RecordingExplain(error=ExplanationUnavailable()))
    second = explain_results(sales_summary, RecordingExplain(error=ExplanationUnavailable()))

    assert first == second
