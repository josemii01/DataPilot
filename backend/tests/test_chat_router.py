"""Ruta POST /chat: la cifra del resumen, su fuente y la forma HTTP."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

CHAT_PATH = "/chat"
PANEL_ORIGIN = "https://localhost:3000"
FOREIGN_ORIGIN = "https://example.com"
QUESTION = "¿Cuántas celdas vacías hay?"


def chat_body(payload: dict[str, Any], question: str = QUESTION) -> dict[str, Any]:
    return payload | {"question": question}


def test_chat_returns_the_answer_contract(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    response = insights_client.post(CHAT_PATH, json=chat_body(sales_sheet_payload))

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"question", "answer", "figures", "source", "suggestions"}
    assert body["question"] == QUESTION
    assert body["answer"]
    assert body["source"] in {"modelo-local", "resumen-calculado"}
    for figure in body["figures"]:
        assert set(figure) == {"id", "source", "label", "value", "number"}
    for suggestion in body["suggestions"]:
        assert set(suggestion) == {"id", "source", "label", "value", "number"}


def test_the_figure_and_its_source_come_from_the_summary(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    body = insights_client.post(CHAT_PATH, json=chat_body(sales_sheet_payload)).json()

    assert [figure["id"] for figure in body["figures"]] == ["quality.empty-cell"]
    assert body["figures"][0]["value"] == "0"
    assert "Celdas vacías: 0." in body["answer"]
    assert "Fuente: calidad" in body["answer"]


def test_the_suggestions_accompany_the_answer_without_replacing_it(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    body = insights_client.post(CHAT_PATH, json=chat_body(sales_sheet_payload)).json()

    suggestions = body["suggestions"]
    assert suggestions, "la hoja de ventas tiene titulares en su resumen"
    assert body["answer"]
    ids = [suggestion["id"] for suggestion in suggestions]
    assert len(ids) == len(set(ids))
    for suggestion in suggestions:
        assert suggestion["source"] in {"profile", "quality", "periods", "anomalies"}
        assert suggestion["label"]
        assert suggestion["value"]
        assert suggestion["number"] is None or isinstance(suggestion["number"], float)
    assert "quality.empty-cell" in ids


def test_the_answer_of_a_question_does_not_change(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    request = chat_body(sales_sheet_payload)

    first = insights_client.post(CHAT_PATH, json=request).json()
    second = insights_client.post(CHAT_PATH, json=request).json()

    assert first == second


@pytest.mark.parametrize("question", ["", "   ", "x" * 501])
def test_an_empty_or_too_long_question_is_rejected(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any], question: str
) -> None:
    response = insights_client.post(CHAT_PATH, json=chat_body(sales_sheet_payload, question))

    assert response.status_code == 422
    assert "question" in response.text


def test_a_question_with_leading_spaces_is_trimmed(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    response = insights_client.post(
        CHAT_PATH, json=chat_body(sales_sheet_payload, "  ¿Cuántas celdas vacías hay?  ")
    )

    assert response.status_code == 200
    assert response.json()["question"] == QUESTION


def test_a_request_without_a_question_is_rejected(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    response = insights_client.post(CHAT_PATH, json=sales_sheet_payload)

    assert response.status_code == 422
    assert "Traceback" not in response.text


def test_grids_that_do_not_match_the_counts_are_rejected(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    payload = chat_body(sales_sheet_payload)
    payload["values"] = payload["values"][:-1]

    response = insights_client.post(CHAT_PATH, json=payload)

    assert response.status_code == 422


def test_the_requested_granularity_reaches_the_chat_summary(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    response = insights_client.post(
        CHAT_PATH,
        json=chat_body(sales_sheet_payload, "¿Cuál es el total?")
        | {"granularity": "quarter"},
    )

    assert response.status_code == 200
    assert "2026-Q1" in response.json()["answer"]


def test_an_unknown_granularity_is_rejected(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    response = insights_client.post(
        CHAT_PATH,
        json=chat_body(sales_sheet_payload) | {"granularity": "week"},
    )

    assert response.status_code == 422


def test_chat_is_post_only(insights_client: TestClient) -> None:
    assert insights_client.get(CHAT_PATH).status_code == 405


def test_chat_allows_the_panel_origin(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    response = insights_client.post(
        CHAT_PATH,
        json=chat_body(sales_sheet_payload),
        headers={"Origin": PANEL_ORIGIN},
    )

    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == PANEL_ORIGIN


def test_chat_does_not_allow_a_foreign_origin(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    response = insights_client.post(
        CHAT_PATH,
        json=chat_body(sales_sheet_payload),
        headers={"Origin": FOREIGN_ORIGIN},
    )

    assert "access-control-allow-origin" not in response.headers
