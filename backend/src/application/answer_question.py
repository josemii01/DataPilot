"""Caso de uso: responder una pregunta sobre el resumen calculado.

La cifra la elige una regla determinista sobre las evidencias; el modelo solo
redacta. Sin modelo, o si la redacción trae otra cifra o una causa, la respuesta
se compone con la cifra calculada y su fuente. El modelo nunca ve las filas.
"""

from __future__ import annotations

from dataclasses import dataclass

from src.application.headline_evidence import headlines
from src.domain.explanation import ExplanationRequest, ExplanationUnavailable, Explain
from src.domain.insight_summary import (
    SOURCE_MODEL,
    SOURCE_SUMMARY,
    Evidence,
    InsightSummary,
    evidence_text,
    direction_matches,
    figure_for_question,
    figure_in_text,
    figures_match_evidence,
    has_causal_language,
)

SOURCE_LABELS = {
    "profile": "perfil",
    "quality": "calidad",
    "periods": "periodos",
    "anomalies": "anomalías",
}


@dataclass(frozen=True)
class ChatAnswer:
    """Respuesta al chat, con la cifra calculada y su procedencia."""

    question: str
    answer: str
    figures: tuple[Evidence, ...]
    source: str


def answer_question(
    summary: InsightSummary, question: str, explain: Explain
) -> ChatAnswer:
    """Responde con una cifra del resumen y una explicación verificada."""
    figure = figure_for_question(summary, question)
    try:
        explanation = explain.explain(
            ExplanationRequest(
                summary=summary,
                kind="chat",
                question=question,
                figure=figure,
            )
        )
    except ExplanationUnavailable:
        return _from_summary(summary, question, figure)

    text = explanation.text.strip()
    cited = (figure,) if figure is not None else ()
    # Sin cifra determinista no se publica una opinión del modelo: la respuesta
    # sale del resumen calculado, que orienta sobre qué se puede preguntar.
    if figure is None:
        return _from_summary(summary, question, None)
    figures_ok = figures_match_evidence(text, (figure.id,), summary)
    if (
        text == ""
        or has_causal_language(text)
        or not figures_ok
        or not direction_matches(text, cited)
        or not figure_in_text(text, figure)
    ):
        return _from_summary(summary, question, figure)

    return ChatAnswer(
        question=question,
        answer=text,
        figures=(figure,) if figure is not None else (),
        source=SOURCE_MODEL,
    )


def _from_summary(
    summary: InsightSummary, question: str, figure: Evidence | None
) -> ChatAnswer:
    """Respuesta sin modelo o sin cifra: la cifra calculada o qué se puede preguntar."""
    if figure is not None:
        answer = (
            f"{figure.label}: {evidence_text(figure)}. "
            f"Fuente: {SOURCE_LABELS.get(figure.source, figure.source)} "
            f"del resumen calculado de {summary.sheet_name}."
        )
        figures = (figure,)
    else:
        listing = "; ".join(
            f"{evidence.label} ({evidence_text(evidence)})"
            for evidence in headlines(summary)
        )
        answer = (
            f"El resumen calculado de {summary.sheet_name} "
            f"no tiene una cifra para esa pregunta. Puedes preguntar por: {listing}."
        )
        figures = ()
    return ChatAnswer(
        question=question,
        answer=answer,
        figures=figures,
        source=SOURCE_SUMMARY,
    )
