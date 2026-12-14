"""Chat: la cifra la elige el motor y el modelo solo la explica."""

from __future__ import annotations

import pytest

from src.application.answer_question import answer_question
from src.domain.explanation import Explanation, ExplanationUnavailable
from src.domain.insight_summary import (
    SOURCE_MODEL,
    SOURCE_SUMMARY,
    InsightSummary,
    find_evidence,
)
from tests.conftest import RecordingExplain

EMPTY_CELLS_QUESTION = "¿Cuántas celdas vacías hay?"


def test_the_answer_uses_the_deterministic_figure(sales_summary: InsightSummary) -> None:
    explainer = RecordingExplain(Explanation(text="Hay 0 celdas vacías."))

    answer = answer_question(sales_summary, EMPTY_CELLS_QUESTION, explainer)

    assert answer.source == SOURCE_MODEL
    assert answer.question == EMPTY_CELLS_QUESTION
    assert answer.answer == "Hay 0 celdas vacías."
    assert [figure.id for figure in answer.figures] == ["quality.empty-cell"]

    request = explainer.requests[0]
    assert request.kind == "chat"
    assert request.question == EMPTY_CELLS_QUESTION
    assert request.summary is sales_summary
    assert request.figure == find_evidence(sales_summary, "quality.empty-cell")


def test_a_question_asking_for_two_statistics_gets_an_explicit_notice(
    sales_summary: InsightSummary,
) -> None:
    explainer = RecordingExplain(Explanation(text="La media es 5,33 y la mediana es 4,50."))

    answer = answer_question(sales_summary, "¿Cuál es la media de unidades y la mediana?", explainer)

    assert explainer.requests == []
    assert "Solo respondo a una cifra por pregunta" in answer.answer
    assert answer.figures == ()


def test_a_statistic_over_two_columns_gets_the_same_notice(
    sales_summary: InsightSummary,
) -> None:
    explainer = RecordingExplain(Explanation(text="La media de unidades es 5,33."))

    answer = answer_question(
        sales_summary,
        "¿Cuál es la media de unidades y de facturación?",
        explainer,
    )

    assert explainer.requests == []
    assert "Solo respondo a una cifra por pregunta" in answer.answer
    assert answer.figures == ()


def test_the_chat_rejects_a_variation_with_the_direction_inverted(
    sales_summary: InsightSummary,
) -> None:
    answer = answer_question(
        sales_summary,
        "¿Cuál es la variación porcentual?",
        RecordingExplain(Explanation(text="Las ventas bajaron un 50 %.")),
    )

    assert answer.source == SOURCE_SUMMARY
    assert "Variación porcentual del último periodo: 50." in answer.answer


def test_the_fallback_lists_the_available_sheet_totals(
    sales_summary: InsightSummary,
) -> None:
    answer = answer_question(
        sales_summary,
        "¿Cuál es el total de la hoja?",
        RecordingExplain(Explanation(text="El total es 32.")),
    )

    assert "Suma de unidades en toda la hoja (32)" in answer.answer


def test_the_chat_accepts_the_model_figure_with_comma_decimal(
    sales_summary: InsightSummary,
) -> None:
    answer = answer_question(
        sales_summary,
        "¿Cuál es la media de unidades?",
        RecordingExplain(Explanation(text="La media de unidades es 5,33.")),
    )

    assert answer.source == SOURCE_MODEL
    assert answer.answer == "La media de unidades es 5,33."
    assert [figure.id for figure in answer.figures] == ["profile.column-3.mean"]


@pytest.mark.parametrize(
    "text",
    [
        "Hay 99 celdas vacías.",
        "Hay 10 celdas vacías.",
        "Hay 0 celdas vacías porque falló la carga.",
        "",
    ],
)
def test_a_wrong_explanation_falls_back_to_the_calculated_figure(
    sales_summary: InsightSummary, text: str
) -> None:
    answer = answer_question(sales_summary, EMPTY_CELLS_QUESTION, RecordingExplain(Explanation(text=text)))

    assert answer.source == SOURCE_SUMMARY
    assert "Celdas vacías: 0." in answer.answer
    assert "Fuente: calidad" in answer.answer
    assert [figure.id for figure in answer.figures] == ["quality.empty-cell"]


def test_without_a_model_the_answer_keeps_the_figure_and_its_source(
    sales_summary: InsightSummary,
) -> None:
    explainer = RecordingExplain(error=ExplanationUnavailable("sin Ollama"))

    answer = answer_question(
        sales_summary, "¿Cuál es la media de unidades?", explainer
    )

    assert answer.source == SOURCE_SUMMARY
    assert answer.answer.startswith("Media de unidades: 5.33.")
    assert "Fuente: perfil del resumen calculado de Ventas." in answer.answer
    assert [figure.id for figure in answer.figures] == ["profile.column-3.mean"]


def test_a_median_question_gets_the_median_and_not_the_mean(
    sales_summary: InsightSummary,
) -> None:
    explainer = RecordingExplain(error=ExplanationUnavailable())

    answer = answer_question(sales_summary, "¿Cuál es la mediana de unidades?", explainer)

    assert "Mediana de unidades: 4.50." in answer.answer
    assert [figure.id for figure in answer.figures] == ["profile.column-3.median"]


def test_a_question_without_a_figure_does_not_get_one(
    sales_summary: InsightSummary,
) -> None:
    explainer = RecordingExplain(Explanation(text="El resumen contiene perfil y calidad."))

    answer = answer_question(sales_summary, "¿Qué contiene el resumen?", explainer)

    assert explainer.requests == []  # sin cifra no se llama al modelo
    assert answer.figures == ()
    assert answer.source == SOURCE_SUMMARY
    assert "puedo responder con estas cifras:" in answer.answer


def test_a_model_text_with_a_figure_from_another_evidence_falls_back(
    sales_summary: InsightSummary,
) -> None:
    answer = answer_question(
        sales_summary,
        "¿Cuánto vendimos?",
        RecordingExplain(
            Explanation(text="La suma de unidades del último periodo 2026-03 es 9.")
        ),
    )

    assert answer.source == SOURCE_SUMMARY
    assert [figure.id for figure in answer.figures] == ["profile.column-3.total"]
    assert "Suma de unidades en toda la hoja: 32." in answer.answer


def test_without_a_model_or_a_figure_the_answer_names_the_available_figures(
    sales_summary: InsightSummary,
) -> None:
    explainer = RecordingExplain(error=ExplanationUnavailable())

    answer = answer_question(sales_summary, "¿De qué color es la hoja?", explainer)

    assert answer.source == SOURCE_SUMMARY
    assert answer.figures == ()
    assert "puedo responder con estas cifras:" in answer.answer
    assert "no tiene una cifra" not in answer.answer
    assert "Filas de datos de la hoja (6)" in answer.answer
    assert "Celdas vacías (0)" in answer.answer


def test_a_natural_sale_question_answers_the_period_sum(
    sales_summary: InsightSummary,
) -> None:
    answer = answer_question(
        sales_summary,
        "¿Cuántas unidades se vendieron en el último mes?",
        RecordingExplain(error=ExplanationUnavailable()),
    )

    assert [figure.id for figure in answer.figures] == ["periods.latest.current-value"]
    assert "Suma de unidades del último periodo 2026-03: 9." in answer.answer


def test_a_verb_variation_question_answers_the_percentage_change(
    sales_summary: InsightSummary,
) -> None:
    answer = answer_question(
        sales_summary,
        "¿Cuánto varió el último mes?",
        RecordingExplain(error=ExplanationUnavailable()),
    )

    assert [figure.id for figure in answer.figures] == ["periods.latest.percentage-change"]
    assert "Variación porcentual del último periodo: 50." in answer.answer


def test_the_fallback_lists_the_absolute_variation(sales_summary: InsightSummary) -> None:
    answer = answer_question(
        sales_summary,
        "¿De qué color es la hoja?",
        RecordingExplain(error=ExplanationUnavailable()),
    )

    assert "Variación absoluta del último periodo (3)" in answer.answer
