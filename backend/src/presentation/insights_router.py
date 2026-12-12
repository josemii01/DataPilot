"""Ruta HTTP del informe de insights sobre el resumen calculado.

Valida la forma del payload de siete campos y traduce el informe a JSON. El
resumen se construye en la capa de aplicación; aquí no hay Pandas, Ollama ni
reglas de dominio.
"""

from __future__ import annotations

from typing import Callable

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

from src.application.explain_results import InsightsReport
from src.application.sheet_payload import SheetPayload
from src.presentation.insight_evidence_response import EvidenceResponse, evidence_response
from src.presentation.sheet_payload_request import SheetPayloadRequest


class InsightResponse(BaseModel):
    """Conclusión del informe con los ids de las evidencias que la sostienen."""

    model_config = ConfigDict(populate_by_name=True)

    text: str
    evidence_ids: list[str] = Field(alias="evidenceIds")


class InsightsReportResponse(BaseModel):
    """Informe de la hoja, sus evidencias y la procedencia de la redacción."""

    model_config = ConfigDict(populate_by_name=True)

    sheet_name: str = Field(alias="sheetName")
    address: str
    insights: list[InsightResponse]
    evidence: list[EvidenceResponse]
    source: str


ExplainResults = Callable[[SheetPayload], InsightsReport]


def create_insights_router(explain: ExplainResults) -> APIRouter:
    """Crea el router que sirve POST /insights con el caso de uso recibido."""
    router = APIRouter()

    @router.post("/insights", response_model=InsightsReportResponse)
    def explain_insights_handler(payload: SheetPayloadRequest) -> InsightsReportResponse:
        return _report_response(explain(payload.to_sheet_payload()))

    return router


def _report_response(report: InsightsReport) -> InsightsReportResponse:
    return InsightsReportResponse(
        sheet_name=report.sheet_name,
        address=report.address,
        insights=[
            InsightResponse(text=insight.text, evidence_ids=list(insight.evidence_ids))
            for insight in report.insights
        ],
        evidence=[evidence_response(evidence) for evidence in report.evidence],
        source=report.source,
    )


__all__ = ["InsightResponse", "InsightsReportResponse", "create_insights_router"]
