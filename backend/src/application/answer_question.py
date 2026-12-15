"""Caso de uso: responder una pregunta sobre el resumen calculado.

La cifra la elige una regla determinista sobre las evidencias; el modelo solo
redacta. Sin modelo, o si la redacción trae otra cifra o una causa, la respuesta
se compone con la cifra calculada y su fuente. El modelo nunca ve las filas ni
el resumen entero: en el chat recibe solo la evidencia elegida y un par de
titulares. Las preguntas de seguimiento reutilizan la evidencia anterior y las
de dos cifras se responden sin modelo con las evidencias disponibles.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Sequence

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
    direction_matches,
    evidence_text,
    figures_for_question,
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

# Aviso de alcance cuando el panel leyó solo una parte de la hoja por el tope
# de filas o celdas: la cifra no se atribuye a la hoja completa.
TRUNCATED_SHEET_NOTICE = (
    "La hoja se leyó recortada por el límite de filas o celdas: las cifras "
    "corresponden solo a la parte leída."
)

_MAX_CHAT_HEADLINES = 2

# Motivos del respaldo cuando la respuesta no sale de una redacción aceptada
# del modelo. El panel mantiene el mismo catálogo en add-in/src/shared/chat.ts.
FALLBACK_REASON_WITHOUT_FIGURE = "sin-cifra-determinista"
FALLBACK_REASON_MODEL_UNAVAILABLE = "modelo-no-disponible"
FALLBACK_REASON_DRAFT_REJECTED = "redaccion-rechazada"


@dataclass(frozen=True)
class ChatAnswer:
    """Respuesta al chat, con la cifra calculada, su procedencia y los titulares.

    Los titulares son el subconjunto representativo del resumen que el panel
    ofrece como sugerencias de preguntas; acompañan a la respuesta y no la
    sustituyen. El motivo del respaldo explica por qué no se publica la
    redacción del modelo; es `None` cuando la respuesta no es un respaldo.
    """

    question: str
    answer: str
    figures: tuple[Evidence, ...]
    source: str
    suggestions: tuple[Evidence, ...]
    fallback_reason: str | None = None


def answer_question(
    summary: InsightSummary,
    question: str,
    explain: Explain,
    previous_evidence_id: str | None = None,
    truncated: bool = False,
) -> ChatAnswer:
    """Responde con una o dos cifras del resumen y una explicación verificada."""
    figures = figures_for_question(summary, question, previous_evidence_id)
    if asks_multiple_figures(question) or len(figures) > 1:
        return _from_summary(
            summary,
            question,
            figures,
            truncated,
            fallback_reason=(
                FALLBACK_REASON_WITHOUT_FIGURE if not figures else None
            ),
        )
    if not figures:
        # Sin cifra determinista no se llama al modelo: solo se desperdiciaría
        # una generación para descartar su salida.
        logger.info("sin cifra determinista; respuesta desde el resumen, sin modelo")
        return _from_summary(
            summary,
            question,
            (),
            truncated,
            fallback_reason=FALLBACK_REASON_WITHOUT_FIGURE,
        )
    figure = figures[0]
    try:
        explanation = explain.explain(
            ExplanationRequest(
                summary=summary,
                kind="chat",
                question=question,
                figure=figure,
                context=_chat_context(summary, figure),
            )
        )
    except ExplanationUnavailable as error:
        logger.warning("modelo no disponible, respaldo del resumen: %s", error)
        return _from_summary(
            summary,
            question,
            (figure,),
            truncated,
            fallback_reason=FALLBACK_REASON_MODEL_UNAVAILABLE,
        )

    text = explanation.text.strip()
    if (
        text == ""
        or has_causal_language(text)
        or not figures_match_evidence(text, (figure.id,), summary)
        or not direction_matches(text, (figure,))
        or not figure_in_text(text, figure)
    ):
        logger.info("salida del modelo rechazada, respaldo del resumen")
        return _from_summary(
            summary,
            question,
            (figure,),
            truncated,
            fallback_reason=FALLBACK_REASON_DRAFT_REJECTED,
        )

    return ChatAnswer(
        question=question,
        answer=_with_scope_notice(text, truncated),
        figures=(figure,),
        source=SOURCE_MODEL,
        suggestions=headlines(summary),
        fallback_reason=None,
    )


def _chat_context(summary: InsightSummary, figure: Evidence) -> tuple[Evidence, ...]:
    """Evidencia elegida y como máximo dos titulares pertinentes para el modelo."""
    others = [headline for headline in headlines(summary) if headline.id != figure.id]
    related = [headline for headline in others if headline.source == figure.source]
    remaining = [headline for headline in others if headline.source != figure.source]
    selected = (related + remaining)[:_MAX_CHAT_HEADLINES]
    return (figure, *selected)


def _from_summary(
    summary: InsightSummary,
    question: str,
    figures: Sequence[Evidence],
    truncated: bool,
    fallback_reason: str | None = None,
) -> ChatAnswer:
    """Respuesta sin modelo: con las cifras calculadas o con las alternativas.

    Sin cifra, la fuente es `SOURCE_SUMMARY_WITHOUT_FIGURE`: el panel no debe
    presentar el listado como una cantidad calculada. Si el resumen no tiene
    titulares, la respuesta no deja el listado vacío tras los dos puntos. El
    motivo del respaldo se conserva para que el panel distinga si faltaba la
    cifra, si el modelo no estaba o si su redacción se rechazó.
    """
    if figures:
        answer = _calculated_answer(summary, figures)
        selected = tuple(figures)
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
        selected = ()
        source = SOURCE_SUMMARY_WITHOUT_FIGURE
    return ChatAnswer(
        question=question,
        answer=_with_scope_notice(answer, truncated),
        figures=selected,
        source=source,
        suggestions=headlines(summary),
        fallback_reason=fallback_reason,
    )


def _calculated_answer(
    summary: InsightSummary, figures: Sequence[Evidence]
) -> str:
    """Texto determinista con una o varias cifras y su procedencia."""
    if len(figures) == 1:
        figure = figures[0]
        return (
            f"{figure.label}: {evidence_text(figure)}. "
            f"Fuente: {SOURCE_LABELS.get(figure.source, figure.source)} "
            f"del resumen calculado de {summary.sheet_name}."
        )
    items = "; ".join(
        f"{figure.label}: {evidence_text(figure)}" for figure in figures
    )
    labels: list[str] = []
    for figure in figures:
        label = SOURCE_LABELS.get(figure.source, figure.source)
        if label not in labels:
            labels.append(label)
    if len(labels) == 1:
        sources = labels[0]
    else:
        sources = f"{', '.join(labels[:-1])} y {labels[-1]}"
    return (
        f"{items}. Fuente: {sources} del resumen calculado de {summary.sheet_name}."
    )


def _with_scope_notice(answer: str, truncated: bool) -> str:
    """Añade el aviso de lectura parcial cuando la hoja se leyó recortada."""
    if not truncated:
        return answer
    return f"{answer} {TRUNCATED_SHEET_NOTICE}"
