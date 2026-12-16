"""Métricas locales de /insights y /chat: cuatro indicadores y nada de contenido.

Cada petición deja en el log local si se llamó a Ollama, el tope configurado
`num_predict`, la duración y si se usó el respaldo; sin filas de la hoja ni el
texto de la pregunta.
"""

from __future__ import annotations

import logging
import re

import pytest
from fastapi.testclient import TestClient

from src.domain.explanation import Explanation, ProposedInsight
from src.main import create_app
from tests.conftest import RecordingExplain, UnavailableExplain

_METRIC_PATTERN = re.compile(
    r"metrica local endpoint=(?P<endpoint>\S+) "
    r"ollama_called=(?P<called>\S+) ollama_output=(?P<output>\S+) "
    r"num_predict=(?P<num_predict>\S+) duration_ms=(?P<duration>\d+\.\d+) "
    r"fallback=(?P<fallback>\S+) resolved=(?P<resolved>\S+)"
    r"(?: fallback_reason=(?P<reason>\S+))?"
)


@pytest.fixture
def metrics_client(monkeypatch) -> TestClient:
    # El tope configurado viaja al log: se fija en el entorno antes de crear
    # la aplicación para distinguirlo del predeterminado.
    monkeypatch.setenv("DATAPILOT_OLLAMA_NUM_PREDICT", "128")
    return TestClient(create_app(UnavailableExplain()))


def _analyze(client: TestClient, payload: dict) -> str:
    response = client.post("/analyze", json=payload)
    assert response.status_code == 200, response.text
    return response.json()["summaryReference"]


def _metric_messages(caplog) -> list[re.Match]:
    matches = []
    for record in caplog.records:
        match = _METRIC_PATTERN.fullmatch(record.getMessage())
        if match is not None:
            matches.append(match)
    return matches


def test_insights_and_chat_log_local_metrics_without_user_content(
    metrics_client: TestClient, sales_sheet_payload: dict, caplog
) -> None:
    caplog.set_level(logging.WARNING, logger="src.main")
    reference = _analyze(metrics_client, sales_sheet_payload)

    metrics_client.post("/insights", json={"summaryReference": reference})
    metrics_client.post(
        "/chat",
        json={
            "summaryReference": reference,
            "question": "¿Cuántas celdas vacías hay?",
        },
    )
    metrics_client.post(
        "/chat",
        json={"summaryReference": reference, "question": "¿De qué color es la hoja?"},
    )

    metrics = _metric_messages(caplog)
    assert [metric.group("endpoint") for metric in metrics] == [
        "/insights",
        "/chat",
        "/chat",
    ]

    insights = metrics[0]
    assert insights.group("called") == "true"
    assert insights.group("output") == "false"
    assert insights.group("num_predict") == "128"
    assert float(insights.group("duration")) >= 0.0
    assert insights.group("fallback") == "true"
    assert insights.group("resolved") == "true"
    assert insights.group("reason") is None

    with_figure = metrics[1]
    assert with_figure.group("called") == "true"
    assert with_figure.group("fallback") == "true"
    assert with_figure.group("reason") == "modelo-no-disponible"
    assert with_figure.group("num_predict") == "128"

    without_figure = metrics[2]
    assert without_figure.group("called") == "false"
    assert without_figure.group("fallback") == "true"
    assert without_figure.group("reason") == "sin-cifra-determinista"
    assert without_figure.group("num_predict") == "128"

    # Ningún contenido de la hoja ni de la pregunta entra en los logs.
    logged = "\n".join(record.getMessage() for record in caplog.records)
    assert "Teclado" not in logged
    assert "Madrid" not in logged
    assert "¿Cuántas celdas vacías hay?" not in logged
    assert "¿De qué color es la hoja?" not in logged


def test_no_model_call_without_deterministic_figure(
    sales_sheet_payload: dict, caplog
) -> None:
    # CB-02: sin cifra determinista, /chat no invoca al modelo y el respaldo
    # indica la falta de evidencia con el motivo del contrato.
    stub = RecordingExplain(
        Explanation(
            insights=(
                ProposedInsight(
                    text="Hay 0 celdas vacías.",
                    evidence_ids=("quality.empty-cell",),
                ),
            )
        )
    )
    client = TestClient(create_app(stub))
    reference = _analyze(client, sales_sheet_payload)

    response = client.post(
        "/chat",
        json={
            "summaryReference": reference,
            "question": "¿De qué color es la hoja?",
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["fallbackReason"] == "sin-cifra-determinista"
    assert body["figures"] == []
    assert stub.requests == []
