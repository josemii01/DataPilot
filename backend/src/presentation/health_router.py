"""Ruta HTTP de disponibilidad del motor.

Confirma que el servicio responde sin recibir ni devolver datos de la hoja: no
tiene cuerpo de petición y su respuesta solo lleva el estado del servicio.
"""

from __future__ import annotations

from fastapi import APIRouter
from pydantic import BaseModel


class HealthResponse(BaseModel):
    """Estado del servicio, sin payload de hoja ni cifras de la hoja."""

    status: str


def create_health_router() -> APIRouter:
    """Crea el router que sirve GET /health."""
    router = APIRouter()

    @router.get("/health", response_model=HealthResponse)
    def health_handler() -> HealthResponse:
        return HealthResponse(status="available")

    return router
