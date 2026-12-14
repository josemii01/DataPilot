"""Configuración del modelo local: centinela de tope y plazo."""

from __future__ import annotations

from src.shared.config import load_settings


def test_a_zero_num_predict_means_no_cap(monkeypatch) -> None:
    monkeypatch.setenv("DATAPILOT_OLLAMA_NUM_PREDICT", "0")

    assert load_settings().ollama_num_predict is None


def test_a_positive_num_predict_is_kept(monkeypatch) -> None:
    monkeypatch.setenv("DATAPILOT_OLLAMA_NUM_PREDICT", "128")

    assert load_settings().ollama_num_predict == 128


def test_without_env_the_num_predict_default_applies(monkeypatch) -> None:
    monkeypatch.delenv("DATAPILOT_OLLAMA_NUM_PREDICT", raising=False)

    assert load_settings().ollama_num_predict == 1024


def test_a_zero_timeout_means_no_deadline(monkeypatch) -> None:
    monkeypatch.setenv("DATAPILOT_OLLAMA_TIMEOUT", "0")

    assert load_settings().ollama_timeout_seconds is None


def test_the_timeout_default_is_sixty_seconds(monkeypatch) -> None:
    monkeypatch.delenv("DATAPILOT_OLLAMA_TIMEOUT", raising=False)

    assert load_settings().ollama_timeout_seconds == 60
