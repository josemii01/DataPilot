"""Ruta HTTP del diagnóstico de calidad de la hoja.

Valida la forma del payload de siete campos y traduce el diagnóstico a JSON.
Sin Pandas ni cálculo: toma del dominio el catálogo de tipos de incidencia
para que el contrato HTTP no pueda divergir de él.
"""

from __future__ import annotations

from typing import Callable, Literal

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

from src.application.diagnose_quality import QualityIssue, SheetQuality
from src.application.sheet_payload import SheetPayload
from src.domain.quality_rules import QUALITY_ISSUE_TYPES
from src.presentation.http_list_limits import MAX_LISTED_ISSUES
from src.presentation.sheet_payload_request import SheetPayloadRequest

QualityIssueType = Literal[*QUALITY_ISSUE_TYPES]


class QualityIssueResponse(BaseModel):
    """Incidencia de calidad de una celda o de una fila."""

    model_config = ConfigDict(populate_by_name=True)

    type: QualityIssueType
    column: str
    row: int
    reason: str


class SheetQualityResponse(BaseModel):
    """Resumen por tipo e incidencias de la hoja."""

    model_config = ConfigDict(populate_by_name=True)

    sheet_name: str = Field(alias="sheetName")
    address: str
    summary: dict[QualityIssueType, int]
    issue_count: int = Field(alias="issueCount")
    issues: list[QualityIssueResponse]


class QualityRequest(SheetPayloadRequest):
    """Payload del diagnóstico: las reglas de calidad leen la rejilla de fórmulas.

    `formulas` es opcional en HTTP; si falta, el motor reutiliza un diagnóstico
    previo solo cuando no hace falta leer fórmulas nuevas.
    """


DiagnoseQuality = Callable[[SheetPayload], SheetQuality]


def create_quality_router(diagnose_quality: DiagnoseQuality) -> APIRouter:
    """Crea el router que sirve POST /quality con el caso de uso recibido."""
    router = APIRouter()

    @router.post("/quality", response_model=SheetQualityResponse)
    def diagnose_quality_handler(payload: QualityRequest) -> SheetQualityResponse:
        return _quality_response(diagnose_quality(payload.to_sheet_payload()))

    return router


def _quality_response(sheet_quality: SheetQuality) -> SheetQualityResponse:
    all_issues = sheet_quality.issues
    return SheetQualityResponse(
        sheet_name=sheet_quality.sheet_name,
        address=sheet_quality.address,
        summary=dict(sheet_quality.summary),
        issue_count=len(all_issues),
        issues=[
            _issue_response(issue) for issue in all_issues[:MAX_LISTED_ISSUES]
        ],
    )


def _issue_response(issue: QualityIssue) -> QualityIssueResponse:
    return QualityIssueResponse(
        type=issue.type,
        column=issue.column,
        row=issue.row,
        reason=issue.reason,
    )
