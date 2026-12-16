"""Ruta HTTP de la comparación de periodos de la hoja.

Valida la forma del payload de siete campos, la granularidad y los intervalos
opcionales, y traduce la comparación a JSON. Sin Pandas ni cálculo: toma del
dominio los catálogos para que el contrato HTTP no pueda divergir de ellos.
"""

from __future__ import annotations

from datetime import date
from typing import Callable, Literal

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field, model_validator

from src.application.choose_measure_column import resolve_measure_column_index
from src.application.compare_periods import (
    PeriodComparison,
    PeriodValue,
    SheetPeriodComparison,
)
from src.application.profile_sheet import SheetProfile
from src.application.sheet_payload import SheetPayload
from src.domain.period_comparison import (
    PERIOD_COMPARISON_KINDS,
    PERIOD_GRANULARITIES,
    PeriodGranularity,
    PeriodIntervals,
)
from src.presentation.sheet_payload_request import SheetPayloadRequest

PeriodGranularityName = Literal[*PERIOD_GRANULARITIES]
PeriodComparisonKind = Literal[*PERIOD_COMPARISON_KINDS]


class IntervalRequest(BaseModel):
    """Dos intervalos de fechas con los extremos incluidos, en ISO YYYY-MM-DD."""

    model_config = ConfigDict(populate_by_name=True)

    current_start: date = Field(alias="currentStart")
    current_end: date = Field(alias="currentEnd")
    previous_start: date = Field(alias="previousStart")
    previous_end: date = Field(alias="previousEnd")

    @model_validator(mode="after")
    def start_not_after_end(self) -> "IntervalRequest":
        """Cada intervalo empieza el mismo día o antes de terminar."""
        if self.current_start > self.current_end:
            raise ValueError("currentStart no puede ser posterior a currentEnd")
        if self.previous_start > self.previous_end:
            raise ValueError("previousStart no puede ser posterior a previousEnd")
        return self

    def to_domain(self) -> PeriodIntervals:
        """Convierte la forma HTTP en el valor de dominio."""
        return PeriodIntervals(
            current_start=self.current_start,
            current_end=self.current_end,
            previous_start=self.previous_start,
            previous_end=self.previous_end,
        )


class PeriodsRequest(SheetPayloadRequest):
    """Payload de la hoja más la granularidad y los intervalos opcionales."""

    granularity: PeriodGranularityName
    intervals: IntervalRequest | None = None
    measure_column_index: int | None = Field(default=None, alias="measureColumnIndex")
    measure_column: str | None = Field(default=None, alias="measureColumn")

    def to_domain(
        self,
    ) -> tuple[SheetPayload, PeriodGranularity, PeriodIntervals | None]:
        """Convierte la forma HTTP en los valores del caso de uso."""
        return (
            self.to_sheet_payload(),
            PeriodGranularity(self.granularity),
            self.intervals.to_domain() if self.intervals is not None else None,
        )


class PeriodValueResponse(BaseModel):
    """Valor y recuento de filas de un periodo."""

    model_config = ConfigDict(populate_by_name=True)

    period: str
    value: float | None
    rows: int


class PeriodComparisonResponse(BaseModel):
    """Comparación entre el periodo actual y el anterior."""

    model_config = ConfigDict(populate_by_name=True)

    kind: PeriodComparisonKind
    current: PeriodValueResponse
    previous: PeriodValueResponse
    absolute_change: float | None = Field(alias="absoluteChange")
    percentage_change: float | None = Field(alias="percentageChange")


class SheetPeriodComparisonResponse(BaseModel):
    """Comparaciones de la hoja, columnas usadas y referencia del resumen cacheado."""

    model_config = ConfigDict(populate_by_name=True)

    sheet_name: str = Field(alias="sheetName")
    address: str
    date_column: str | None = Field(alias="dateColumn")
    measure_column: str | None = Field(alias="measureColumn")
    comparisons: list[PeriodComparisonResponse]
    summary_reference: str = Field(alias="summaryReference")


Fingerprint = Callable[[SheetPayload], int]
ProfileSheet = Callable[[SheetPayload, int | None], SheetProfile]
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


def create_periods_router(
    compare: ComparePeriods,
    summary_reference: SummaryReference,
    sheet_fingerprint: Fingerprint,
    profile_sheet: ProfileSheet,
) -> APIRouter:
    """Crea el router que sirve POST /periods con los casos de uso recibidos."""
    router = APIRouter()

    @router.post("/periods", response_model=SheetPeriodComparisonResponse)
    def compare_periods_handler(request: PeriodsRequest) -> SheetPeriodComparisonResponse:
        payload, granularity, intervals = request.to_domain()
        fingerprint = sheet_fingerprint(payload)
        sheet_profile = profile_sheet(payload, fingerprint)
        resolved_measure = resolve_measure_column_index(
            sheet_profile,
            request.measure_column_index,
            request.measure_column,
        )
        comparison = compare(
            payload,
            granularity,
            intervals,
            fingerprint,
            request.measure_column_index,
            request.measure_column,
            resolved_measure,
        )
        reference = summary_reference(
            payload,
            granularity,
            intervals,
            fingerprint,
            request.measure_column_index,
            request.measure_column,
            resolved_measure,
        )
        return _comparison_response(comparison, reference)

    return router


def _comparison_response(
    sheet_comparison: SheetPeriodComparison,
    summary_reference: str,
) -> SheetPeriodComparisonResponse:
    return SheetPeriodComparisonResponse(
        sheet_name=sheet_comparison.sheet_name,
        address=sheet_comparison.address,
        date_column=sheet_comparison.date_column,
        measure_column=sheet_comparison.measure_column,
        comparisons=[
            _period_comparison_response(comparison)
            for comparison in sheet_comparison.comparisons
        ],
        summary_reference=summary_reference,
    )


def _period_comparison_response(comparison: PeriodComparison) -> PeriodComparisonResponse:
    return PeriodComparisonResponse(
        kind=comparison.kind,
        current=_period_value_response(comparison.current),
        previous=_period_value_response(comparison.previous),
        absolute_change=comparison.absolute_change,
        percentage_change=comparison.percentage_change,
    )


def _period_value_response(value: PeriodValue) -> PeriodValueResponse:
    return PeriodValueResponse(period=value.period, value=value.value, rows=value.rows)
