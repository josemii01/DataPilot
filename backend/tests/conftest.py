"""Fixtures compartidas: hoja de ventas y cliente del router."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from src.main import create_app

FIXTURES_PATH = Path(__file__).parent / "fixtures"

SALES_HEADER = ["fecha", "producto", "provincia", "unidades", "facturación"]

SALES_VALUES = [
    [46025, "Teclado", "Madrid", 3, 45.5],
    [46032, "Ratón", "Barcelona", 10, 200.0],
    [46039, "Teclado", "Madrid", 4, 60.0],
    [46060, "Monitor", "Valencia", 5, 150.25],
    [46067, "Teclado", "Madrid", 1, 15.0],
    [46108, "Portátil", "Barcelona", 9, 180.5],
]

SALES_TEXT = [
    ["03/01/2026", "Teclado", "Madrid", "3", "45.5"],
    ["10/01/2026", "Ratón", "Barcelona", "10", "200"],
    ["17/01/2026", "Teclado", "Madrid", "4", "60"],
    ["07/02/2026", "Monitor", "Valencia", "5", "150.25"],
    ["14/02/2026", "Teclado", "Madrid", "1", "15"],
    ["27/03/2026", "Portátil", "Barcelona", "9", "180.5"],
]


def sales_payload() -> dict[str, Any]:
    """Payload de siete campos de una hoja de ventas con fila de encabezado."""
    values = [SALES_HEADER] + SALES_VALUES
    text = [SALES_HEADER] + SALES_TEXT
    return {
        "sheetName": "Ventas",
        "address": "A1:E7",
        "values": values,
        "formulas": [["" for _ in row] for row in values],
        "text": text,
        "rowCount": len(values),
        "columnCount": len(SALES_HEADER),
    }


@pytest.fixture
def sales_sheet_payload() -> dict[str, Any]:
    return sales_payload()


@pytest.fixture
def profile_client() -> TestClient:
    return TestClient(create_app())


@pytest.fixture
def sales_quality_payload() -> dict[str, Any]:
    """Hoja de ventas de la fixture con una incidencia de cada regla de calidad."""
    fixture = FIXTURES_PATH / "sales_quality.json"
    return json.loads(fixture.read_text(encoding="utf-8"))


@pytest.fixture
def quality_client() -> TestClient:
    return TestClient(create_app())


@pytest.fixture
def periods_client() -> TestClient:
    return TestClient(create_app())

