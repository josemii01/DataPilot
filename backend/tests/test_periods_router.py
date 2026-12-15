"""Ruta POST /periods: contrato, validación de forma y granularidad."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

PERIODS_PATH = "/periods"
PANEL_ORIGIN = "https://localhost:3000"
FOREIGN_ORIGIN = "https://example.com"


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


def test_periods_returns_the_comparison_contract(
    periods_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    payload = dict(sales_sheet_payload, granularity="month")

    response = periods_client.post(PERIODS_PATH, json=payload)

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {
        "sheetName",
        "address",
        "dateColumn",
        "measureColumn",
        "comparisons",
        "summaryReference",
    }
    assert body["summaryReference"]
    assert body["sheetName"] == "Ventas"
    assert body["address"] == "A1:E7"
    assert body["dateColumn"] == "fecha"
    assert body["measureColumn"] == "unidades"
    latest = body["comparisons"][0]
    assert set(latest) == {
        "kind",
        "current",
        "previous",
        "absoluteChange",
        "percentageChange",
    }
    assert latest["kind"] == "latest"
    assert latest["current"] == {"period": "2026-03", "value": 9.0, "rows": 1}
    assert latest["previous"] == {"period": "2026-02", "value": 6.0, "rows": 2}
    assert latest["absoluteChange"] == 3.0
    assert latest["percentageChange"] == 50.0


def test_the_quarter_granularity_labels_the_calendar_periods(
    periods_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    payload = dict(sales_sheet_payload, granularity="quarter")

    latest = periods_client.post(PERIODS_PATH, json=payload).json()["comparisons"][0]

    assert latest["current"]["period"] == "2026-Q1"
    assert latest["previous"]["period"] == "2025-Q4"
    assert latest["previous"]["value"] is None
    assert latest["previous"]["rows"] == 0


def test_intervals_add_their_comparison(
    periods_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    payload = dict(
        sales_sheet_payload,
        granularity="month",
        intervals={
            "currentStart": "2026-01-01",
            "currentEnd": "2026-01-31",
            "previousStart": "2026-02-01",
            "previousEnd": "2026-02-28",
        },
    )

    comparisons = periods_client.post(PERIODS_PATH, json=payload).json()["comparisons"]

    assert [comparison["kind"] for comparison in comparisons] == ["latest", "intervals"]
    assert comparisons[1]["current"]["period"] == "2026-01-01..2026-01-31"
    assert comparisons[1]["current"]["value"] == 17.0
    assert comparisons[1]["absoluteChange"] == 11.0
    assert comparisons[1]["percentageChange"] == 183.33


def test_a_sheet_without_a_temporal_column_returns_no_comparisons(
    periods_client: TestClient,
) -> None:
    payload = dict(
        grid_payload(
            [["producto", "unidades"], ["Teclado", 3], ["Ratón", 10]],
            [["producto", "unidades"], ["Teclado", "3"], ["Ratón", "10"]],
        ),
        granularity="month",
    )

    response = periods_client.post(PERIODS_PATH, json=payload)

    assert response.status_code == 200
    body = response.json()
    assert body["dateColumn"] is None
    assert body["measureColumn"] == "unidades"
    assert body["comparisons"] == []


def test_a_sheet_without_a_numeric_column_returns_no_comparisons(
    periods_client: TestClient,
) -> None:
    payload = dict(
        grid_payload(
            [["fecha", "producto"], [46025, "Teclado"], [46032, "Ratón"]],
            [
                ["fecha", "producto"],
                ["03/01/2026", "Teclado"],
                ["10/01/2026", "Ratón"],
            ],
        ),
        granularity="month",
    )

    body = periods_client.post(PERIODS_PATH, json=payload).json()

    assert body["dateColumn"] == "fecha"
    assert body["measureColumn"] is None
    assert body["comparisons"] == []


@pytest.mark.parametrize("granularity", ["week", "MONTH", ""])
def test_a_granularity_outside_the_catalog_is_rejected(
    periods_client: TestClient,
    sales_sheet_payload: dict[str, Any],
    granularity: str,
) -> None:
    payload = dict(sales_sheet_payload, granularity=granularity)

    response = periods_client.post(PERIODS_PATH, json=payload)

    assert response.status_code == 422


def test_an_interval_whose_start_is_after_its_end_is_rejected(
    periods_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    payload = dict(
        sales_sheet_payload,
        granularity="month",
        intervals={
            "currentStart": "2026-02-01",
            "currentEnd": "2026-01-01",
            "previousStart": "2026-01-01",
            "previousEnd": "2026-01-31",
        },
    )

    response = periods_client.post(PERIODS_PATH, json=payload)

    assert response.status_code == 422


def test_grids_that_do_not_match_the_counts_are_rejected(
    periods_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    payload = dict(sales_sheet_payload, granularity="month")
    payload["values"] = payload["values"][:-1]

    response = periods_client.post(PERIODS_PATH, json=payload)

    assert response.status_code == 422


def test_periods_is_post_only(periods_client: TestClient) -> None:
    assert periods_client.get(PERIODS_PATH).status_code == 405


def test_the_year_granularity_labels_the_calendar_periods(
    periods_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    payload = dict(sales_sheet_payload, granularity="year")

    latest = periods_client.post(PERIODS_PATH, json=payload).json()["comparisons"][0]

    assert latest["current"]["period"] == "2026"
    assert (latest["current"]["value"], latest["current"]["rows"]) == (32.0, 6)
    assert latest["previous"]["period"] == "2025"
    assert latest["previous"]["value"] is None
    assert latest["previous"]["rows"] == 0
    assert latest["absoluteChange"] is None
    assert latest["percentageChange"] is None


def test_an_explicit_null_intervals_returns_only_the_latest_comparison(
    periods_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    payload = dict(sales_sheet_payload, granularity="month", intervals=None)

    comparisons = periods_client.post(PERIODS_PATH, json=payload).json()["comparisons"]

    assert [comparison["kind"] for comparison in comparisons] == ["latest"]


def test_periods_allows_the_panel_origin(
    periods_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    payload = dict(sales_sheet_payload, granularity="month")

    response = periods_client.post(
        PERIODS_PATH, json=payload, headers={"Origin": PANEL_ORIGIN}
    )

    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == PANEL_ORIGIN


def test_periods_does_not_allow_a_foreign_origin(
    periods_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    payload = dict(sales_sheet_payload, granularity="month")

    response = periods_client.post(
        PERIODS_PATH, json=payload, headers={"Origin": FOREIGN_ORIGIN}
    )

    assert "access-control-allow-origin" not in response.headers


def test_periods_preflight_allows_the_panel_origin(periods_client: TestClient) -> None:
    response = periods_client.options(
        PERIODS_PATH,
        headers={
            "Origin": PANEL_ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )

    assert response.headers.get("access-control-allow-origin") == PANEL_ORIGIN


def test_periods_response_exposes_reference_for_requested_configuration(
    periods_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    # RF-03 / ronda 4: `/periods` devuelve la referencia del resumen cacheado
    # para la granularidad e intervalos pedidos; coincide con la de `/analyze`
    # para la configuración equivalente y cambia con la configuración.
    month = dict(sales_sheet_payload, granularity="month")
    quarter = dict(sales_sheet_payload, granularity="quarter")
    intervalled = dict(
        month,
        intervals={
            "currentStart": "2026-02-01",
            "currentEnd": "2026-03-31",
            "previousStart": "2026-01-01",
            "previousEnd": "2026-01-31",
        },
    )

    periods_month = periods_client.post(PERIODS_PATH, json=month).json()
    periods_quarter = periods_client.post(PERIODS_PATH, json=quarter).json()
    periods_intervalled = periods_client.post(PERIODS_PATH, json=intervalled).json()

    analyze_month = periods_client.post("/analyze", json=sales_sheet_payload)
    assert analyze_month.status_code == 200, analyze_month.text

    assert periods_month["summaryReference"] == analyze_month.json()["summaryReference"]
    assert periods_quarter["summaryReference"] != periods_month["summaryReference"]
    assert periods_intervalled["summaryReference"] != periods_month["summaryReference"]
    assert periods_quarter["summaryReference"] != periods_intervalled["summaryReference"]
