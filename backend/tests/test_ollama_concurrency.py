"""Tope de generaciones concurrentes del adaptador Ollama por proceso.

El semáforo del adaptador limita las generaciones simultáneas al valor del
ajuste `DATAPILOT_OLLAMA_MAX_CONCURRENT`, uno por defecto, validado como
entero positivo.
"""

from __future__ import annotations

import threading
import time
from dataclasses import dataclass, field

import pytest

from src.domain.explanation import ExplanationRequest
from src.domain.insight_summary import InsightSummary
from src.infrastructure.ollama_explainer import OllamaExplainer
from src.shared.config import load_settings


@dataclass
class _ConcurrencyProbe:
    """Sustituto del generador que registra la concurrencia real."""

    seconds: float = 0.05
    max_seen: int = 0
    _lock: threading.Lock = field(default_factory=threading.Lock, init=False)
    _active: int = field(default=0, init=False)

    def __call__(self, prompt: str) -> str:
        with self._lock:
            self._active += 1
            self.max_seen = max(self.max_seen, self._active)
        time.sleep(self.seconds)
        with self._lock:
            self._active -= 1
        return '{"text":"Celdas vacías: 0."}'


def _request() -> ExplanationRequest:
    summary = InsightSummary(sheet_name="Ventas", address="A1:E7", evidence=())
    return ExplanationRequest(summary=summary, kind="chat")


def _explain_in_threads(explainer: OllamaExplainer, threads: int) -> list[Exception]:
    """Lanza generaciones simultáneas y devuelve los errores que fallen."""
    errors: list[Exception] = []
    start = threading.Barrier(threads)

    def run() -> None:
        try:
            start.wait()
            explainer.explain(_request())
        except Exception as error:  # noqa: BLE001 - el hilo recoge cualquier fallo
            errors.append(error)

    workers = [threading.Thread(target=run) for _ in range(threads)]
    for worker in workers:
        worker.start()
    for worker in workers:
        worker.join()
    return errors


def test_generations_never_exceed_one_per_process() -> None:
    probe = _ConcurrencyProbe()
    explainer = OllamaExplainer(
        "modelo-de-prueba",
        "http://localhost:11434",
        generate=probe,  # type: ignore[arg-type]
    )

    errors = _explain_in_threads(explainer, threads=6)

    assert errors == []
    assert probe.max_seen == 1


def test_the_configured_limit_allows_more_than_one_generation() -> None:
    probe = _ConcurrencyProbe()
    explainer = OllamaExplainer(
        "modelo-de-prueba",
        "http://localhost:11434",
        max_concurrent=2,
        generate=probe,  # type: ignore[arg-type]
    )

    errors = _explain_in_threads(explainer, threads=4)

    assert errors == []
    assert probe.max_seen == 2


def test_the_max_concurrent_setting_defaults_to_one_and_validates(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("DATAPILOT_OLLAMA_MAX_CONCURRENT", raising=False)
    assert load_settings().ollama_max_concurrent == 1

    monkeypatch.setenv("DATAPILOT_OLLAMA_MAX_CONCURRENT", "0")
    with pytest.raises(ValueError):
        load_settings()

    with pytest.raises(ValueError):
        OllamaExplainer("modelo-de-prueba", "http://localhost:11434", max_concurrent=0)
