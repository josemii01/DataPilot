"""Caso de uso: responder una pregunta sobre el resumen calculado.

La cifra la elige una regla determinista sobre las evidencias; el modelo solo
redacta. Sin modelo, o si la redacción trae otra cifra o una causa, la respuesta
se compone con la cifra calculada y su fuente. El modelo nunca ve las filas.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass

logger = logging.getLogger(__name__)

from src.application.headline_evidence import headlines
from src.domain.explanation import ExplanationRequest, ExplanationUnavailable, Explain
from src.domain.insight_summary import (
    SOURCE_MODEL,
    SOURCE_SUMMARY,
    SOURCE_SUMMARY_WITHOUT_FIGURE,
    Evidence,
    InsightSummary,
    asks_multiple_figures,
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
    """Respuesta al chat, con la cifra calculada, su procedencia y los titulares.

    Los titulares son el subconjunto representativo del resumen que el panel
    ofrece como sugerencias de preguntas; acompañan a la respuesta y no la
    sustituyen.
    """

    question: str
    answer: str
    figures: tuple[Evidence, ...]
    source: str
    suggestions: tuple[Evidence, ...]


def answer_question(
    summary: InsightSummary, question: str, explain: Explain
) -> ChatAnswer:
    """Responde con una cifra del resumen y una explicación verificada."""
    figure = figure_for_question(summary, question)
    if asks_multiple_figures(question):
        return ChatAnswer(
            question=question,
            answer=(
                "Solo respondo a una cifra por pregunta. Formula cada estadística "
                "por separado; el resumen calculado tiene todas."
            ),
            figures=(),
            source=SOURCE_SUMMARY_WITHOUT_FIGURE,
            suggestions=headlines(summary),
        )
    if figure is None:
        # Sin cifra determinista no se llama al modelo: solo se desperdiciaría
        # una generación para descartar su salida.
        logger.info("sin cifra determinista; respuesta desde el resumen, sin modelo")
        return _from_summary(summary, question, None)
    try:
        explanation = explain.explain(
            ExplanationRequest(
                summary=summary,
                kind="chat",
                question=question,
                figure=figure,
            )
        )
    except ExplanationUnavailable as error:
        logger.warning("modelo no disponible, respaldo del resumen: %s", error)
        return _from_summary(summary, question, figure)

    text = explanation.text.strip()
    if (
        text == ""
        or has_causal_language(text)
        or not figures_match_evidence(text, (figure.id,), summary)
        or not direction_matches(text, (figure,))
        or not figure_in_text(text, figure)
    ):
        logger.info("salida del modelo rechazada, respaldo del resumen")
        return _from_summary(summary, question, figure)

    return ChatAnswer(
        question=question,
        answer=text,
        figures=(figure,),
        source=SOURCE_MODEL,
        suggestions=headlines(summary),
    )


def _from_summary(
    summary: InsightSummary, question: str, figure: Evidence | None
) -> ChatAnswer:
    """Respuesta sin modelo: con la cifra calculada o con las alternativas.

    Sin cifra, la fuente es `SOURCE_SUMMARY_WITHOUT_FIGURE`: el panel no debe
    presentar el listado como una cantidad calculada. Si el resumen no tiene
    titulares, la respuesta no deja el listado vacío tras los dos puntos.
    """
    if figure is not None:
        answer = (
            f"{figure.label}: {evidence_text(figure)}. "
            f"Fuente: {SOURCE_LABELS.get(figure.source, figure.source)} "
            f"del resumen calculado de {summary.sheet_name}."
        )
        figures = (figure,)
        source = SOURCE_SUMMARY
    else:
        listing = "; ".join(
            f"{evidence.label} ({evidence_text(evidence)})"
            for evidence in headlines(summary)
        )
        if listing:
            answer = (
                f"Sobre {summary.sheet_name} puedo responder con estas cifras: {listing}."
            )
        else:
            answer = (
                f"Sobre {summary.sheet_name} no tengo una cifra que responder: "
                "el resumen calculado no tiene titulares."
            )
        figures = ()
        source = SOURCE_SUMMARY_WITHOUT_FIGURE
    return ChatAnswer(
        question=question,
        answer=answer,
        figures=figures,
        source=source,
        suggestions=headlines(summary),
    )
