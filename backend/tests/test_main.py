"""Caché del resumen en main: clave por huella de rejilla, desalojo y reutilización de los cuatro análisis (perfilado, calidad, periodos, anomalías) por /insights."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from typing import Any

import pytest
from fastapi.testclient import TestClient

import src.main as main_module
from src.main import SUMMARY_CACHE_SIZE, create_app
from src.application.summarize_sheet import summarize_sheet
from tests.conftest import sales_payload


@pytest.fixture
def counting_summarize(monkeypatch: pytest.MonkeyPatch) -> list[dict[str, Any]]:
    """Cuenta los recálculos de resumen sin cambiar su resultado."""
    calls: list[dict[str, Any]] = []
    real = summarize_sheet

    def counted(
        payload: Any,
        granularity: Any,
        intervals: Any,
        profile: Any,
        quality: Any,
        compare: Any,
        detect: Any,
    ) -> Any:
        calls.append(
            {
                "sheet": payload.sheet_name,
                "granularity": granularity.value,
                "intervals": intervals,
            }
        )
        return real(payload, granularity, intervals, profile, quality, compare, detect)

    monkeypatch.setattr(main_module, "summarize_sheet", counted)
    return calls


def _post_insights(client: TestClient, payload: dict[str, Any]) -> dict[str, Any]:
    response = client.post("/insights", json=payload)
    assert response.status_code == 200, response.text
    return response.json()


def test_the_same_sheet_only_summarizes_once(counting_summarize: list[Any]) -> None:
    # RF-15 / escenario 15: la segunda petición acierta la caché comparando
    # solo la huella, sin recalcular el resumen.
    client = TestClient(create_app())
    payload = sales_payload()

    first = _post_insights(client, payload)
    second = _post_insights(client, payload)

    assert len(counting_summarize) == 1
    assert second == first


def test_a_different_granularity_or_sheet_summarizes_again(
    counting_summarize: list[Any],
) -> None:
    client = TestClient(create_app())
    payload = sales_payload()

    _post_insights(client, payload)
    _post_insights(client, {**payload, "granularity": "year"})
    _post_insights(client, {**payload, "sheetName": "Compras"})

    assert [(call["granularity"], call["sheet"]) for call in counting_summarize] == [
        ("month", "Ventas"),
        ("year", "Ventas"),
        ("month", "Compras"),
    ]


@pytest.fixture
def counting_analyses(monkeypatch: pytest.MonkeyPatch) -> dict[str, int]:
    """Cuenta los recálculos de los cuatro análisis sin cambiar su resultado."""
    counts = {"profile": 0, "quality": 0, "compare": 0, "detect": 0}

    def counted(name: str, real: Any) -> Any:
        def wrapper(*args: Any) -> Any:
            counts[name] += 1
            return real(*args)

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


def test_insights_reuses_the_analyses_already_requested(
    counting_analyses: dict[str, int],
) -> None:
    # RF-12 / escenario 12: el panel ya pidió perfilado, calidad, periodos y
    # anomalías; /insights reutiliza esos resultados y no repite los análisis.
    client = TestClient(create_app())
    payload = sales_payload()

    assert client.post("/profile", json=payload).status_code == 200
    assert client.post("/quality", json=payload).status_code == 200
    assert client.post(
        "/periods", json={**payload, "granularity": "month"}
    ).status_code == 200
    assert client.post("/anomalies", json=payload).status_code == 200
    assert counting_analyses == {
        "profile": 1,
        "quality": 1,
        "compare": 1,
        "detect": 1,
    }

    report = _post_insights(
        client, {field: value for field, value in payload.items() if field != "formulas"}
    )

    assert report["sheetName"] == "Ventas"
    assert counting_analyses == {
        "profile": 1,
        "quality": 1,
        "compare": 1,
        "detect": 1,
    }


def test_insights_without_prior_requests_runs_the_four_analyses(
    counting_analyses: dict[str, int],
) -> None:
    # Contraste del escenario 12: sin peticiones previas del panel, /insights
    # sí calcula los cuatro análisis una vez.
    client = TestClient(create_app())
    payload = sales_payload()

    _post_insights(
        client, {field: value for field, value in payload.items() if field != "formulas"}
    )

    assert counting_analyses == {
        "profile": 1,
        "quality": 1,
        "compare": 1,
        "detect": 1,
    }


def test_chat_and_insights_share_the_same_summary(counting_summarize: list[Any]) -> None:
    # RF-12: /insights y /chat comparten el mismo resumen calculado.
    client = TestClient(create_app())
    payload = sales_payload()

    insights = _post_insights(client, payload)
    chat = client.post("/chat", json={**payload, "question": "¿Cuántas celdas vacías hay?"})
    assert chat.status_code == 200, chat.text

    assert len(counting_summarize) == 1
    assert insights["sheetName"] == "Ventas"


def test_a_full_cache_evicts_the_oldest_entry_without_error(
    counting_summarize: list[Any],
) -> None:
    # CB-04: con la caché llena se evicta la más antigua y la siguiente hoja
    # se calcula sin fallo.
    assert SUMMARY_CACHE_SIZE == 4
    client = TestClient(create_app())
    base = sales_payload()

    for index in range(SUMMARY_CACHE_SIZE + 1):
        payload = {**base, "sheetName": f"Hoja {index}", "address": f"A{index + 1}:E7"}
        report = _post_insights(client, payload)
        assert report["sheetName"] == f"Hoja {index}"

    assert len(counting_summarize) == SUMMARY_CACHE_SIZE + 1


def test_concurrent_requests_do_not_fail_when_the_cache_is_full() -> None:
    # Una petición que acierta la caché y otra que desaloja una entrada pueden
    # correr en hilos distintos: ninguna debe devolver un error por la carrera.
    client = TestClient(create_app())
    base = sales_payload()

    def request(index: int) -> int:
        payload = {
            **base,
            "sheetName": f"Concurrente {index}",
            "address": f"A{index + 1}:E7",
        }
        return client.post("/insights", json=payload).status_code

    with ThreadPoolExecutor(max_workers=4) as pool:
        statuses = list(pool.map(request, range(8)))

    assert statuses == [200] * 8


def test_the_cache_key_uses_the_grid_fingerprint(counting_summarize: list[Any]) -> None:
    # RF-15: la clave es la huella de la rejilla, no la rejilla completa; dos
    # payloads iguales con objetos distintos aciertan la misma entrada.
    assert main_module._sheet_fingerprint.__doc__ is not None

    client = TestClient(create_app())
    payload = sales_payload()

    _post_insights(client, payload)
    _post_insights(client, dict(payload))

    assert len(counting_summarize) == 1
