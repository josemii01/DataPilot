"""Configuración tipada del proceso, leída al arrancar.

No contiene negocio: orígenes CORS autorizados y modelo local. Host, puerto,
HTTPS y las rutas de certificado se pasan a uvicorn desde la línea de comandos.
"""

from __future__ import annotations

import os
from dataclasses import dataclass

DEFAULT_CORS_ORIGINS = ("https://localhost:3000",)
DEFAULT_OLLAMA_MODEL = "qwen3.5-9b"
DEFAULT_OLLAMA_BASE_URL = "http://localhost:11434"
DEFAULT_OLLAMA_NUM_PREDICT = 1024
DEFAULT_OLLAMA_THINK = False
DEFAULT_OLLAMA_TIMEOUT = 60
DEFAULT_OLLAMA_MAX_CONCURRENT = 1


@dataclass(frozen=True)
class Settings:
    """Configuración del servicio."""

    cors_origins: tuple[str, ...]
    ollama_model: str
    ollama_base_url: str
    ollama_json_format: bool
    ollama_num_predict: int | None
    ollama_think: bool
    ollama_timeout_seconds: int | None
    ollama_max_concurrent: int
    trace_endpoint: str | None


def _env_flag(name: str, default: bool) -> bool:
    value = os.environ.get(name, "").strip().lower()
    if value == "":
        return default
    return value not in ("0", "false", "no")


def _env_optional_int(name: str, default: int | None) -> int | None:
    """Entero del entorno, con el 0 como sin límite.

    `DATAPILOT_OLLAMA_NUM_PREDICT=0` promete «sin tope» en el README; la API
    de Ollama trata el 0 como un tope literal de cero tokens, así que se
    traduce a nulo, el valor con el que el cliente no pone límite.
    """
    value = os.environ.get(name, "").strip()
    if value == "":
        return default
    parsed = int(value)
    return parsed if parsed > 0 else None


def _env_positive_int(name: str, default: int) -> int:
    """Entero positivo del entorno; un valor vacío usa el predeterminado."""
    value = os.environ.get(name, "").strip()
    if value == "":
        return default
    parsed = int(value)
    if parsed <= 0:
        raise ValueError(f"{name} debe ser un entero positivo")
    return parsed


def load_settings() -> Settings:
    """Lee la configuración del entorno y aplica los valores de desarrollo."""
    origins = os.environ.get("DATAPILOT_CORS_ORIGINS", "")
    parsed_origins = tuple(origin.strip() for origin in origins.split(",") if origin.strip() != "")
    return Settings(
        cors_origins=parsed_origins if parsed_origins else DEFAULT_CORS_ORIGINS,
        ollama_model=os.environ.get("DATAPILOT_OLLAMA_MODEL", DEFAULT_OLLAMA_MODEL),
        ollama_base_url=os.environ.get(
            "DATAPILOT_OLLAMA_BASE_URL", DEFAULT_OLLAMA_BASE_URL
        ),
        ollama_json_format=_env_flag("DATAPILOT_OLLAMA_JSON_FORMAT", True),
        ollama_num_predict=_env_optional_int(
            "DATAPILOT_OLLAMA_NUM_PREDICT", DEFAULT_OLLAMA_NUM_PREDICT
        ),
        ollama_think=_env_flag("DATAPILOT_OLLAMA_THINK", DEFAULT_OLLAMA_THINK),
        ollama_timeout_seconds=_env_optional_int(
            "DATAPILOT_OLLAMA_TIMEOUT", DEFAULT_OLLAMA_TIMEOUT
        ),
        ollama_max_concurrent=_env_positive_int(
            "DATAPILOT_OLLAMA_MAX_CONCURRENT", DEFAULT_OLLAMA_MAX_CONCURRENT
        ),
        trace_endpoint=os.environ.get("DATAPILOT_TRACE_ENDPOINT", "").strip() or None,
    )
