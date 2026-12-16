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

    with pytest.raises(ExplanationUnavailable) as caught:
        explainer.explain(ExplanationRequest(summary=sales_summary, kind="chat"))

    assert caught.value.response_received is True
    assert "no es JSON" not in str(caught.value)
    assert isinstance(caught.value.__cause__, Exception)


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
    assert caught.value.response_received is False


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


class _FakeChatOllama:
    """Sustituto de ChatOllama que cuenta sus instancias."""

    instances = 0

    def __init__(self, **kwargs: object) -> None:
        type(self).instances += 1
        self.kwargs = kwargs

    def invoke(self, prompt: str) -> object:
        class _Response:
            content = '{"text":"Hay 0 celdas vacías."}'

        return _Response()


class _FakeStateGraph:
    """Sustituto de StateGraph que cuenta sus compilaciones."""

    compilations = 0

    def __init__(self, state: object) -> None:
        self.state = state

    def add_node(self, *args: object) -> None:
        return None

    def add_edge(self, *args: object) -> None:
        return None

    def compile(self) -> "_FakeStateGraph":
        type(self).compilations += 1
        return self

    def invoke(self, state: object) -> dict[str, str]:
        assert isinstance(state, dict)
        return {"text": state["prompt"] and '{"text":"Hay 0 celdas vacías."}'}


def test_the_client_and_the_graph_are_built_once_per_explainer(
    sales_summary: InsightSummary,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # RF-16 / escenario 16: ChatOllama y el grafo se crean una sola vez y la
    # segunda llamada los reutiliza.
    import sys
    import types

    ollama_module = types.ModuleType("langchain_ollama")
    ollama_module.ChatOllama = _FakeChatOllama  # type: ignore[attr-defined]
    graph_module = types.ModuleType("langgraph.graph")
    graph_module.START = object()  # type: ignore[attr-defined]
    graph_module.END = object()  # type: ignore[attr-defined]
    graph_module.StateGraph = _FakeStateGraph  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "langchain_ollama", ollama_module)
    monkeypatch.setitem(sys.modules, "langgraph.graph", graph_module)

    _FakeChatOllama.instances = 0
    _FakeStateGraph.compilations = 0
    explainer = OllamaExplainer(MODEL, BASE_URL)

    for _ in range(2):
        explanation = explainer.explain(ExplanationRequest(summary=sales_summary, kind="chat"))
        assert explanation.text == "Hay 0 celdas vacías."

    assert _FakeChatOllama.instances == 1
    assert _FakeStateGraph.compilations == 1
