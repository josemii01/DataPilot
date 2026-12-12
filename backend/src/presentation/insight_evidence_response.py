"""Forma HTTP de una evidencia del resumen, compartida por informe y chat."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field

from src.domain.insight_summary import Evidence, evidence_text


class EvidenceResponse(BaseModel):
    """Dato calculado con su identificador, procedencia y valor legible."""

    model_config = ConfigDict(populate_by_name=True)

    id: str
    source: str
    label: str
    value: str
    number: float | None = None


def evidence_response(evidence: Evidence) -> EvidenceResponse:
    """Traduce una evidencia del dominio a la forma HTTP."""
    return EvidenceResponse(
        id=evidence.id,
        source=evidence.source,
        label=evidence.label,
        value=evidence_text(evidence),
        number=evidence.number,
    )
