"""Ruta POST /profile: contrato, validación de forma y CORS."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

from src.application import profile_sheet as profile_sheet_module
from src.application.sheet_payload import SheetPayload
from src.presentation import profile_router as profile_router_module
from src.presentation.sheet_payload_request import SheetPayloadRequest

PROFILE_PATH = "/profile"
PANEL_ORIGIN = "https://localhost:3000"
FOREIGN_ORIGIN = "https://example.com"


def test_profile_returns_the_column_contract(
    profile_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    response = profile_client.post(PROFILE_PATH, json=sales_sheet_payload)

    assert response.status_code == 200
    body = response.json()
    assert body["sheetName"] == "Ventas"
    assert body["address"] == "A1:E7"
    assert [column["name"] for column in body["columns"]] == [
        "fecha",
        "producto",
        "provincia",
        "unidades",
        "facturación",
    ]


def test_profile_types_the_sales_sheet_columns(
    profile_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    body = profile_client.post(PROFILE_PATH, json=sales_sheet_payload).json()
    columns = {column["name"]: column for column in body["columns"]}

    assert columns["fecha"]["type"] == "temporal"
    assert columns["producto"]["type"] == "categorical"
    assert columns["provincia"]["type"] == "categorical"
    assert columns["unidades"]["type"] == "numeric"
    assert columns["facturación"]["type"] == "numeric"


def test_profile_counts_and_samples_unique_values(
    profile_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    body = profile_client.post(PROFILE_PATH, json=sales_sheet_payload).json()
    columns = {column["name"]: column for column in body["columns"]}

    assert columns["fecha"]["uniqueCount"] == 6
    assert columns["fecha"]["uniqueSample"] == [
        "2026-01-03",
        "2026-01-10",
        "2026-01-17",
        "2026-02-07",
        "2026-02-14",
        "2026-03-27",
    ]
    assert columns["producto"]["uniqueCount"] == 4
    assert columns["producto"]["uniqueSample"] == ["Teclado", "Ratón", "Monitor", "Portátil"]
    assert columns["unidades"]["uniqueCount"] == 6


def test_profile_returns_statistics_per_column_type(
    profile_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    body = profile_client.post(PROFILE_PATH, json=sales_sheet_payload).json()
    columns = {column["name"]: column for column in body["columns"]}

    fecha = columns["fecha"]["statistics"]
    assert fecha == {"minDate": "2026-01-03", "maxDate": "2026-03-27"}

    producto = columns["producto"]["statistics"]
    assert producto == {
        "counts": [
            {"value": "Teclado", "count": 3},
            {"value": "Ratón", "count": 1},
            {"value": "Monitor", "count": 1},
            {"value": "Portátil", "count": 1},
        ]
    }

    unidades = columns["unidades"]["statistics"]
    assert unidades["mean"] == pytest.approx(5.333333333333333)
    assert unidades["median"] == pytest.approx(4.5)
    assert unidades["min"] == pytest.approx(1.0)
    assert unidades["max"] == pytest.approx(10.0)
    assert unidades["std"] == pytest.approx(3.5023801430836525)


def test_profile_rejects_a_payload_without_a_field(
    profile_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    incomplete_payload = dict(sales_sheet_payload)
    del incomplete_payload["text"]

    response = profile_client.post(PROFILE_PATH, json=incomplete_payload)

    assert response.status_code == 422
    assert "detail" in response.json()


def test_profile_rejects_a_payload_without_has_header(
    profile_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    incomplete_payload = dict(sales_sheet_payload)
    del incomplete_payload["hasHeader"]

    response = profile_client.post(PROFILE_PATH, json=incomplete_payload)

    assert response.status_code == 422
    assert "detail" in response.json()


def test_profile_rejects_grids_that_do_not_match_the_counts(
    profile_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    mismatched_payload = dict(sales_sheet_payload)
    mismatched_payload["values"] = mismatched_payload["values"][:-1]

    response = profile_client.post(PROFILE_PATH, json=mismatched_payload)

    assert response.status_code == 422
    assert "detail" in response.json()


def test_cors_allows_the_panel_origin(
    profile_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    response = profile_client.post(
        PROFILE_PATH, json=sales_sheet_payload, headers={"Origin": PANEL_ORIGIN}
    )

    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == PANEL_ORIGIN


def test_cors_does_not_allow_a_foreign_origin(
    profile_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    response = profile_client.post(
        PROFILE_PATH, json=sales_sheet_payload, headers={"Origin": FOREIGN_ORIGIN}
    )

    assert "access-control-allow-origin" not in response.headers


def grid_payload(
    values: list[list[object]], text: list[list[str]] | None = None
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
        "columnCount": len(values[0]),
        "hasHeader": True,
    }


def test_response_keeps_the_contract_shape(
    profile_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    body = profile_client.post(PROFILE_PATH, json=sales_sheet_payload).json()

    assert set(body) == {"sheetName", "address", "columns"}
    for column in body["columns"]:
        assert set(column) == {"name", "type", "uniqueCount", "uniqueSample", "statistics"}


def test_numeric_unique_sample_values_are_numbers(
    profile_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    body = profile_client.post(PROFILE_PATH, json=sales_sheet_payload).json()
    columns = {column["name"]: column for column in body["columns"]}

    sample = columns["unidades"]["uniqueSample"]
    assert all(
        isinstance(value, (int, float)) and not isinstance(value, bool) for value in sample
    )


def test_more_than_twenty_unique_values_cap_the_sample_and_the_counts(
    profile_client: TestClient,
) -> None:
    values = [["valor"]] + [[f"v-{index}"] for index in range(25)]

    body = profile_client.post(PROFILE_PATH, json=grid_payload(values)).json()
    column = body["columns"][0]

    assert column["type"] == "categorical"
    assert column["uniqueCount"] == 25
    assert column["uniqueSample"] == [f"v-{index}" for index in range(20)]
    assert len(column["statistics"]["counts"]) == 20
    assert column["statistics"]["counts"][0] == {"value": "v-0", "count": 1}


def test_the_first_data_row_names_the_columns_and_leaves_the_rest_as_data(
    profile_client: TestClient,
) -> None:
    values = [[10, 20], [30, 40]]

    body = profile_client.post(PROFILE_PATH, json=grid_payload(values)).json()
    first, second = body["columns"]

    assert (first["name"], second["name"]) == ("10", "20")
    assert (first["type"], second["type"]) == ("numeric", "numeric")
    assert first["uniqueCount"] == 1
    assert first["uniqueSample"] == [30.0]


def test_boolean_cells_profile_as_categorical(profile_client: TestClient) -> None:
    values = [["validado"], [True], [False], [True]]
    text = [["validado"], [""], [""], [""]]

    body = profile_client.post(PROFILE_PATH, json=grid_payload(values, text)).json()
    column = body["columns"][0]

    assert column["type"] == "categorical"
    assert column["uniqueCount"] == 2
    assert column["uniqueSample"] == ["TRUE", "FALSE"]
    assert column["statistics"]["counts"] == [
        {"value": "TRUE", "count": 2},
        {"value": "FALSE", "count": 1},
    ]


def test_empty_header_names_the_columns_with_empty_text(profile_client: TestClient) -> None:
    values = [["", None], [3, 4], [5, 6]]

    body = profile_client.post(PROFILE_PATH, json=grid_payload(values)).json()

    assert [column["name"] for column in body["columns"]] == ["", ""]
    assert [column["type"] for column in body["columns"]] == ["numeric", "numeric"]


def test_numeric_column_with_one_value_has_no_deviation(profile_client: TestClient) -> None:
    values = [["unidades"], [7]]

    body = profile_client.post(PROFILE_PATH, json=grid_payload(values)).json()
    statistics = body["columns"][0]["statistics"]

    assert statistics["mean"] == pytest.approx(7.0)
    assert statistics["median"] == pytest.approx(7.0)
    assert statistics["std"] is None


def test_column_with_more_numbers_than_text_profiles_as_numeric(
    profile_client: TestClient,
) -> None:
    values = [["unidades"], [10], [5], ["n/d"], [7], [15]]

    body = profile_client.post(PROFILE_PATH, json=grid_payload(values)).json()
    column = body["columns"][0]
    statistics = column["statistics"]

    assert column["type"] == "numeric"
    assert column["uniqueCount"] == 4
    assert column["uniqueSample"] == [10, 5, 7, 15]
    assert statistics["mean"] == pytest.approx(9.25)
    assert statistics["median"] == pytest.approx(8.5)
    assert statistics["min"] == pytest.approx(5.0)
    assert statistics["max"] == pytest.approx(15.0)
    assert statistics["std"] is not None


def test_sheet_without_cells_returns_an_empty_column_list(profile_client: TestClient) -> None:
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

    response = profile_client.post(PROFILE_PATH, json=payload)

    assert response.status_code == 200
    assert response.json()["columns"] == []


def test_profile_rejects_a_row_with_a_different_number_of_cells(
    profile_client: TestClient,
) -> None:
    payload = grid_payload([["a", "b"], ["solo-uno"]])

    response = profile_client.post(PROFILE_PATH, json=payload)

    assert response.status_code == 422
    assert "detail" in response.json()


def test_profile_rejects_a_text_grid_that_does_not_match_the_counts(
    profile_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    payload = dict(sales_sheet_payload)
    payload["text"] = payload["text"][:-1]

    response = profile_client.post(PROFILE_PATH, json=payload)

    assert response.status_code == 422
    assert "detail" in response.json()


def test_profile_rejects_formulas_that_are_not_text(profile_client: TestClient) -> None:
    payload = grid_payload([["a"], ["b"]])
    payload["formulas"] = [["f"], [None]]

    response = profile_client.post(PROFILE_PATH, json=payload)

    assert response.status_code == 422
    assert "detail" in response.json()


def test_profile_rejects_a_cell_that_is_not_a_scalar(profile_client: TestClient) -> None:
    payload = grid_payload([["a"], ["b"]])
    payload["values"] = [["anidada"], [["x"]]]

    response = profile_client.post(PROFILE_PATH, json=payload)

    assert response.status_code == 422
    assert "detail" in response.json()


def test_profile_rejects_a_row_count_that_is_not_a_number(
    profile_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    payload = dict(sales_sheet_payload)
    payload["rowCount"] = "muchas"

    response = profile_client.post(PROFILE_PATH, json=payload)

    assert response.status_code == 422
    assert "detail" in response.json()


def test_profile_rejects_a_negative_row_count(
    profile_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    payload = dict(sales_sheet_payload)
    payload["rowCount"] = -7

    response = profile_client.post(PROFILE_PATH, json=payload)

    assert response.status_code == 422
    assert "detail" in response.json()


def test_validation_error_body_has_no_internal_trace(
    profile_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    payload = dict(sales_sheet_payload)
    del payload["values"]

    response = profile_client.post(PROFILE_PATH, json=payload)

    assert response.status_code == 422
    assert "detail" in response.json()
    assert "Traceback" not in response.text


def test_profile_is_post_only(profile_client: TestClient) -> None:
    assert profile_client.get(PROFILE_PATH).status_code == 405


def test_preflight_allows_the_panel_origin(profile_client: TestClient) -> None:
    response = profile_client.options(
        PROFILE_PATH,
        headers={
            "Origin": PANEL_ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )

    assert response.headers.get("access-control-allow-origin") == PANEL_ORIGIN


def test_preflight_does_not_allow_a_foreign_origin(profile_client: TestClient) -> None:
    response = profile_client.options(
        PROFILE_PATH,
        headers={
            "Origin": FOREIGN_ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )

    assert "access-control-allow-origin" not in response.headers


def test_profile_case_uses_the_moved_payload_contract() -> None:
    assert profile_sheet_module.SheetPayload is SheetPayload


def test_profile_router_uses_the_moved_request_contract() -> None:
    assert profile_router_module.SheetPayloadRequest is SheetPayloadRequest


def test_the_app_serves_profile_and_quality_with_the_shared_contracts(
    profile_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    profile_response = profile_client.post(PROFILE_PATH, json=sales_sheet_payload)
    quality_response = profile_client.post("/quality", json=sales_sheet_payload)

    assert profile_response.status_code == 200
    assert quality_response.status_code == 200
    assert [column["name"] for column in profile_response.json()["columns"]] == [
        "fecha",
        "producto",
        "provincia",
        "unidades",
        "facturación",
    ]
    assert set(quality_response.json()) == {
        "sheetName",
        "address",
        "summary",
        "issueCount",
        "issues",
    }
