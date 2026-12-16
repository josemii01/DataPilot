"""Configuración Docker opcional: solo el backend, Ollama como servicio optativo.

El compose levanta la API FastAPI y define Ollama como servicio de perfil
opcional; el add-in de Excel, su TLS y los certificados se quedan en el host.
"""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

import pytest
import yaml

REPO_ROOT = Path(__file__).resolve().parents[2]
COMPOSE_FILE = REPO_ROOT / "docker-compose.yml"
DOCKERFILE = REPO_ROOT / "backend" / "Dockerfile"
DOCKERIGNORE = REPO_ROOT / "backend" / ".dockerignore"


def test_compose_defines_api_tls_proxy_and_optional_ollama() -> None:
    compose_text = COMPOSE_FILE.read_text(encoding="utf-8")
    compose = yaml.safe_load(compose_text)
    services = compose["services"]
    assert set(services) == {"api", "proxy", "ollama"}

    api = services["api"]
    assert api["build"] == {
        "context": "./backend",
        "dockerfile": "Dockerfile",
        "target": "runtime",
    }
    assert api["image"] == "datapilot-api:local"
    # La API arranca sin perfil; Ollama es el servicio opcional.
    assert "profiles" not in api
    assert api["ports"] == ["127.0.0.1:8001:8000"]
    assert api["volumes"] == ["./backend/src:/app/src:ro"]
    environment = api["environment"]
    assert (
        environment["DATAPILOT_OLLAMA_MAX_CONCURRENT"]
        == "${DATAPILOT_OLLAMA_MAX_CONCURRENT:-1}"
    )
    assert environment["DATAPILOT_OLLAMA_BASE_URL"] == (
        "${DATAPILOT_OLLAMA_BASE_URL:-http://ollama:11434}"
    )
    # El bind de src es deliberado para desarrollo local.
    assert "Volumen bind deliberado" in compose_text

    proxy = services["proxy"]
    assert "profiles" not in proxy
    assert proxy["image"].startswith("nginx:1.31.11-alpine@sha256:")
    assert proxy["ports"] == ["127.0.0.1:8000:8443"]
    assert proxy["depends_on"] == {"api": {"condition": "service_healthy"}}
    assert proxy["volumes"] == [
        "${DATAPILOT_DEV_CERTS:-${USERPROFILE}/.office-addin-dev-certs}:/certs:ro",
        "./docker/nginx.https.conf:/etc/nginx/conf.d/default.conf:ro",
    ]

    ollama = services["ollama"]
    assert ollama["profiles"] == ["ollama"]
    assert ollama["image"].startswith("ollama/ollama:")
    assert ollama["ports"] == ["127.0.0.1:11434:11434"]


def test_the_image_builds_only_the_backend() -> None:
    dockerfile = DOCKERFILE.read_text(encoding="utf-8")
    assert (
        "FROM python:3.12.16-slim-trixie@sha256:"
        "5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016 AS runtime"
    ) in dockerfile
    assert "USER datapilot" in dockerfile
    assert "EXPOSE 8000" in dockerfile
    assert "HEALTHCHECK" in dockerfile
    assert 'CMD ["uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "8000"]' in (
        dockerfile
    )
    # Solo entran en el contexto el código del backend y sus dependencias
    # bloqueadas: el add-in, los certificados y los secretos se quedan fuera.
    copy_lines = [
        line.strip() for line in dockerfile.splitlines() if line.strip().startswith("COPY")
    ]
    assert copy_lines == [
        "COPY requirements-docker.txt ./requirements-docker.txt",
        "COPY --chown=datapilot:datapilot src ./src",
    ]


def test_the_build_context_excludes_everything_but_the_source() -> None:
    ignore_text = DOCKERIGNORE.read_text(encoding="utf-8")
    entries = [
        line.strip()
        for line in ignore_text.splitlines()
        if line.strip() and not line.strip().startswith("#")
    ]
    assert entries == ["*", "!src/", "!src/**", "!requirements-docker.txt"]


def test_the_tls_proxy_config_preserves_the_panel_origin() -> None:
    config = (REPO_ROOT / "docker" / "nginx.https.conf").read_text(encoding="utf-8")
    assert "listen 8443 ssl;" in config
    assert "ssl_certificate /certs/localhost.crt;" in config
    assert "ssl_certificate_key /certs/localhost.key;" in config
    assert "proxy_pass http://api:8000;" in config
    # El panel sube la hoja entera y espera hasta 90 s.
    assert "client_max_body_size 50m;" in config
    assert "proxy_read_timeout 95s;" in config


@pytest.mark.skipif(shutil.which("docker") is None, reason="Docker no está instalado")
def test_docker_compose_config_is_valid() -> None:
    result = subprocess.run(
        ["docker", "compose", "config", "--quiet"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, result.stderr
