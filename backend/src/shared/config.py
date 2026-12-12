"""Configuración tipada del proceso, leída al arrancar.

No contiene negocio: host, puerto y orígenes CORS autorizados. HTTPS y sus
rutas de certificado se pasan a uvicorn desde la línea de comandos.
"""

from __future__ import annotations

import os
from dataclasses import dataclass

DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8000
DEFAULT_CORS_ORIGINS = ("https://localhost:3000",)
DEFAULT_OLLAMA_MODEL = "qwen2.5:7b"
DEFAULT_OLLAMA_BASE_URL = "http://localhost:11434"


@dataclass(frozen=True)
class Settings:
    """Configuración del servicio."""

    host: str
    port: int
    cors_origins: tuple[str, ...]
    ollama_model: str
    ollama_base_url: str


def load_settings() -> Settings:
    """Lee la configuración del entorno y aplica los valores de desarrollo."""
    origins = os.environ.get("DATAPILOT_CORS_ORIGINS", "")
    parsed_origins = tuple(origin.strip() for origin in origins.split(",") if origin.strip() != "")
    return Settings(
        host=os.environ.get("DATAPILOT_HOST", DEFAULT_HOST),
        port=int(os.environ.get("DATAPILOT_PORT", DEFAULT_PORT)),
        cors_origins=parsed_origins if parsed_origins else DEFAULT_CORS_ORIGINS,
        ollama_model=os.environ.get("DATAPILOT_OLLAMA_MODEL", DEFAULT_OLLAMA_MODEL),
        ollama_base_url=os.environ.get(
            "DATAPILOT_OLLAMA_BASE_URL", DEFAULT_OLLAMA_BASE_URL
        ),
    )
