"""Ruta HTTP de la detección de anomalías potenciales de la hoja.

Valida la forma del payload de siete campos y los cinco umbrales opcionales, y
traduce los hallazgos a JSON en camelCase. Sin Pandas ni cálculo: toma del
dominio el catálogo de métodos y los umbrales por defecto para que el contrato
HTTP no pueda divergir de él.
"""

from __future__ import annotations

from typing import Callable, Literal

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

from src.application.detect_anomalies import (
    PotentialAnomaly,
    SheetAnomalies,
)
from src.application.sheet_payload import SheetPayload
from src.domain.anomaly_rules import (
    ANOMALY_METHODS,
    DEFAULT_ANOMALY_THRESHOLDS,
    AnomalyThresholds,
)
from src.presentation.http_list_limits import MAX_LISTED_ISSUES
from src.presentation.sheet_payload_request import SheetPayloadRequest

AnomalyMethod = Literal[*ANOMALY_METHODS]


class AnomaliesRequest(SheetPayloadRequest):
    """Payload de la hoja más los cinco umbrales opcionales de los métodos."""

    iqr_factor: float = Field(
        default=DEFAULT_ANOMALY_THRESHOLDS.iqr_factor,
        alias="iqrFactor",
        gt=0,
    )
    z_score_threshold: float = Field(
        default=DEFAULT_ANOMALY_THRESHOLDS.z_score_threshold,
        alias="zScoreThreshold",
        gt=0,
    )
    modified_z_score_threshold: float = Field(
        default=DEFAULT_ANOMALY_THRESHOLDS.modified_z_score_threshold,
        alias="modifiedZScoreThreshold",
        gt=0,
    )
    moving_average_window: int = Field(
        default=DEFAULT_ANOMALY_THRESHOLDS.moving_average_window,
        alias="movingAverageWindow",
        ge=1,
    )
    moving_average_threshold: float = Field(
        default=DEFAULT_ANOMALY_THRESHOLDS.moving_average_threshold,
        alias="movingAverageThreshold",
        gt=0,
    )

    def to_domain(self) -> tuple[SheetPayload, AnomalyThresholds]:
        """Convierte la forma HTTP en el payload y los umbrales del dominio."""
        return (
            self.to_sheet_payload(),
            AnomalyThresholds(
                iqr_factor=self.iqr_factor,
                z_score_threshold=self.z_score_threshold,
                modified_z_score_threshold=self.modified_z_score_threshold,
                moving_average_window=self.moving_average_window,
                moving_average_threshold=self.moving_average_threshold,
            ),
        )


class AnomalyResponse(BaseModel):
    """Anomalía potencial de una celda numérica."""

    model_config = ConfigDict(populate_by_name=True)

    column: str
    column_index: int = Field(alias="columnIndex")
    row: int
    value: float
    method: AnomalyMethod
    deviation: float
    reason: str


class SheetAnomaliesResponse(BaseModel):
    """Anomalías potenciales de la hoja."""

    model_config = ConfigDict(populate_by_name=True)

    sheet_name: str = Field(alias="sheetName")
    address: str
    anomaly_count: int = Field(alias="anomalyCount")
    anomalies: list[AnomalyResponse]


DetectAnomalies = Callable[[SheetPayload, AnomalyThresholds], SheetAnomalies]


def create_anomalies_router(detect: DetectAnomalies) -> APIRouter:
    """Crea el router que sirve POST /anomalies con el caso de uso recibido."""
    router = APIRouter()

    @router.post("/anomalies", response_model=SheetAnomaliesResponse)
    def detect_anomalies_handler(request: AnomaliesRequest) -> SheetAnomaliesResponse:
        payload, thresholds = request.to_domain()
        return _anomalies_response(detect(payload, thresholds))

    return router


def _anomalies_response(sheet_anomalies: SheetAnomalies) -> SheetAnomaliesResponse:
    all_anomalies = sheet_anomalies.anomalies
    return SheetAnomaliesResponse(
        sheet_name=sheet_anomalies.sheet_name,
        address=sheet_anomalies.address,
        anomaly_count=len(all_anomalies),
        anomalies=[
            _anomaly_response(anomaly) for anomaly in all_anomalies[:MAX_LISTED_ISSUES]
        ],
    )


def _anomaly_response(anomaly: PotentialAnomaly) -> AnomalyResponse:
    return AnomalyResponse(
        column=anomaly.column,
        column_index=anomaly.column_index,
        row=anomaly.row,
        value=anomaly.value,
        method=anomaly.method,
        deviation=anomaly.deviation,
        reason=anomaly.reason,
    )
