"""Ruta HTTP del análisis agrupado de la hoja.

Valida la forma del payload completo (con fórmulas) y devuelve en una sola
respuesta el perfil, la calidad, las anomalías y la comparación de periodos que
el panel pide al leer una hoja, junto con la referencia opaca del resumen ya
cacheado para la misma hoja, encabezado, granularidad e intervalos. No
reimplementa cálculo: llama a los cuatro casos de uso ya conectados a la caché
y traduce sus resultados a los contratos HTTP existentes. La huella de la
rejilla se calcula una sola vez y se pasa a los cuatro casos de uso.
"""

from __future__ import annotations

from typing import Callable

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

from src.application.compare_periods import SheetPeriodComparison
from src.application.detect_anomalies import SheetAnomalies
from src.application.diagnose_quality import SheetQuality
from src.application.profile_sheet import SheetProfile
from src.application.choose_measure_column import resolve_measure_column_index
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
    [
        SheetPayload,
        PeriodGranularity,
        PeriodIntervals | None,
        int | None,
        int | None,
        str | None,
        int | None,
    ],
    SheetPeriodComparison,
]
SheetFingerprint = Callable[[SheetPayload], int]
SummaryReference = Callable[
    [
        SheetPayload,
        PeriodGranularity,
        PeriodIntervals | None,
        int | None,
        int | None,
        str | None,
        int | None,
    ],
    str,
]


class AnalyzeRequest(SheetPayloadRequest):
    """Payload completo del análisis agrupado: incluye la rejilla de fórmulas.

    La granularidad y los intervalos son opcionales para que los clientes
    existentes sigan funcionando; por defecto se comparan periodos por mes.
    """

    formulas: list[list[str]]
    granularity: PeriodGranularityName = "month"
    intervals: IntervalRequest | None = None
    measure_column_index: int | None = Field(default=None, alias="measureColumnIndex")
    measure_column: str | None = Field(default=None, alias="measureColumn")


class AnalyzeResponse(BaseModel):
    """Perfil, calidad, anomalías, periodos y referencia del resumen cacheado."""

    model_config = ConfigDict(populate_by_name=True)

    profile: SheetProfileResponse
    quality: SheetQualityResponse
    anomalies: SheetAnomaliesResponse
    periods: SheetPeriodComparisonResponse
    summary_reference: str = Field(alias="summaryReference")


def create_analyze_router(
    profile: ProfileSheet,
    quality: DiagnoseQuality,
    detect: DetectAnomalies,
    compare: ComparePeriods,
    sheet_fingerprint: SheetFingerprint,
    summary_reference: SummaryReference,
) -> APIRouter:
    """Crea el router que sirve POST /analyze con los casos de uso recibidos."""
    router = APIRouter()

    @router.post("/analyze", response_model=AnalyzeResponse)
    def analyze_sheet_handler(payload: AnalyzeRequest) -> AnalyzeResponse:
        sheet_payload = payload.to_sheet_payload()
        fingerprint = sheet_fingerprint(sheet_payload)
        granularity = PeriodGranularity(payload.granularity)
        intervals = payload.intervals.to_domain() if payload.intervals is not None else None
        sheet_profile = profile(sheet_payload, fingerprint)
        profile_response = _profile_response(sheet_profile)
        resolved_measure = resolve_measure_column_index(
            sheet_profile,
            payload.measure_column_index,
            payload.measure_column,
        )
        quality_response = _quality_response(quality(sheet_payload, fingerprint))
        anomalies_response = _anomalies_response(
            detect(sheet_payload, DEFAULT_ANOMALY_THRESHOLDS, fingerprint)
        )
        comparison = compare(
            sheet_payload,
            granularity,
            intervals,
            fingerprint,
            payload.measure_column_index,
            payload.measure_column,
            resolved_measure,
        )
        reference = summary_reference(
            sheet_payload,
            granularity,
            intervals,
            fingerprint,
            payload.measure_column_index,
            payload.measure_column,
            resolved_measure,
        )
        return AnalyzeResponse(
            profile=profile_response,
            quality=quality_response,
            anomalies=anomalies_response,
            periods=_comparison_response(comparison, reference),
            summary_reference=reference,
        )

    return router
