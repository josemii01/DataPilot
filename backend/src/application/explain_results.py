"""Caso de uso: explicar el resumen calculado con evidencias.

Pide al puerto de explicación un informe en lenguaje natural y solo acepta sus
conclusiones si cada evidencia existe en el resumen, no hay números nuevos ni
lenguaje causal. Si el modelo falta o la salida no pasa, el informe se redacta
con los datos del resumen: las cifras siguen siendo las que calculó Python.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Callable

from src.application.headline_evidence import headlines
from src.domain.explanation import (
    ExplanationRequest,
    ExplanationUnavailable,
    Explain,
    ProposedInsight,
)
from src.domain.insight_summary import (
    SOURCE_MODEL,
    SOURCE_SUMMARY,
    Evidence,
    InsightSummary,
    evidence_index,
    evidence_text,
    direction_matches,
    figure_in_text,
    figures_match_evidence,
    has_causal_language,
)

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Insight:
    """Conclusión del informe con las evidencias que la sostienen."""

    text: str
    evidence_ids: tuple[str, ...]


@dataclass(frozen=True)
class InsightsReport:
    """Informe sobre la hoja y la procedencia de su redacción."""

    sheet_name: str
    address: str
    insights: tuple[Insight, ...]
    evidence: tuple[Evidence, ...]
    source: str


ExplainResults = Callable[[InsightSummary], InsightsReport]


def explain_results(summary: InsightSummary, explain: Explain) -> InsightsReport:
    """Explica el resumen; nunca deja pasar una cifra o causa inventada."""
    if not _has_deterministic_figure(summary):
        logger.info("sin cifra determinista; informe desde el resumen, sin modelo")
        return _from_summary(summary)
    try:
        explanation = explain.explain(
            ExplanationRequest(summary=summary, kind="report")
        )
    except ExplanationUnavailable as error:
        logger.warning("modelo no disponible, respaldo del resumen: %s", error)
        return _from_summary(summary)

    proposed = explanation.insights
    reasons = [
        (item, _validation_reason(item, summary))
        for item in proposed
    ]
    valid = tuple(item for item, reason in reasons if reason is None)
    for item, reason in reasons:
        if reason is not None:
            logger.info("conclusión del modelo rechazada (%s)", reason)
    if not valid:
        return _from_summary(summary)

    return InsightsReport(
        sheet_name=summary.sheet_name,
        address=summary.address,
        insights=tuple(
            Insight(text=item.text.strip(), evidence_ids=item.evidence_ids)
            for item in valid
        ),
        evidence=summary.evidence,
        source=SOURCE_MODEL,
    )


def _has_deterministic_figure(summary: InsightSummary) -> bool:
    """El resumen contiene al menos una cifra calculada que respalde el informe."""
    return any(
        evidence.number is not None
        or isinstance(evidence.value, (int, float))
        for evidence in summary.evidence
    )


def _validation_reason(item: ProposedInsight, summary: InsightSummary) -> str | None:
    """Motivo por el que se descarta una conclusión del modelo, o nada si vale."""
    if item.text.strip() == "" or not item.evidence_ids:
        return "vacía"
    index = evidence_index(summary)
    if any(evidence_id not in index for evidence_id in item.evidence_ids):
        return "evidencia"
    if has_causal_language(item.text):
        return "causa"
    cited = tuple(index[evidence_id] for evidence_id in item.evidence_ids)
    if not any(figure_in_text(item.text, evidence) for evidence in cited):
        return "cifra"
    if not direction_matches(item.text, cited):
        return "dirección"
    if not figures_match_evidence(item.text, item.evidence_ids, summary):
        return "cifra"
    return None


def _from_summary(summary: InsightSummary) -> InsightsReport:
    """Informe determinista: una frase por evidencia destacada del resumen."""
    return InsightsReport(
        sheet_name=summary.sheet_name,
        address=summary.address,
        insights=tuple(
            Insight(
                text=f"{evidence.label}: {evidence_text(evidence)}.",
                evidence_ids=(evidence.id,),
            )
            for evidence in headlines(summary)
        ),
        evidence=summary.evidence,
        source=SOURCE_SUMMARY,
    )
