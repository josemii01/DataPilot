"""Ruta HTTP del perfilado de hoja.

Valida la forma del payload de siete campos y traduce el perfil a JSON. Sin
Pandas y sin reglas de dominio: el cálculo vive en las capas de dentro.
"""

from __future__ import annotations

from datetime import date
from typing import Callable, Literal

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

from src.application.profile_sheet import ColumnProfile, SheetProfile
from src.application.sheet_payload import SheetPayload
from src.presentation.sheet_payload_request import SheetPayloadRequest


class NumericStatisticsResponse(BaseModel):
    """Estadísticas de una columna numérica."""

    mean: float
    median: float
    min: float
    max: float
    std: float | None


class CategoricalCountResponse(BaseModel):
    """Recuento de un valor categórico."""

    value: str
    count: int


class CategoricalStatisticsResponse(BaseModel):
    """Estadísticas de una columna categórica."""

    counts: list[CategoricalCountResponse]


class TemporalStatisticsResponse(BaseModel):
    """Rango de una columna temporal, en ISO YYYY-MM-DD."""

    model_config = ConfigDict(populate_by_name=True)

    min_date: str | None = Field(alias="minDate")
    max_date: str | None = Field(alias="maxDate")


class ColumnProfileResponse(BaseModel):
    """Perfil de una columna."""

    model_config = ConfigDict(populate_by_name=True)

    name: str
    type: Literal["numeric", "categorical", "temporal"]
    unique_count: int = Field(alias="uniqueCount")
    unique_sample: list[float | str] = Field(alias="uniqueSample")
    statistics: (
        NumericStatisticsResponse | CategoricalStatisticsResponse | TemporalStatisticsResponse
    )


class SheetProfileResponse(BaseModel):
    """Perfil de la hoja."""

    model_config = ConfigDict(populate_by_name=True)

    sheet_name: str = Field(alias="sheetName")
    address: str
    columns: list[ColumnProfileResponse]


ProfileSheet = Callable[[SheetPayload], SheetProfile]


def create_profile_router(profile: ProfileSheet) -> APIRouter:
    """Crea el router que sirve POST /profile con el caso de uso recibido."""
    router = APIRouter()

    @router.post("/profile", response_model=SheetProfileResponse)
    def profile_sheet_handler(payload: SheetPayloadRequest) -> SheetProfileResponse:
        return _profile_response(profile(payload.to_sheet_payload()))

    return router


def _profile_response(sheet_profile: SheetProfile) -> SheetProfileResponse:
    return SheetProfileResponse(
        sheet_name=sheet_profile.sheet_name,
        address=sheet_profile.address,
        columns=[_column_response(column) for column in sheet_profile.columns],
    )


def _column_response(column: ColumnProfile) -> ColumnProfileResponse:
    return ColumnProfileResponse(
        name=column.name,
        type=column.column_type,
        unique_count=column.unique_count,
        unique_sample=list(column.unique_sample),
        statistics=_statistics_response(column),
    )


def _statistics_response(
    column: ColumnProfile,
) -> NumericStatisticsResponse | CategoricalStatisticsResponse | TemporalStatisticsResponse:
    if column.numeric is not None:
        return NumericStatisticsResponse(
            mean=column.numeric.mean,
            median=column.numeric.median,
            min=column.numeric.minimum,
            max=column.numeric.maximum,
            std=column.numeric.std,
        )
    if column.temporal is not None:
        return TemporalStatisticsResponse(
            min_date=_iso_date(column.temporal.min_date),
            max_date=_iso_date(column.temporal.max_date),
        )
    return CategoricalStatisticsResponse(
        counts=[
            CategoricalCountResponse(value=count.value, count=count.count)
            for count in column.categorical
        ]
    )


def _iso_date(moment: date | None) -> str | None:
    if moment is None:
        return None
    return moment.isoformat()
