"""Ruta POST /anomalies: contrato, validación de umbrales y origen del panel."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, get_args

import pytest
from fastapi.testclient import TestClient

from src.domain.anomaly_rules import ANOMALY_METHODS
from src.main import create_app
from src.presentation.anomalies_router import AnomalyMethod

ANOMALIES_PATH = "/anomalies"
PANEL_ORIGIN = "https://localhost:3000"
FOREIGN_ORIGIN = "https://example.com"
FIXTURES_PATH = Path(__file__).parent / "fixtures"

METHODS = list(ANOMALY_METHODS)


def anomalies_payload() -> dict[str, Any]:
    fixture = FIXTURES_PATH / "sales_anomalies.json"
    return json.loads(fixture.read_text(encoding="utf-8"))


def grid_payload(
    values: list[list[object]], text: list[list[object]] | None = None
) -> dict[str, Any]:
    """Payload de siete campos con las rejillas derivadas de values."""
    if text is None:
        text = [["" if cell is None else str(cell) for cell in row] for row in values]
    return {
        "sheetName": "Hoja",
        "address": "A1",
        "values": values,
        "formulas": [["" for _ in row] for row in values],
        "text": text,
        "rowCount": len(values),
        "columnCount": len(values[0]) if values else 0,
        "hasHeader": True,
    }


@pytest.fixture
def anomalies_client() -> TestClient:
    return TestClient(create_app())


def test_router_methods_come_from_the_domain_catalog() -> None:
    assert get_args(AnomalyMethod) == ANOMALY_METHODS


def test_anomalies_returns_the_findings_contract(anomalies_client: TestClient) -> None:
    response = anomalies_client.post(ANOMALIES_PATH, json=anomalies_payload())

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"sheetName", "address", "anomalyCount", "anomalies"}
    assert body["sheetName"] == "Ventas"
    assert body["address"] == "A1:C13"
    assert len(body["anomalies"]) == 4
    assert [anomaly["method"] for anomaly in body["anomalies"]] == METHODS
    for anomaly in body["anomalies"]:
        assert set(anomaly) == {
            "column",
            "columnIndex",
            "row",
            "value",
            "method",
            "deviation",
            "reason",
        }
        assert anomaly["column"] == "unidades"
        assert anomaly["columnIndex"] == 2
        assert anomaly["row"] == 13
        assert anomaly["value"] == 500
        assert anomaly["reason"]


def test_a_sheet_without_numeric_columns_returns_no_anomalies(
    anomalies_client: TestClient,
) -> None:
    payload = grid_payload(
        [["fecha", "producto"], [46025, "Teclado"], [46032, "Ratón"]],
        [
            ["fecha", "producto"],
            ["03/01/2026", "Teclado"],
            ["10/01/2026", "Ratón"],
        ],
    )

    response = anomalies_client.post(ANOMALIES_PATH, json=payload)

    assert response.status_code == 200
    assert response.json()["anomalies"] == []


def test_without_thresholds_the_defaults_are_applied(
    anomalies_client: TestClient,
) -> None:
    implicit = anomalies_client.post(ANOMALIES_PATH, json=anomalies_payload())
    explicit = anomalies_client.post(
        ANOMALIES_PATH,
        json=anomalies_payload()
        | {
            "iqrFactor": 1.5,
            "zScoreThreshold": 3,
            "modifiedZScoreThreshold": 3,
            "movingAverageWindow": 3,
            "movingAverageThreshold": 3,
        },
    )

    assert implicit.status_code == 200
    assert explicit.status_code == 200
    assert implicit.json() == explicit.json()
    assert len(implicit.json()["anomalies"]) == 4


def test_custom_thresholds_are_accepted(anomalies_client: TestClient) -> None:
    payload = anomalies_payload() | {"zScoreThreshold": 5}

    response = anomalies_client.post(ANOMALIES_PATH, json=payload)

    assert response.status_code == 200
    body = response.json()
    assert [anomaly["method"] for anomaly in body["anomalies"]] == [
        "iqr",
        "modified-z-score",
        "moving-average",
    ]


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("iqrFactor", 0),
        ("iqrFactor", -1.5),
        ("zScoreThreshold", 0),
        ("zScoreThreshold", -3),
        ("modifiedZScoreThreshold", 0),
        ("movingAverageThreshold", 0),
        ("movingAverageThreshold", -0.5),
    ],
)
def test_a_threshold_at_or_below_zero_is_rejected(
    anomalies_client: TestClient, field: str, value: float
) -> None:
    payload = anomalies_payload() | {field: value}

    response = anomalies_client.post(ANOMALIES_PATH, json=payload)

    assert response.status_code == 422
    assert "detail" in response.json()


@pytest.mark.parametrize("window", [0, -1])
def test_a_window_below_one_is_rejected(
    anomalies_client: TestClient, window: int
) -> None:
    payload = anomalies_payload() | {"movingAverageWindow": window}

    response = anomalies_client.post(ANOMALIES_PATH, json=payload)

    assert response.status_code == 422
    assert "detail" in response.json()


def test_grids_that_do_not_match_the_counts_are_rejected(
    anomalies_client: TestClient,
) -> None:
    payload = anomalies_payload()
    payload["values"] = payload["values"][:-1]

    response = anomalies_client.post(ANOMALIES_PATH, json=payload)

    assert response.status_code == 422
    assert "detail" in response.json()


def test_a_payload_without_a_field_is_rejected(anomalies_client: TestClient) -> None:
    payload = anomalies_payload()
    del payload["text"]

    response = anomalies_client.post(ANOMALIES_PATH, json=payload)

    assert response.status_code == 422
    assert "Traceback" not in response.text


def test_anomalies_is_post_only(anomalies_client: TestClient) -> None:
    assert anomalies_client.get(ANOMALIES_PATH).status_code == 405


def test_anomalies_allows_the_panel_origin(anomalies_client: TestClient) -> None:
    response = anomalies_client.post(
        ANOMALIES_PATH, json=anomalies_payload(), headers={"Origin": PANEL_ORIGIN}
    )

    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == PANEL_ORIGIN


def test_anomalies_does_not_allow_a_foreign_origin(
    anomalies_client: TestClient,
) -> None:
    response = anomalies_client.post(
        ANOMALIES_PATH, json=anomalies_payload(), headers={"Origin": FOREIGN_ORIGIN}
    )

    assert "access-control-allow-origin" not in response.headers


def test_preflight_allows_the_panel_origin(anomalies_client: TestClient) -> None:
    response = anomalies_client.options(
        ANOMALIES_PATH,
        headers={
            "Origin": PANEL_ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )

    assert response.headers.get("access-control-allow-origin") == PANEL_ORIGIN


def test_the_same_payload_returns_the_same_findings(
    anomalies_client: TestClient,
) -> None:
    first = anomalies_client.post(ANOMALIES_PATH, json=anomalies_payload()).json()
    second = anomalies_client.post(ANOMALIES_PATH, json=anomalies_payload()).json()

    assert first == second
