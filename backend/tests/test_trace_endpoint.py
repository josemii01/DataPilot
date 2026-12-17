"""Comprobación del envío opcional de trazas al escucha local."""

from __future__ import annotations

import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest
from fastapi.testclient import TestClient

from src.main import create_app
from tests.conftest import UnavailableExplain


class _Capture(BaseHTTPRequestHandler):
    eventos: list[dict] = []

    def do_POST(self) -> None:  # noqa: N802
        longitud = int(self.headers.get("Content-Length", "0"))
        _Capture.eventos.append(json.loads(self.rfile.read(longitud)))
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"ok")

    def log_message(self, formato: str, *args: object) -> None:
        return


@pytest.fixture
def trace_servidor():
    servidor = ThreadingHTTPServer(("127.0.0.1", 0), _Capture)
    _Capture.eventos = []
    hilo = threading.Thread(target=servidor.serve_forever, daemon=True)
    hilo.start()
    yield servidor.server_address[1]
    servidor.shutdown()
    servidor.server_close()


def test_backend_envia_eventos_al_escucha_local(
    monkeypatch, trace_servidor, sales_sheet_payload: dict
) -> None:
    puerto = trace_servidor
    monkeypatch.setenv("DATAPILOT_TRACE_ENDPOINT", f"http://127.0.0.1:{puerto}/trace")
    client = TestClient(create_app(UnavailableExplain()))

    referencia = client.post("/analyze", json=sales_sheet_payload).json()["summaryReference"]
    client.post("/insights", json={"summaryReference": referencia})
    client.post(
        "/chat",
        json={"summaryReference": referencia, "question": "¿Cuántas celdas vacías hay?"},
    )

    eventos = _Capture.eventos
    assert [evento["endpoint"] for evento in eventos] == ["/insights", "/chat"]
    assert all("question" not in evento for evento in eventos)
    assert all("values" not in evento for evento in eventos)
    insight, chat = eventos
    assert insight["ollama_called"] is True
    assert insight["fallback"] is True
    assert chat["num_predict"] == 1024
    assert chat["duration_ms"] >= 0
