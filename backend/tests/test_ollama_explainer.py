"""Adaptador del modelo: JSON validado, prompt de datos y fallos controlados."""

from __future__ import annotations

import pytest

from src.domain.explanation import ExplanationRequest, ExplanationUnavailable
from src.domain.insight_summary import DATA_INSTRUCTION, InsightSummary, find_evidence
from src.infrastructure.ollama_explainer import OllamaExplainer

MODEL = "qwen2.5:7b"
BASE_URL = "http://localhost:11434"


def _explainer(generate: object) -> OllamaExplainer:
    return OllamaExplainer(MODEL, BASE_URL, generate=generate)  # type: ignore[arg-type]


def test_the_report_json_is_validated(sales_summary: InsightSummary) -> None:
    raw = (
        '{"insights":[{"text":"Hay 0 celdas vacías.",'
        '"evidenceIds":["quality.empty-cell"]}]}'
    )
    explainer = _explainer(lambda prompt: raw)

    explanation = explainer.explain(
        ExplanationRequest(summary=sales_summary, kind="report")
    )

    assert explanation.insights[0].text == "Hay 0 celdas vacías."
    assert explanation.insights[0].evidence_ids == ("quality.empty-cell",)
    assert explanation.text == ""


def test_the_chat_json_is_validated(sales_summary: InsightSummary) -> None:
    explainer = _explainer(lambda prompt: '{"text":"Hay 0 celdas vacías."}')

    explanation = explainer.explain(
        ExplanationRequest(summary=sales_summary, kind="chat")
    )

    assert explanation.text == "Hay 0 celdas vacías."
    assert explanation.insights == ()


def test_json_fences_are_accepted(sales_summary: InsightSummary) -> None:
    raw = '```json\n{"text":"Sin cambios."}\n```'
    explainer = _explainer(lambda prompt: raw)

    explanation = explainer.explain(
        ExplanationRequest(summary=sales_summary, kind="chat")
    )

    assert explanation.text == "Sin cambios."


def test_an_invalid_json_is_unavailable(sales_summary: InsightSummary) -> None:
    explainer = _explainer(lambda prompt: "no es JSON")

    with pytest.raises(ExplanationUnavailable):
        explainer.explain(ExplanationRequest(summary=sales_summary, kind="chat"))


def test_a_missing_evidence_id_field_is_unavailable(
    sales_summary: InsightSummary,
) -> None:
    raw = '{"insights":[{"text":"Hay 0 celdas vacías."}]}'
    explainer = _explainer(lambda prompt: raw)

    with pytest.raises(ExplanationUnavailable):
        explainer.explain(ExplanationRequest(summary=sales_summary, kind="report"))


def test_a_generator_failure_is_unavailable(sales_summary: InsightSummary) -> None:
    def fail(prompt: str) -> str:
        raise RuntimeError("Ollama no responde")

    explainer = _explainer(fail)

    with pytest.raises(ExplanationUnavailable) as caught:
        explainer.explain(ExplanationRequest(summary=sales_summary, kind="chat"))

    assert isinstance(caught.value.cause, RuntimeError)


def test_the_prompt_carries_only_the_summary_and_the_question(
    sales_summary: InsightSummary,
) -> None:
    prompts: list[str] = []

    def capture(prompt: str) -> str:
        prompts.append(prompt)
        return '{"text":"Hay 0 celdas vacías."}'

    explainer = _explainer(capture)
    figure = find_evidence(sales_summary, "quality.empty-cell")

    explainer.explain(
        ExplanationRequest(
            summary=sales_summary,
            kind="chat",
            question="¿Cuántas celdas vacías hay?",
            figure=figure,
        )
    )

    prompt = prompts[0]
    assert "<datos-calculados>" in prompt
    assert DATA_INSTRUCTION in prompt
    assert "quality.empty-cell" in prompt
    assert "Pregunta del usuario" in prompt
    assert "id=quality.empty-cell" in prompt
    assert "Teclado" not in prompt
    assert "values" not in prompt
