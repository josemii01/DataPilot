"""Ruta GET /health: disponibilidad del motor sin payload de hoja.

La ruta confirma que el servicio responde; no acepta cuerpo con datos de la
hoja y su respuesta solo lleva el estado.
"""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

from src.main import create_app


@pytest.fixture
def health_client() -> TestClient:
    return TestClient(create_app())


def test_health_confirms_availability(health_client: TestClient) -> None:
    response = health_client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "available"}


def test_the_health_answer_carries_no_sheet_data(health_client: TestClient) -> None:
    body = health_client.get("/health").json()

    # La respuesta completa es solo el estado: no hay hoja, cifras ni columnas.
    assert set(body) == {"status"}


def test_health_does_not_accept_a_sheet_payload(
    health_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    response = health_client.post("/health", json=sales_sheet_payload)

    assert response.status_code == 405
