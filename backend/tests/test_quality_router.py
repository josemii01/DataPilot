"""Ruta POST /quality: contrato, validación de forma, CORS y fixture de la fase 4."""

from __future__ import annotations

from typing import Any, get_args

import pytest
from fastapi.testclient import TestClient

from src.domain.quality_rules import QUALITY_ISSUE_TYPES
from src.presentation.quality_router import QualityIssueType

QUALITY_PATH = "/quality"
PANEL_ORIGIN = "https://localhost:3000"
FOREIGN_ORIGIN = "https://example.com"
ISSUE_TYPES = QUALITY_ISSUE_TYPES


def test_router_issue_types_come_from_the_domain_catalog() -> None:
    assert get_args(QualityIssueType) == QUALITY_ISSUE_TYPES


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


def test_quality_returns_the_summary_and_the_issue_contract(
    quality_client: TestClient, sales_quality_payload: dict[str, Any]
) -> None:
    response = quality_client.post(QUALITY_PATH, json=sales_quality_payload)

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"sheetName", "address", "summary", "issueCount", "issues"}
    assert body["sheetName"] == "Ventas"
    assert body["address"] == "A1:E16"
    assert list(body["summary"]) == list(ISSUE_TYPES)
    for issue in body["issues"]:
        assert set(issue) == {"type", "column", "row", "reason"}


def test_the_fixture_counts_the_phase_four_criterion(
    quality_client: TestClient, sales_quality_payload: dict[str, Any]
) -> None:
    body = quality_client.post(QUALITY_PATH, json=sales_quality_payload).json()

    assert body["summary"] == {
        "empty-cell": 10,
        "duplicate-row": 5,
        "excel-error": 2,
        "wrong-type": 1,
        "inconsistent-category": 2,
    }
    assert len(body["issues"]) == 20


def test_every_fixture_issue_has_column_row_and_type(
    quality_client: TestClient, sales_quality_payload: dict[str, Any]
) -> None:
    issues = quality_client.post(QUALITY_PATH, json=sales_quality_payload).json()["issues"]

    assert all(issue["type"] in ISSUE_TYPES for issue in issues)
    assert all(isinstance(issue["row"], int) and issue["row"] >= 2 for issue in issues)
    assert all(isinstance(issue["column"], str) for issue in issues)
    assert all(issue["reason"] for issue in issues)


def test_issues_are_ordered_by_row_then_column(quality_client: TestClient) -> None:
    payload = grid_payload([["producto", "provincia"], [None, None], ["Teclado", "Madrid"]])

    issues = quality_client.post(QUALITY_PATH, json=payload).json()["issues"]

    assert [(issue["row"], issue["column"]) for issue in issues] == [
        (2, "producto"),
        (2, "provincia"),
    ]


def test_a_sheet_without_cells_returns_a_zero_summary(
    quality_client: TestClient,
) -> None:
    payload = {
        "sheetName": "Vacía",
        "address": "A1",
        "values": [],
        "formulas": [],
        "text": [],
        "rowCount": 0,
        "columnCount": 0,
        "hasHeader": True,
    }

    response = quality_client.post(QUALITY_PATH, json=payload)

    assert response.status_code == 200
    assert response.json()["summary"] == {issue_type: 0 for issue_type in ISSUE_TYPES}
    assert response.json()["issues"] == []


def test_a_sheet_with_only_the_header_returns_no_issues(quality_client: TestClient) -> None:
    response = quality_client.post(QUALITY_PATH, json=grid_payload([["a", "b"]]))

    assert response.status_code == 200
    assert response.json()["issues"] == []


def test_a_payload_without_a_field_is_rejected(
    quality_client: TestClient, sales_quality_payload: dict[str, Any]
) -> None:
    payload = dict(sales_quality_payload)
    del payload["text"]

    response = quality_client.post(QUALITY_PATH, json=payload)

    assert response.status_code == 422
    assert "detail" in response.json()


def test_grids_that_do_not_match_the_counts_are_rejected(
    quality_client: TestClient, sales_quality_payload: dict[str, Any]
) -> None:
    payload = dict(sales_quality_payload)
    payload["values"] = payload["values"][:-1]

    response = quality_client.post(QUALITY_PATH, json=payload)

    assert response.status_code == 422
    assert "detail" in response.json()


def test_validation_error_body_has_no_internal_trace(
    quality_client: TestClient, sales_quality_payload: dict[str, Any]
) -> None:
    payload = dict(sales_quality_payload)
    payload["rowCount"] = -1

    response = quality_client.post(QUALITY_PATH, json=payload)

    assert response.status_code == 422
    assert "Traceback" not in response.text


def test_quality_is_post_only(quality_client: TestClient) -> None:
    assert quality_client.get(QUALITY_PATH).status_code == 405


def test_cors_allows_the_panel_origin(
    quality_client: TestClient, sales_quality_payload: dict[str, Any]
) -> None:
    response = quality_client.post(
        QUALITY_PATH, json=sales_quality_payload, headers={"Origin": PANEL_ORIGIN}
    )

    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == PANEL_ORIGIN


def test_cors_does_not_allow_a_foreign_origin(
    quality_client: TestClient, sales_quality_payload: dict[str, Any]
) -> None:
    response = quality_client.post(
        QUALITY_PATH, json=sales_quality_payload, headers={"Origin": FOREIGN_ORIGIN}
    )

    assert "access-control-allow-origin" not in response.headers


def test_preflight_allows_the_panel_origin(quality_client: TestClient) -> None:
    response = quality_client.options(
        QUALITY_PATH,
        headers={
            "Origin": PANEL_ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )

    assert response.headers.get("access-control-allow-origin") == PANEL_ORIGIN


def test_preflight_does_not_allow_a_foreign_origin(quality_client: TestClient) -> None:
    response = quality_client.options(
        QUALITY_PATH,
        headers={
            "Origin": FOREIGN_ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )

    assert "access-control-allow-origin" not in response.headers


@pytest.mark.parametrize("method", ["put", "delete", "patch"])
def test_quality_rejects_the_other_methods(quality_client: TestClient, method: str) -> None:
    response = quality_client.request(method, QUALITY_PATH)

    assert response.status_code == 405


def test_a_row_count_that_is_not_a_number_is_rejected(
    quality_client: TestClient, sales_quality_payload: dict[str, Any]
) -> None:
    payload = dict(sales_quality_payload)
    payload["rowCount"] = "muchas"

    response = quality_client.post(QUALITY_PATH, json=payload)

    assert response.status_code == 422
    assert "Traceback" not in response.text


def test_a_negative_row_count_is_rejected(
    quality_client: TestClient, sales_quality_payload: dict[str, Any]
) -> None:
    payload = dict(sales_quality_payload)
    payload["rowCount"] = -7

    response = quality_client.post(QUALITY_PATH, json=payload)

    assert response.status_code == 422


def test_a_row_with_a_different_number_of_cells_is_rejected(quality_client: TestClient) -> None:
    payload = grid_payload([["a", "b"], ["solo-uno"]])

    response = quality_client.post(QUALITY_PATH, json=payload)

    assert response.status_code == 422


def test_a_cell_that_is_not_a_scalar_is_rejected(quality_client: TestClient) -> None:
    payload = grid_payload([["a"], ["b"]])
    payload["values"] = [["anidada"], [["x"]]]

    response = quality_client.post(QUALITY_PATH, json=payload)

    assert response.status_code == 422


def test_a_sheet_with_only_the_header_returns_a_zero_summary(quality_client: TestClient) -> None:
    body = quality_client.post(QUALITY_PATH, json=grid_payload([["a", "b"]])).json()

    assert body["summary"] == {issue_type: 0 for issue_type in ISSUE_TYPES}


def test_the_summary_keeps_the_catalog_order(quality_client: TestClient) -> None:
    payload = grid_payload(
        [["producto"], ["Teclado"], ["Teclado"], [None]],
    )

    body = quality_client.post(QUALITY_PATH, json=payload).json()

    assert list(body["summary"]) == list(ISSUE_TYPES)
    assert body["summary"]["duplicate-row"] == 1
    assert body["summary"]["empty-cell"] == 1


def test_the_same_payload_returns_the_same_diagnosis(
    quality_client: TestClient, sales_quality_payload: dict[str, Any]
) -> None:
    first = quality_client.post(QUALITY_PATH, json=sales_quality_payload).json()
    second = quality_client.post(QUALITY_PATH, json=sales_quality_payload).json()

    assert first == second
