"""Ruta POST /chat: la cifra del resumen, su fuente y la forma HTTP.

El chat solo acepta la referencia vigente del resumen cacheado con la pregunta
y el contexto mínimo de conversación; la rejilla de la hoja no participa en
ninguna petición y el resumen se obtiene antes por `/analyze`.
"""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

CHAT_PATH = "/chat"
PANEL_ORIGIN = "https://localhost:3000"
FOREIGN_ORIGIN = "https://example.com"
QUESTION = "¿Cuántas celdas vacías hay?"


def _summary_reference(
    insights_client: TestClient,
    sales_sheet_payload: dict[str, Any],
    granularity: str | None = None,
) -> str:
    """Obtiene la referencia vigente analizando la hoja."""
    request = (
        sales_sheet_payload
        if granularity is None
        else dict(sales_sheet_payload, granularity=granularity)
    )
    analyze = insights_client.post("/analyze", json=request)
    assert analyze.status_code == 200, analyze.text
    return analyze.json()["summaryReference"]


def _chat_with_reference(
    insights_client: TestClient,
    sales_sheet_payload: dict[str, Any],
    question: str = QUESTION,
    granularity: str | None = None,
) -> Any:
    """Analiza la hoja y pregunta con la referencia, sin la rejilla."""
    reference = _summary_reference(insights_client, sales_sheet_payload, granularity)
    return insights_client.post(
        CHAT_PATH,
        json={"summaryReference": reference, "question": question},
    )


def test_chat_returns_the_answer_contract(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    response = _chat_with_reference(insights_client, sales_sheet_payload)

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {
        "question",
        "answer",
        "figures",
        "source",
        "suggestions",
        "fallbackReason",
    }
    assert body["question"] == QUESTION
    assert body["answer"]
    assert body["source"] in {"modelo-local", "resumen-calculado"}
    for figure in body["figures"]:
        assert set(figure) == {"id", "source", "label", "value", "number"}
    for suggestion in body["suggestions"]:
        assert set(suggestion) == {"id", "source", "label", "value", "number"}


def test_chat_expone_el_motivo_de_respaldo(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    # RF-03 / escenario 3: el motivo del respaldo viaja en `fallbackReason` y
    # distingue sin cifra, modelo no disponible y respuesta determinista.
    con_cifra = _chat_with_reference(insights_client, sales_sheet_payload)
    assert con_cifra.status_code == 200
    assert con_cifra.json()["fallbackReason"] == "modelo-no-disponible"

    sin_cifra = _chat_with_reference(
        insights_client, sales_sheet_payload, "¿De qué color es la hoja?"
    )
    assert sin_cifra.status_code == 200
    assert sin_cifra.json()["fallbackReason"] == "sin-cifra-determinista"

    # Respuesta determinista de varias cifras: no es un respaldo.
    varias = _chat_with_reference(
        insights_client, sales_sheet_payload, "¿Cuál es la media de unidades y la mediana?"
    )
    assert varias.status_code == 200
    assert varias.json()["fallbackReason"] is None
    assert varias.json()["source"] == "resumen-calculado"


def test_the_figure_and_its_source_come_from_the_summary(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    body = _chat_with_reference(insights_client, sales_sheet_payload).json()

    assert [figure["id"] for figure in body["figures"]] == ["quality.empty-cell"]
    assert body["figures"][0]["value"] == "0"
    assert "Celdas vacías: 0." in body["answer"]
    assert "Fuente: calidad" in body["answer"]


def test_the_suggestions_accompany_the_answer_without_replacing_it(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    body = _chat_with_reference(insights_client, sales_sheet_payload).json()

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
    reference = _summary_reference(insights_client, sales_sheet_payload)
    request = {"summaryReference": reference, "question": QUESTION}

    first = insights_client.post(CHAT_PATH, json=request).json()
    second = insights_client.post(CHAT_PATH, json=request).json()

    assert first == second


@pytest.mark.parametrize("question", ["", "   ", "x" * 501])
def test_an_empty_or_too_long_question_is_rejected(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any], question: str
) -> None:
    reference = _summary_reference(insights_client, sales_sheet_payload)

    response = insights_client.post(
        CHAT_PATH, json={"summaryReference": reference, "question": question}
    )

    assert response.status_code == 422
    assert "question" in response.text


def test_a_question_with_leading_spaces_is_trimmed(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    response = _chat_with_reference(
        insights_client, sales_sheet_payload, "  ¿Cuántas celdas vacías hay?  "
    )

    assert response.status_code == 200
    assert response.json()["question"] == QUESTION


def test_a_request_without_a_question_is_rejected(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    reference = _summary_reference(insights_client, sales_sheet_payload)

    response = insights_client.post(CHAT_PATH, json={"summaryReference": reference})

    assert response.status_code == 422
    assert "Traceback" not in response.text


def test_chat_requires_reference_and_rejects_sheet_payload(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    # RF-03 / ronda 4: sin referencia no hay petición alternativa con la
    # rejilla; el payload de la hoja se rechaza con 422 aunque la pregunta sea
    # válida.
    only_question = insights_client.post(CHAT_PATH, json={"question": QUESTION})
    assert only_question.status_code == 422
    assert "summaryReference" in only_question.text

    grid_only = insights_client.post(
        CHAT_PATH, json=sales_sheet_payload | {"question": QUESTION}
    )
    assert grid_only.status_code == 422
    assert "values" in grid_only.text


def test_the_requested_granularity_reaches_the_chat_summary(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    # La configuración viaja en la referencia que devuelve /analyze: una
    # referencia de trimestre responde con periodos trimestrales.
    response = _chat_with_reference(
        insights_client, sales_sheet_payload, "¿Cuál es el total?", "quarter"
    )

    assert response.status_code == 200
    assert "2026-Q1" in response.json()["answer"]


def test_an_unknown_granularity_never_reaches_the_chat(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    # La granularidad se pide al analizar la hoja, no al chatear: /analyze
    # rechaza la que está fuera del catálogo y /chat rechaza el campo suelto.
    analyze = insights_client.post(
        "/analyze", json=dict(sales_sheet_payload, granularity="week")
    )

    assert analyze.status_code == 422

    reference = _summary_reference(insights_client, sales_sheet_payload)
    with_granularity = insights_client.post(
        CHAT_PATH,
        json={"summaryReference": reference, "question": QUESTION, "granularity": "week"},
    )

    assert with_granularity.status_code == 422


def test_chat_is_post_only(insights_client: TestClient) -> None:
    assert insights_client.get(CHAT_PATH).status_code == 405


def test_chat_allows_the_panel_origin(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    reference = _summary_reference(insights_client, sales_sheet_payload)

    response = insights_client.post(
        CHAT_PATH,
        json={"summaryReference": reference, "question": QUESTION},
        headers={"Origin": PANEL_ORIGIN},
    )

    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == PANEL_ORIGIN


def test_chat_does_not_allow_a_foreign_origin(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    reference = _summary_reference(insights_client, sales_sheet_payload)

    response = insights_client.post(
        CHAT_PATH,
        json={"summaryReference": reference, "question": QUESTION},
        headers={"Origin": FOREIGN_ORIGIN},
    )

    assert response.status_code == 200
    assert "access-control-allow-origin" not in response.headers


def test_chat_request_uses_cached_summary_reference_without_sheet_grid(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    # RF-03 / escenario 3: la referencia resuelve el resumen cacheado y la
    # petición lleva solo la referencia y la pregunta, sin la rejilla.
    reference = _summary_reference(insights_client, sales_sheet_payload)

    response = insights_client.post(
        CHAT_PATH,
        json={"summaryReference": reference, "question": QUESTION},
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert [figure["id"] for figure in body["figures"]] == ["quality.empty-cell"]
    assert "Celdas vacías: 0." in body["answer"]


def test_chat_with_a_reference_resolves_a_follow_up(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    # RF-01 / escenario 1 por referencia: el contexto mínimo de conversación
    # (la evidencia anterior) llega con la referencia, sin la rejilla.
    reference = _summary_reference(insights_client, sales_sheet_payload)

    response = insights_client.post(
        CHAT_PATH,
        json={
            "summaryReference": reference,
            "question": "¿y en febrero?",
            "previousEvidenceId": "periods.latest.current-value",
        },
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert [figure["id"] for figure in body["figures"]] == [
        "periods.latest.previous-value"
    ]
    assert "Suma de unidades del periodo anterior 2026-02: 6." in body["answer"]


def test_a_reference_combined_with_the_grid_is_rejected(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    # RNF-02: con referencia no se admite la rejilla; un cliente que la
    # reenvía recibe 422 y no un resumen sustituido.
    reference = _summary_reference(insights_client, sales_sheet_payload)

    response = insights_client.post(
        CHAT_PATH,
        json={
            "summaryReference": reference,
            "question": QUESTION,
            "values": sales_sheet_payload["values"],
        },
    )

    assert response.status_code == 422

    complete = insights_client.post(
        CHAT_PATH,
        json={**sales_sheet_payload, "question": QUESTION, "summaryReference": reference},
    )

    assert complete.status_code == 422


def test_an_unknown_reference_is_rejected_without_falling_back_to_a_grid(
    insights_client: TestClient, sales_sheet_payload: dict[str, Any]
) -> None:
    # CB-01: una referencia ausente u obsoleta no resuelve a otro resumen y no
    # se acepta una petición con rejilla como sustituto silencioso.
    response = insights_client.post(
        CHAT_PATH,
        json={"summaryReference": "referencia-inexistente", "question": QUESTION},
    )

    assert response.status_code == 404

    with_grid = insights_client.post(
        CHAT_PATH,
        json={
            **sales_sheet_payload,
            "question": QUESTION,
            "summaryReference": "referencia-inexistente",
        },
    )

    assert with_grid.status_code == 422
