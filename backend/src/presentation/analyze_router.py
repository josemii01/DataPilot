"""Ruta HTTP del análisis agrupado de la hoja.

Valida la forma del payload completo (con fórmulas) y devuelve en una sola
respuesta el perfil, la calidad, las anomalías y la comparación de periodos que
el panel pide al leer una hoja. No reimplementa cálculo: llama a los cuatro
casos de uso ya conectados a la caché y traduce sus resultados a los contratos
HTTP existentes. La huella de la rejilla se calcula una sola vez y se pasa a los
cuatro casos de uso.
"""

from __future__ import annotations

from typing import Callable

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict

from src.application.compare_periods import SheetPeriodComparison
from src.application.detect_anomalies import SheetAnomalies
from src.application.diagnose_quality import SheetQuality
from src.application.profile_sheet import SheetProfile
from src.application.sheet_payload import SheetPayload
from src.domain.anomaly_rules import DEFAULT_ANOMALY_THRESHOLDS, AnomalyThresholds
from src.domain.period_comparison import PeriodGranularity, PeriodIntervals
from src.presentation.anomalies_router import (
    SheetAnomaliesResponse,
    _anomalies_response,
)
from src.presentation.periods_router import (
    IntervalRequest,
    PeriodGranularityName,
    SheetPeriodComparisonResponse,
    _comparison_response,
)
from src.presentation.profile_router import SheetProfileResponse, _profile_response
from src.presentation.quality_router import SheetQualityResponse, _quality_response
from src.presentation.sheet_payload_request import SheetPayloadRequest

ProfileSheet = Callable[[SheetPayload, int | None], SheetProfile]
DiagnoseQuality = Callable[[SheetPayload, int | None], SheetQuality]
DetectAnomalies = Callable[[SheetPayload, AnomalyThresholds, int | None], SheetAnomalies]
ComparePeriods = Callable[
    [SheetPayload, PeriodGranularity, PeriodIntervals | None, int | None],
    SheetPeriodComparison,
]
SheetFingerprint = Callable[[SheetPayload], int]


class AnalyzeRequest(SheetPayloadRequest):
    """Payload completo del análisis agrupado: incluye la rejilla de fórmulas.

    La granularidad y los intervalos son opcionales para que los clientes
    existentes sigan funcionando; por defecto se comparan periodos por mes.
    """

    formulas: list[list[str]]
    granularity: PeriodGranularityName = "month"
    intervals: IntervalRequest | None = None


class AnalyzeResponse(BaseModel):
    """Perfil, calidad, anomalías y periodos de la hoja en una sola respuesta."""

    model_config = ConfigDict(populate_by_name=True)

    profile: SheetProfileResponse
    quality: SheetQualityResponse
    anomalies: SheetAnomaliesResponse
    periods: SheetPeriodComparisonResponse


def create_analyze_router(
    profile: ProfileSheet,
    quality: DiagnoseQuality,
    detect: DetectAnomalies,
    compare: ComparePeriods,
    sheet_fingerprint: SheetFingerprint,
) -> APIRouter:
    """Crea el router que sirve POST /analyze con los casos de uso recibidos."""
    router = APIRouter()

    @router.post("/analyze", response_model=AnalyzeResponse)
    def analyze_sheet_handler(payload: AnalyzeRequest) -> AnalyzeResponse:
        sheet_payload = payload.to_sheet_payload()
        fingerprint = sheet_fingerprint(sheet_payload)
        granularity = PeriodGranularity(payload.granularity)
        intervals = payload.intervals.to_domain() if payload.intervals is not None else None
        return AnalyzeResponse(
            profile=_profile_response(profile(sheet_payload, fingerprint)),
            quality=_quality_response(quality(sheet_payload, fingerprint)),
            anomalies=_anomalies_response(
                detect(sheet_payload, DEFAULT_ANOMALY_THRESHOLDS, fingerprint)
            ),
            periods=_comparison_response(
                compare(sheet_payload, granularity, intervals, fingerprint)
            ),
        )

    return router
