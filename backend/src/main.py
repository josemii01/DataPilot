"""Raíz de composición del motor Python de DataPilot.

Compone la configuración, los adaptadores de cálculo y las rutas del servicio.

HTTPS de desarrollo: el certificado ya confiado por Excel lo genera
`npx office-addin-dev-certs install` desde `add-in/` y queda en
`%USERPROFILE%\\.office-addin-dev-certs`. Arranque:

    uvicorn src.main:app --host 127.0.0.1 --port 8000 ^
        --ssl-keyfile "%USERPROFILE%\\.office-addin-dev-certs\\localhost.key" ^
        --ssl-certfile "%USERPROFILE%\\.office-addin-dev-certs\\localhost.crt"

Sin esas rutas uvicorn sirve HTTP; ninguna clave vive en el repositorio.
"""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from src.application.profile_sheet import SheetPayload, SheetProfile, profile_sheet
from src.infrastructure.pandas_column_statistics import PandasColumnStatistics
from src.infrastructure.pandas_date_text import PandasDateText
from src.presentation.profile_router import create_profile_router
from src.shared.config import load_settings


def create_app() -> FastAPI:
    """Crea la aplicación y conecta configuración, adaptadores y rutas."""
    settings = load_settings()
    date_text = PandasDateText()
    column_statistics = PandasColumnStatistics()

    def profile(payload: SheetPayload) -> SheetProfile:
        return profile_sheet(payload, date_text, column_statistics)

    app = FastAPI(title="DataPilot")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_methods=["POST"],
        allow_headers=["Content-Type"],
    )
    app.include_router(create_profile_router(profile))
    return app


app = create_app()
