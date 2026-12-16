"""Ruta agrupada POST /analyze: perfil, calidad, anomalías y periodos en una sola petición."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

import src.main as main_module
from src.main import create_app
from tests.conftest import sales_payload


@pytest.fixture
def counting_analyses(monkeypatch: pytest.MonkeyPatch) -> dict[str, int]:
    """Cuenta los recálculos de los cuatro análisis sin cambiar su resultado."""
    counts = {"profile": 0, "quality": 0, "compare": 0, "detect": 0}

    def counted(name: str, real: Any) -> Any:
        def wrapper(*args: Any, **kwargs: Any) -> Any:
            counts[name] += 1
            return real(*args, **kwargs)

        return wrapper

    monkeypatch.setattr(
        main_module, "profile_sheet", counted("profile", main_module.profile_sheet)
    )
    monkeypatch.setattr(
        main_module,
        "diagnose_quality",
        counted("quality", main_module.diagnose_quality),
    )
    monkeypatch.setattr(
        main_module,
        "compare_periods",
        counted("compare", main_module.compare_periods),
    )
    monkeypatch.setattr(
        main_module,
        "detect_anomalies",
        counted("detect", main_module.detect_anomalies),
    )
    return counts


def test_analyze_returns_profile_quality_and_anomalies_in_one_response() -> None:
    # RF-01 / escenario 1: una sola petición con la rejilla completa devuelve
    # los tres análisis; el panel no necesita encadenar tres llamadas.
    client = TestClient(create_app())

    response = client.post("/analyze", json=sales_payload())

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["profile"]["sheetName"] == "Ventas"
    assert body["quality"]["sheetName"] == "Ventas"
    assert body["anomalies"]["sheetName"] == "Ventas"
    assert [column["name"] for column in body["profile"]["columns"]] == [
        "fecha",
        "producto",
        "provincia",
        "unidades",
        "facturación",
    ]
    assert isinstance(body["quality"]["summary"], dict)
    assert isinstance(body["quality"]["issues"], list)
    assert isinstance(body["anomalies"]["anomalies"], list)


def test_analyze_returns_the_four_analyses_in_one_response() -> None:
    # Ronda 5 / RF-01: una sola petición con la rejilla completa devuelve los
    # cuatro análisis, incluida la comparación de periodos con la
    # granularidad por defecto (mes).
    client = TestClient(create_app())
    payload = sales_payload()

    response = client.post("/analyze", json=payload)

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["profile"]["sheetName"] == "Ventas"
    assert body["quality"]["sheetName"] == "Ventas"
    assert body["anomalies"]["sheetName"] == "Ventas"
    assert body["periods"]["sheetName"] == "Ventas"
    assert isinstance(body["periods"]["comparisons"], list)
    assert isinstance(body["quality"]["summary"], dict)
    assert isinstance(body["quality"]["issues"], list)
    assert isinstance(body["anomalies"]["anomalies"], list)


def test_analyze_response_matches_the_individual_endpoints() -> None:
    # El handler no reimplementa cálculo: sus secciones coinciden con lo que
    # devuelven las rutas individuales para la misma hoja.
    client = TestClient(create_app())
    payload = sales_payload()

    analyze = client.post("/analyze", json=payload)
    assert analyze.status_code == 200, analyze.text
    profile = client.post("/profile", json=payload)
    quality = client.post("/quality", json=payload)
    anomalies = client.post("/anomalies", json=payload)
    periods = client.post("/periods", json={**payload, "granularity": "month"})

    assert profile.status_code == 200, profile.text
    assert quality.status_code == 200, quality.text
    assert anomalies.status_code == 200, anomalies.text
    assert periods.status_code == 200, periods.text
    body = analyze.json()
    assert body["profile"] == profile.json()
    assert body["quality"] == quality.json()
    assert body["anomalies"] == anomalies.json()
    assert body["periods"] == periods.json()


def test_analyze_fills_the_cache_for_the_following_requests(
    counting_analyses: dict[str, int],
) -> None:
    # RNF-01: con un solo payload, /analyze calcula cada análisis una vez y las
    # rutas individuales reutilizan lo ya calculado; los cuatro casos de uso
    # comparten la misma huella de rejilla.
    client = TestClient(create_app())

    assert client.post("/analyze", json=sales_payload()).status_code == 200
    assert counting_analyses == {"profile": 1, "quality": 1, "compare": 1, "detect": 1}

    assert client.post("/profile", json=sales_payload()).status_code == 200
    assert client.post("/quality", json=sales_payload()).status_code == 200
    assert client.post(
        "/periods", json={**sales_payload(), "granularity": "month"}
    ).status_code == 200
    assert client.post("/anomalies", json=sales_payload()).status_code == 200
    assert counting_analyses == {"profile": 1, "quality": 1, "compare": 1, "detect": 1}


def test_analyze_requires_the_full_grid_with_formulas() -> None:
    # El análisis agrupado pide la rejilla completa: sin fórmulas la petición
    # no pasa la validación de la forma.
    client = TestClient(create_app())
    payload = sales_payload()
    del payload["formulas"]

    response = client.post("/analyze", json=payload)

    assert response.status_code == 422


def test_analyze_response_exposes_summary_reference() -> None:
    # Ronda 2: /analyze devuelve la referencia opaca del resumen cacheado para
    # que el chat la reutilice sin volver a enviar la rejilla; la misma hoja
    # con la misma configuración devuelve siempre la misma referencia.
    client = TestClient(create_app())
    payload = sales_payload()

    first = client.post("/analyze", json=payload)
    assert first.status_code == 200, first.text
    reference = first.json()["summaryReference"]

    assert isinstance(reference, str)
    assert reference != ""

    second = client.post("/analyze", json=payload)
    assert second.status_code == 200, second.text
    assert second.json()["summaryReference"] == reference
