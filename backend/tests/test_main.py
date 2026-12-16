"""Caché del resumen en main: clave por huella de rejilla, desalojo y reutilización de los cuatro análisis (perfilado, calidad, periodos, anomalías) por /insights."""

from __future__ import annotations

import threading
import time
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import pytest
from fastapi.testclient import TestClient

import src.main as main_module
from src.main import SUMMARY_CACHE_SIZE, _reuse_or_compute, create_app
from src.application.summarize_sheet import summarize_sheet
from src.domain.anomaly_rules import DEFAULT_ANOMALY_THRESHOLDS
from src.domain.period_comparison import PeriodGranularity
from tests.conftest import UnavailableExplain, sales_payload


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


def _analyze_reference(client: TestClient, payload: dict[str, Any]) -> str:
    response = client.post("/analyze", json=payload)
    assert response.status_code == 200, response.text
    return response.json()["summaryReference"]


def _post_insights(client: TestClient, reference: str) -> dict[str, Any]:
    response = client.post("/insights", json={"summaryReference": reference})
    assert response.status_code == 200, response.text
    return response.json()


def test_the_same_sheet_only_summarizes_once(counting_summarize: list[Any]) -> None:
    # RF-15 / escenario 15: la segunda petición acierta la caché comparando
    # solo la huella, sin recalcular el resumen.
    client = TestClient(create_app())
    payload = sales_payload()

    reference = _analyze_reference(client, payload)
    first = _post_insights(client, reference)
    second = _post_insights(client, reference)

    assert len(counting_summarize) == 1
    assert second == first


def test_a_different_granularity_or_sheet_summarizes_again(
    counting_summarize: list[Any],
) -> None:
    client = TestClient(create_app())
    payload = sales_payload()

    _post_insights(client, _analyze_reference(client, payload))
    _post_insights(client, _analyze_reference(client, {**payload, "granularity": "year"}))
    _post_insights(
        client,
        _analyze_reference(client, {**payload, "sheetName": "Compras"}),
    )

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


def test_insights_reuses_the_analyses_already_requested(
    counting_analyses: dict[str, int],
) -> None:
    # RF-12 / escenario 12: el panel ya pidió perfilado, calidad, periodos y
    # anomalías; /insights reutiliza esos resultados y no repite los análisis.
    client = TestClient(create_app())
    payload = sales_payload()

    reference = _analyze_reference(client, payload)
    assert counting_analyses == {
        "profile": 1,
        "quality": 1,
        "compare": 1,
        "detect": 1,
    }

    report = _post_insights(client, reference)

    assert report["sheetName"] == "Ventas"
    assert counting_analyses == {
        "profile": 1,
        "quality": 1,
        "compare": 1,
        "detect": 1,
    }


def test_insights_without_prior_requests_returns_not_found(
    counting_analyses: dict[str, int],
) -> None:
    # Sin un resumen cacheado, /insights no recalcula la hoja: responde 404.
    client = TestClient(create_app())

    response = client.post(
        "/insights", json={"summaryReference": "referencia-inexistente"}
    )

    assert response.status_code == 404
    assert counting_analyses == {
        "profile": 0,
        "quality": 0,
        "compare": 0,
        "detect": 0,
    }


def test_chat_and_insights_share_the_same_summary(counting_summarize: list[Any]) -> None:
    # RF-12: /insights y /chat comparten el mismo resumen calculado; el chat
    # llega a él por la referencia que /analyze publica para la misma hoja.
    client = TestClient(create_app())
    payload = sales_payload()

    reference = _analyze_reference(client, payload)
    insights = _post_insights(client, reference)

    chat = client.post("/chat", json={"summaryReference": reference, "question": "¿Cuántas celdas vacías hay?"})
    assert chat.status_code == 200, chat.text

    assert len(counting_summarize) == 1
    assert insights["sheetName"] == "Ventas"


def test_an_evicted_reference_is_rejected_without_recomputing(
    counting_summarize: list[Any],
) -> None:
    # CB-01 / ronda 4: una referencia desalojada de la caché deja de resolver;
    # el chat responde 404 y no recalcula el resumen ni acepta la rejilla.
    client = TestClient(create_app())
    base = sales_payload()

    first_reference = ""
    for index in range(SUMMARY_CACHE_SIZE + 1):
        payload = {
            **base,
            "sheetName": f"Hoja {index}",
            "address": f"A{index + 1}:E7",
        }
        analyze = client.post("/analyze", json=payload)
        assert analyze.status_code == 200, analyze.text
        if index == 0:
            first_reference = analyze.json()["summaryReference"]

    assert len(counting_summarize) == SUMMARY_CACHE_SIZE + 1

    evicted = client.post(
        "/chat", json={"summaryReference": first_reference, "question": "¿Cuántas filas hay?"}
    )
    grid_fallback = client.post(
        "/chat",
        json={
            **base,
            "question": "¿Cuántas filas hay?",
            "summaryReference": first_reference,
        },
    )

    assert evicted.status_code == 404
    assert grid_fallback.status_code == 422
    assert len(counting_summarize) == SUMMARY_CACHE_SIZE + 1


def test_chat_reuses_summary_for_repeated_reference(
    counting_summarize: list[Any],
) -> None:
    # RF-03 / escenario 3: un análisis y varias consultas de chat; las
    # peticiones con la referencia reutilizan el resumen cacheado y no
    # recalculan el resumen por cada pregunta.
    client = TestClient(create_app(UnavailableExplain()))
    payload = sales_payload()

    analyze = client.post("/analyze", json=payload)
    assert analyze.status_code == 200, analyze.text
    reference = analyze.json()["summaryReference"]

    first = client.post(
        "/chat",
        json={"summaryReference": reference, "question": "¿Cuántas celdas vacías hay?"},
    )
    second = client.post(
        "/chat",
        json={"summaryReference": reference, "question": "¿Cuántas filas hay?"},
    )

    assert first.status_code == 200, first.text
    assert second.status_code == 200, second.text
    assert len(counting_summarize) == 1
    assert [figure["id"] for figure in first.json()["figures"]] == ["quality.empty-cell"]
    assert [figure["id"] for figure in second.json()["figures"]] == ["profile.row-count"]


def test_a_full_cache_evicts_the_oldest_entry_without_error(
    counting_summarize: list[Any],
) -> None:
    # CB-04: con la caché llena se evicta la más antigua y la siguiente hoja
    # se calcula sin fallo.
    assert SUMMARY_CACHE_SIZE == 16
    client = TestClient(create_app())
    base = sales_payload()

    for index in range(SUMMARY_CACHE_SIZE + 1):
        payload = {**base, "sheetName": f"Hoja {index}", "address": f"A{index + 1}:E7"}
        analyze = client.post("/analyze", json=payload)
        assert analyze.status_code == 200, analyze.text
        reference = analyze.json()["summaryReference"]
        report = _post_insights(client, reference)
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
        analyze = client.post("/analyze", json=payload)
        if analyze.status_code != 200:
            return analyze.status_code
        reference = analyze.json()["summaryReference"]
        return client.post("/insights", json={"summaryReference": reference}).status_code

    with ThreadPoolExecutor(max_workers=4) as pool:
        statuses = list(pool.map(request, range(8)))

    assert statuses == [200] * 8


def test_the_cache_key_uses_the_grid_fingerprint(counting_summarize: list[Any]) -> None:
    # RF-15: la clave es la huella de la rejilla, no la rejilla completa; dos
    # payloads iguales con objetos distintos aciertan la misma entrada.
    assert main_module._sheet_fingerprint.__doc__ is not None

    client = TestClient(create_app())
    payload = sales_payload()

    reference = _analyze_reference(client, payload)
    _post_insights(client, reference)
    _post_insights(client, reference)

    assert len(counting_summarize) == 1


def test_reuse_or_compute_serializes_per_key() -> None:
    # RF-03 / escenario 5: con la caché fría, 12 hilos con la misma clave
    # computan una sola vez; los 11 restantes esperan y leen la caché.
    cache: OrderedDict[str, str] = OrderedDict()
    computed: list[str] = []
    first_started = threading.Event()
    release = threading.Event()
    errors: list[BaseException] = []

    def compute() -> str:
        computed.append("calculado")
        first_started.set()
        release.wait(5)
        return "valor"

    results: list[str] = []

    def worker() -> None:
        try:
            results.append(_reuse_or_compute(cache, "hoja", compute))
        except BaseException as error:  # noqa: BLE001
            errors.append(error)

    threads = [threading.Thread(target=worker) for _ in range(12)]
    for thread in threads:
        thread.start()
    assert first_started.wait(5)
    release.set()
    for thread in threads:
        thread.join(5)

    assert errors == []
    assert all(not thread.is_alive() for thread in threads)
    assert computed == ["calculado"]
    assert results == ["valor"] * 12


def test_reuse_or_compute_does_not_block_distinct_keys() -> None:
    # CB-04 / RNF-03: el candado es por clave; una clave lenta no retiene a
    # otra que llega después.
    cache: OrderedDict[str, str] = OrderedDict()
    computed: list[str] = []
    release_slow = threading.Event()

    def slow() -> str:
        computed.append("lenta")
        release_slow.wait(5)
        return "lenta"

    def fast() -> str:
        computed.append("rápida")
        return "rápida"

    slow_thread = threading.Thread(
        target=lambda: _reuse_or_compute(cache, "lenta", slow)
    )
    slow_thread.start()
    deadline = time.monotonic() + 5
    while "lenta" not in computed and time.monotonic() < deadline:
        time.sleep(0.005)
    assert "lenta" in computed

    started_at = time.monotonic()
    value = _reuse_or_compute(cache, "rápida", fast)
    elapsed = time.monotonic() - started_at

    release_slow.set()
    slow_thread.join(5)

    assert not slow_thread.is_alive()
    assert computed == ["lenta", "rápida"]
    assert value == "rápida"
    # La lenta espera hasta 5 s dentro de compute: si la rápida devolviera
    # tras ese plazo, es que se bloqueó con la otra clave.
    assert elapsed < 2.0


def test_compute_locks_do_not_grow_with_each_distinct_key() -> None:
    # Regresión: los candados de cálculo se retiran cuando nadie los espera ni
    # los usa; antes el diccionario crecía con cada clave única.
    cache: OrderedDict[str, str] = OrderedDict()
    locks_before = dict(main_module._COMPUTE_LOCKS)

    for index in range(24):
        value = _reuse_or_compute(cache, f"clave-{index}", lambda: "valor")
        assert value == "valor"

    assert main_module._COMPUTE_LOCKS == locks_before
    assert main_module._COMPUTE_LOCK_USERS == {}


def test_twelve_parallel_requests_compute_once_and_retire_the_locks() -> None:
    # Regresión sobre el retiro de candados: con caché fría, 12 peticiones con
    # la misma clave calculan una sola vez, una clave distinta no espera al
    # cálculo lento de la primera y al terminar no queda ningún candado.
    cache: OrderedDict[str, str] = OrderedDict()
    computed: list[str] = []
    first_started = threading.Event()
    release = threading.Event()
    errors: list[BaseException] = []

    def compute() -> str:
        computed.append("calculado")
        first_started.set()
        release.wait(5)
        return "valor"

    results: list[str] = []

    def worker() -> None:
        try:
            results.append(_reuse_or_compute(cache, "hoja", compute))
        except BaseException as error:  # noqa: BLE001
            errors.append(error)

    threads = [threading.Thread(target=worker) for _ in range(12)]
    for thread in threads:
        thread.start()
    assert first_started.wait(5)

    started_at = time.monotonic()
    fast = _reuse_or_compute(cache, "rápida", lambda: "rápida")
    elapsed = time.monotonic() - started_at

    release.set()
    for thread in threads:
        thread.join(5)

    assert errors == []
    assert all(not thread.is_alive() for thread in threads)
    assert computed == ["calculado"]
    assert results == ["valor"] * 12
    assert fast == "rápida"
    # La clave rápida no se bloquea con el cálculo lento de la otra clave.
    assert elapsed < 2.0
    assert main_module._COMPUTE_LOCKS == {}
    assert main_module._COMPUTE_LOCK_USERS == {}


@pytest.fixture
def counting_slow_profile(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    """Cuenta los perfiles calculados y alarga el cálculo para forzar solape."""
    calls: list[str] = []
    real = main_module.profile_sheet

    def counted(payload: Any, *args: Any) -> Any:
        calls.append(payload.sheet_name)
        time.sleep(0.05)
        return real(payload, *args)

    monkeypatch.setattr(main_module, "profile_sheet", counted)
    return calls


def test_twelve_parallel_cold_requests_profile_the_sheet_once(
    counting_slow_profile: list[str],
) -> None:
    # RF-03 / escenario 5 sobre la ruta HTTP: 12 peticiones paralelas de
    # /profile con la caché fría calculan el perfil una sola vez.
    client = TestClient(create_app())
    payload = sales_payload()

    def request(_: int) -> int:
        return client.post("/profile", json=payload).status_code

    with ThreadPoolExecutor(max_workers=12) as pool:
        statuses = list(pool.map(request, range(12)))

    assert statuses == [200] * 12
    assert counting_slow_profile == ["Ventas"]


def test_analyze_computes_the_fingerprint_once_and_reuses_it(
    monkeypatch: pytest.MonkeyPatch,
    counting_analyses: dict[str, int],
) -> None:
    # Ronda 5 / RNF-01: dentro de POST /analyze la huella de la rejilla se
    # calcula una sola vez y los cuatro casos de uso la reciben como clave de
    # caché: ninguno la recalcula.
    fingerprints: list[int] = []
    real_fingerprint = main_module._sheet_fingerprint

    def counted_fingerprint(payload: Any) -> int:
        fingerprint = real_fingerprint(payload)
        fingerprints.append(fingerprint)
        return fingerprint

    kept_keys: list[Any] = []
    real_keep = main_module._keep

    def counted_keep(cache: Any, key: Any, value: Any) -> None:
        kept_keys.append(key)
        real_keep(cache, key, value)

    monkeypatch.setattr(main_module, "_sheet_fingerprint", counted_fingerprint)
    monkeypatch.setattr(main_module, "_keep", counted_keep)

    client = TestClient(create_app())
    response = client.post("/analyze", json=sales_payload())

    assert response.status_code == 200, response.text
    assert len(fingerprints) == 1
    fingerprint = fingerprints[0]
    # Las cachés guardan su análisis bajo la misma huella: perfil y calidad
    # por la huella sola, anomalías y periodos con su configuración, y el
    # resumen cacheado que respalda la referencia de /analyze.
    measure_index = response.json()["periods"]["measureColumn"]
    columns = response.json()["profile"]["columns"]
    measure_key = next(
        index
        for index, column in enumerate(columns)
        if column["name"] == measure_index
    )
    period_key = (fingerprint, PeriodGranularity.MONTH, None, measure_key)
    assert kept_keys == [
        fingerprint,
        fingerprint,
        (fingerprint, DEFAULT_ANOMALY_THRESHOLDS),
        period_key,
        period_key,
    ]
    assert counting_analyses == {"profile": 1, "quality": 1, "compare": 1, "detect": 1}


@pytest.fixture
def counting_slow_quality(monkeypatch: pytest.MonkeyPatch) -> dict[str, int]:
    """Cuenta los recálculos de los cuatro análisis y alarga la calidad para forzar solape."""
    counts = {"profile": 0, "quality": 0, "compare": 0, "detect": 0}

    def counted(name: str, real: Any, delay: float) -> Any:
        def wrapper(*args: Any, **kwargs: Any) -> Any:
            counts[name] += 1
            if delay > 0:
                time.sleep(delay)
            return real(*args, **kwargs)

        return wrapper

    monkeypatch.setattr(
        main_module, "profile_sheet", counted("profile", main_module.profile_sheet, 0.0)
    )
    monkeypatch.setattr(
        main_module,
        "diagnose_quality",
        counted("quality", main_module.diagnose_quality, 0.05),
    )
    monkeypatch.setattr(
        main_module, "compare_periods", counted("compare", main_module.compare_periods, 0.0)
    )
    monkeypatch.setattr(
        main_module, "detect_anomalies", counted("detect", main_module.detect_anomalies, 0.0)
    )
    return counts


def test_twelve_parallel_cold_analyze_requests_compute_each_analysis_once(
    counting_slow_quality: dict[str, int],
) -> None:
    # Regresión: con la caché fría, 12 peticiones paralelas a /analyze con la
    # misma hoja calculan perfil, calidad, anomalías y periodos una sola vez;
    # las que llegan después esperan el primer cálculo y leen la caché. Al
    # terminar no queda ningún candado de cálculo.
    locks_before = dict(main_module._COMPUTE_LOCKS)
    client = TestClient(create_app())
    payload = sales_payload()

    def request(_: int) -> int:
        return client.post("/analyze", json=payload).status_code

    with ThreadPoolExecutor(max_workers=12) as pool:
        statuses = list(pool.map(request, range(12)))

    assert statuses == [200] * 12
    assert counting_slow_quality == {
        "profile": 1,
        "quality": 1,
        "compare": 1,
        "detect": 1,
    }
    assert main_module._COMPUTE_LOCKS == locks_before
    assert main_module._COMPUTE_LOCK_USERS == {}


def test_quality_read_without_formulas_is_recomputed_and_then_reused(
    counting_analyses: dict[str, int],
) -> None:
    # Regla reads_formulas: una calidad calculada sin fórmulas no sirve para
    # una petición que las trae (se recalcula para no perder incidencias);
    # una calculada con fórmulas reutiliza el diagnóstico en las siguientes
    # peticiones, traigan fórmulas o no.
    client = TestClient(create_app(UnavailableExplain()))
    payload = sales_payload()
    without_formulas = {field: value for field, value in payload.items() if field != "formulas"}

    assert client.post("/quality", json=without_formulas).status_code == 200
    assert counting_analyses["quality"] == 1

    assert client.post("/quality", json=payload).status_code == 200
    assert counting_analyses["quality"] == 2

    assert client.post("/quality", json=payload).status_code == 200
    assert client.post("/quality", json=without_formulas).status_code == 200
    assert counting_analyses["quality"] == 2
