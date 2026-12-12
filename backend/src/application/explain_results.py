"""Caso de uso: explicar el resumen calculado con evidencias.

Pide al puerto de explicación un informe en lenguaje natural y solo acepta sus
conclusiones si cada evidencia existe en el resumen, no hay números nuevos ni
lenguaje causal. Si el modelo falta o la salida no pasa, el informe se redacta
con los datos del resumen: las cifras siguen siendo las que calculó Python.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable

from src.domain.explanation import (
    ExplanationRequest,
    ExplanationUnavailable,
    Explain,
    ProposedInsight,
)
from src.domain.insight_summary import (
    EVIDENCE_SOURCES,
    SOURCE_MODEL,
    SOURCE_SUMMARY,
    Evidence,
    InsightSummary,
    evidence_index,
    evidence_text,
    figures_match_evidence,
    has_causal_language,
)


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
    try:
        explanation = explain.explain(
            ExplanationRequest(summary=summary, kind="report")
        )
    except ExplanationUnavailable:
        return _from_summary(summary)

    proposed = explanation.insights
    valid = tuple(item for item in proposed if _is_valid(item, summary))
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


def _is_valid(item: ProposedInsight, summary: InsightSummary) -> bool:
    if item.text.strip() == "" or not item.evidence_ids:
        return False
    index = evidence_index(summary)
    if any(evidence_id not in index for evidence_id in item.evidence_ids):
        return False
    if has_causal_language(item.text):
        return False
    return figures_match_evidence(item.text, item.evidence_ids, summary)


# Subconjunto representativo del respaldo: las dos primeras evidencias de cada
# origen. El volcado completo no es un informe: son tarjetas mecánicas.
_HEADLINES_PER_SOURCE = 2


def _from_summary(summary: InsightSummary) -> InsightsReport:
    """Informe determinista: una frase por evidencia destacada del resumen."""
    headlines: list[Evidence] = []
    for source in EVIDENCE_SOURCES:
        from_source = [evidence for evidence in summary.evidence if evidence.source == source]
        headlines.extend(from_source[:_HEADLINES_PER_SOURCE])
    return InsightsReport(
        sheet_name=summary.sheet_name,
        address=summary.address,
        insights=tuple(
            Insight(
                text=f"{evidence.label}: {evidence_text(evidence)}.",
                evidence_ids=(evidence.id,),
            )
            for evidence in headlines
        ),
        evidence=summary.evidence,
        source=SOURCE_SUMMARY,
    )
