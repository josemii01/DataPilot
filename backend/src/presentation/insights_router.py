"""Ruta HTTP del informe de insights sobre el resumen calculado.

La petición exige la referencia opaca del resumen cacheado que devolvieron
`/analyze` o `/periods`. No transporta la rejilla de la hoja.
"""

from __future__ import annotations

from typing import Callable

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from src.application.explain_results import InsightsReport
from src.presentation.insight_evidence_response import EvidenceResponse, evidence_response

# Mismos campos prohibidos que en chat_router: la rejilla no sustituye la referencia.
FORBIDDEN_PAYLOAD_FIELDS = (
    "values",
    "formulas",
    "text",
    "sheetName",
    "sheet_name",
    "address",
    "rowCount",
    "row_count",
    "columnCount",
    "column_count",
    "hasHeader",
    "has_header",
    "granularity",
    "intervals",
    "measureColumn",
    "measureColumnIndex",
)


class InsightsRequest(BaseModel):
    """Informe sobre el resumen vigente identificado por summaryReference."""

    model_config = ConfigDict(populate_by_name=True, extra="forbid")

    summary_reference: str = Field(alias="summaryReference", min_length=1)

    @model_validator(mode="before")
    @classmethod
    def reject_sheet_payload(cls, data: object) -> object:
        if isinstance(data, dict):
            forbidden = sorted(key for key in data if key in FORBIDDEN_PAYLOAD_FIELDS)
            if forbidden:
                raise ValueError(
                    "/insights no acepta la rejilla ni el payload de la hoja "
                    f"({', '.join(forbidden)}); envía solo summaryReference"
                )
        return data

    @field_validator("summary_reference")
    @classmethod
    def reference_is_not_blank(cls, value: str) -> str:
        stripped = value.strip()
        if stripped == "":
            raise ValueError("summaryReference no puede estar vacía")
        return stripped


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


ExplainCached = Callable[[str], InsightsReport | None]


def create_insights_router(explain_cached: ExplainCached) -> APIRouter:
    """Crea el router que sirve POST /insights con el caso de uso recibido."""
    router = APIRouter()

    @router.post("/insights", response_model=InsightsReportResponse)
    def explain_insights_handler(request: InsightsRequest) -> InsightsReportResponse:
        report = explain_cached(request.summary_reference)
        if report is None:
            raise HTTPException(
                status_code=404,
                detail=(
                    "La referencia no corresponde a un resumen cacheado vigente; "
                    "vuelve a analizar la hoja para obtener una referencia nueva."
                ),
            )
        return _report_response(report)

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
