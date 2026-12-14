"""Titulares del resumen para el informe y el chat de respaldo.

El respaldo sin modelo no puede volcar las treinta y tantas evidencias: elige
las tres primeras de cada origen, empezando por la estadística que mejor
resume el origen (la media del perfil, la variación de los periodos, el
recuento de anomalías).
"""

from __future__ import annotations

from src.domain.insight_summary import EVIDENCE_SOURCES, Evidence, InsightSummary

_HEADLINES_PER_SOURCE = 3

# Sufijos que aportan una cifra representativa del origen; el resto se cubre
# con las primeras evidencias por posición.
_PREFERRED_SUFFIXES = (".mean", ".total", ".absolute-change", ".percentage-change", ".count")


def headlines(summary: InsightSummary) -> tuple[Evidence, ...]:
    """Subconjunto representativo del resumen, en orden estable."""
    headlines: list[Evidence] = []
    for source in EVIDENCE_SOURCES:
        from_source = [evidence for evidence in summary.evidence if evidence.source == source]
        headlines.extend(_pick(from_source))
    return tuple(headlines)


def _pick(from_source: list[Evidence]) -> list[Evidence]:
    chosen: list[Evidence] = []
    for suffix in _PREFERRED_SUFFIXES:
        for evidence in from_source:
            if evidence.id.endswith(suffix) and evidence not in chosen:
                chosen.append(evidence)
                break
        if len(chosen) == _HEADLINES_PER_SOURCE:
            return chosen
    for evidence in from_source:
        if evidence not in chosen:
            chosen.append(evidence)
        if len(chosen) == _HEADLINES_PER_SOURCE:
            break
    return chosen
