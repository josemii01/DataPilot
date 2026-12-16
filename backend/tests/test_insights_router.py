"""Ruta POST /insights: contrato, evidencias del motor y sin filas del libro."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

from src.domain.insight_summary import no_invented_figures
from tests.conftest import make_summary

INSIGHTS_PATH = "/insights"
ANALYZE_PATH = "/analyze"
PANEL_ORIGIN = "https://localhost:3000"
FOREIGN_ORIGIN = "https://example.com"


def _summary_reference(client: TestClient, payload: dict[str, Any]) -> str:
    response = client.post(ANALYZE_PATH, json=payload)
    assert response.status_code == 200
    return response.json()["summaryReference"]


def test_insights_returns_the_report_contract(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    reference = _summary_reference(insights_client, sales_sheet_payload)
    response = insights_client.post(
        INSIGHTS_PATH, json={"summaryReference": reference}
    )

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"sheetName", "address", "insights", "evidence", "source"}
    assert body["sheetName"] == "Ventas"
    assert body["address"] == "A1:E7"
    assert len(body["insights"]) > 0
    assert len(body["evidence"]) > 0
    for insight in body["insights"]:
        assert set(insight) == {"text", "evidenceIds"}
        assert insight["text"]
        assert insight["evidenceIds"]
    for evidence in body["evidence"]:
        assert set(evidence) == {"id", "source", "label", "value", "number"}
        assert evidence["source"] in {"profile", "quality", "periods", "anomalies"}


def test_every_evidence_id_in_an_insight_exists_in_the_report(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    reference = _summary_reference(insights_client, sales_sheet_payload)
    body = insights_client.post(
        INSIGHTS_PATH, json={"summaryReference": reference}
    ).json()
    ids = {evidence["id"] for evidence in body["evidence"]}

    for insight in body["insights"]:
        assert all(evidence_id in ids for evidence_id in insight["evidenceIds"])


def test_the_report_has_no_figures_outside_the_summary(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    reference = _summary_reference(insights_client, sales_sheet_payload)
    body = insights_client.post(
        INSIGHTS_PATH, json={"summaryReference": reference}
    ).json()
    text = " ".join(insight["text"] for insight in body["insights"])

    assert no_invented_figures(text, make_summary(sales_sheet_payload))
    assert "Teclado" not in text
    assert "values" not in body
    assert "text" not in body


def test_the_evidence_values_match_the_other_endpoints(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    reference = _summary_reference(insights_client, sales_sheet_payload)
    body = insights_client.post(
        INSIGHTS_PATH, json={"summaryReference": reference}
    ).json()
    evidence = {item["id"]: item["number"] for item in body["evidence"]}

    profile = insights_client.post("/profile", json=sales_sheet_payload).json()
    quality = insights_client.post("/quality", json=sales_sheet_payload).json()
    anomalies = insights_client.post("/anomalies", json=sales_sheet_payload).json()

    units = next(column for column in profile["columns"] if column["name"] == "unidades")
    assert evidence["profile.column-3.max"] == units["statistics"]["max"]
    assert evidence["quality.empty-cell"] == quality["summary"]["empty-cell"]
    assert evidence["anomalies.count"] == anomalies["anomalyCount"]


def test_the_sheet_grid_is_rejected(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    response = insights_client.post(INSIGHTS_PATH, json=sales_sheet_payload)

    assert response.status_code == 422
    assert "Traceback" not in response.text


def test_a_missing_reference_is_rejected(insights_client: TestClient) -> None:
    response = insights_client.post(INSIGHTS_PATH, json={})

    assert response.status_code == 422


def test_the_requested_granularity_reaches_the_summary(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    monthly_ref = _summary_reference(insights_client, sales_sheet_payload)
    quarterly_ref = _summary_reference(
        insights_client, sales_sheet_payload | {"granularity": "quarter"}
    )
    monthly = insights_client.post(
        INSIGHTS_PATH, json={"summaryReference": monthly_ref}
    ).json()
    quarterly = insights_client.post(
        INSIGHTS_PATH, json={"summaryReference": quarterly_ref}
    ).json()

    assert any("2026-03" in item["label"] for item in monthly["evidence"])
    assert any("2026-Q1" in item["label"] for item in quarterly["evidence"])


def test_an_expired_reference_returns_not_found(
    insights_client: TestClient,
) -> None:
    response = insights_client.post(
        INSIGHTS_PATH, json={"summaryReference": "referencia-inexistente"}
    )

    assert response.status_code == 404


def test_insights_is_post_only(insights_client: TestClient) -> None:
    assert insights_client.get(INSIGHTS_PATH).status_code == 405


def test_insights_allows_the_panel_origin(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    reference = _summary_reference(insights_client, sales_sheet_payload)
    response = insights_client.post(
        INSIGHTS_PATH,
        json={"summaryReference": reference},
        headers={"Origin": PANEL_ORIGIN},
    )

    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == PANEL_ORIGIN


def test_insights_does_not_allow_a_foreign_origin(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    reference = _summary_reference(insights_client, sales_sheet_payload)
    response = insights_client.post(
        INSIGHTS_PATH,
        json={"summaryReference": reference},
        headers={"Origin": FOREIGN_ORIGIN},
    )

    assert "access-control-allow-origin" not in response.headers


def test_preflight_allows_the_panel_origin(insights_client: TestClient) -> None:
    response = insights_client.options(
        INSIGHTS_PATH,
        headers={
            "Origin": PANEL_ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )

    assert response.headers.get("access-control-allow-origin") == PANEL_ORIGIN


def test_the_same_payload_produces_the_same_report(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    reference = _summary_reference(insights_client, sales_sheet_payload)
    request = {"summaryReference": reference}
    first = insights_client.post(INSIGHTS_PATH, json=request).json()
    second = insights_client.post(INSIGHTS_PATH, json=request).json()

    assert first == second
