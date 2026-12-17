"""Raíz de composición del motor Python de DataPilot.

Compone la configuración, los adaptadores de cálculo y las rutas del servicio.

HTTPS de desarrollo: el certificado ya confiado por Excel lo genera
`npx office-addin-dev-certs install` desde `add-in/` y queda en
`%USERPROFILE%\\.office-addin-dev-certs`. Arranque:

    uvicorn src.main:app --host 127.0.0.1 --port 8000 ^
        --ssl-keyfile "%USERPROFILE%\\.office-addin-dev-certs\\localhost.key" ^
        --ssl-certfile "%USERPROFILE%\\.office-addin-dev-certs\\localhost.crt"

Sin esas rutas uvicorn sirve HTTP; ninguna clave vive en el repositorio.
"""

from __future__ import annotations

import hashlib
import logging
import time
from collections import OrderedDict
from dataclasses import dataclass
from threading import Lock
from typing import Callable, TypeVar

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from src.application.answer_question import ChatAnswer, answer_question
from src.application.choose_measure_column import resolve_measure_column_index
from src.application.compare_periods import (
    SheetPeriodComparison,
    compare_periods,
)
from src.application.detect_anomalies import SheetAnomalies, detect_anomalies
from src.application.diagnose_quality import SheetQuality, diagnose_quality
from src.application.explain_results import InsightsReport, explain_results
from src.application.profile_sheet import SheetProfile, profile_sheet
from src.application.sheet_payload import SheetPayload
from src.application.summarize_sheet import summarize_sheet
from src.domain.anomaly_rules import AnomalyThresholds
from src.domain.explanation import (
    Explanation,
    ExplanationRequest,
    ExplanationUnavailable,
    Explain,
)
from src.domain.insight_summary import SOURCE_MODEL, InsightSummary
from src.domain.period_comparison import PeriodGranularity, PeriodIntervals
from src.infrastructure.ollama_explainer import OllamaExplainer
from src.infrastructure.pandas_column_statistics import PandasColumnStatistics
from src.infrastructure.pandas_date_text import PandasDateText
from src.presentation.analyze_router import create_analyze_router
from src.presentation.anomalies_router import create_anomalies_router
from src.presentation.chat_router import create_chat_router
from src.presentation.health_router import create_health_router
from src.presentation.insights_router import create_insights_router
from src.presentation.periods_router import create_periods_router
from src.presentation.profile_router import create_profile_router
from src.presentation.quality_router import create_quality_router
from src.shared.config import load_settings

logger = logging.getLogger(__name__)

# Resúmenes y análisis que se conservan de cada hoja: cuatro hojas activas
# caben sin retener la rejilla.
SUMMARY_CACHE_SIZE = 16

Key = TypeVar("Key")
Value = TypeVar("Value")

SummaryKey = tuple[int, PeriodGranularity, PeriodIntervals | None, int]

# Las rutas síncronas corren en hilos distintos: comprobar y mover una entrada,
# o insertar y desalojar, debe hacerse como una sola operación. El cálculo queda
# fuera del bloqueo para no frenar los análisis largos; cada clave tiene su
# propio candado de cálculo para que las peticiones sobre otras claves no se
# esperen entre sí.
_CACHE_LOCK = Lock()
# El candado se identifica por caché y clave: dos cachés distintas pueden
# compartir el mismo valor de clave (el resumen y la comparación usan la
# misma tupla) y no deben esperarse entre sí ni bloquearse en anidamiento.
_COMPUTE_LOCKS: dict[tuple[int, object], Lock] = {}
# Usuarios activos de cada candado para retirarlo cuando nadie lo espera ni lo
# usa; sin esto el diccionario crecería con cada clave única.
_COMPUTE_LOCK_USERS: dict[tuple[int, object], int] = {}


@dataclass(frozen=True)
class _CachedQuality:
    """Diagnóstico de calidad guardado y si su cálculo leyó las fórmulas."""

    quality: SheetQuality
    reads_formulas: bool


class _TrackedExplain:
    """Envuelve el explicador para saber si llamó al modelo y si tuvo respuesta.

    `responded` se marca cuando el adaptador obtiene texto del modelo, aunque
    después falle el parseo del JSON; `accepted` depende del caso de uso y se
    calcula fuera, según si la explicación publicada procede del modelo.
    """

    def __init__(self, explain: Explain) -> None:
        self._explain = explain
        self.called = False
        self.responded = False
        self.input_tokens: int | None = None
        self.output_tokens: int | None = None

    def explain(self, request: ExplanationRequest) -> Explanation:
        self.called = True
        try:
            explanation = self._explain.explain(request)
        except ExplanationUnavailable as error:
            if error.response_received:
                self.responded = True
            raise
        self.responded = True
        self.input_tokens = explanation.input_tokens
        self.output_tokens = explanation.output_tokens
        return explanation


def _log_request_metrics(
    *,
    endpoint: str,
    num_predict: int | None,
    started_at: float,
    tracked: _TrackedExplain,
    accepted: bool,
    fallback: bool,
    resolved: bool,
    fallback_reason: str | None = None,
    trace_endpoint: str | None = None,
    input_tokens: int | None = None,
    output_tokens: int | None = None,
) -> None:
    """Registra un evento local con los indicadores de una petición explicada."""
    duration_ms = (time.perf_counter() - started_at) * 1000.0
    reason_field = (
        f" fallback_reason={fallback_reason}"
        if fallback_reason is not None
        else ""
    )
    # Se emite en WARNING para que uvicorn muestre la métrica con su
    # configuración de logging por defecto, sin tocar el logging global.
    logger.warning(
        "metrica local endpoint=%s ollama_called=%s ollama_responded=%s "
        "explanation_accepted=%s num_predict=%s duration_ms=%.2f "
        "fallback=%s resolved=%s%s",
        endpoint,
        str(tracked.called).lower(),
        str(tracked.responded).lower(),
        str(accepted).lower(),
        num_predict if num_predict is not None else "sin-limite",
        duration_ms,
        str(fallback).lower(),
        str(resolved).lower(),
        reason_field,
    )
    if trace_endpoint is None:
        return
    # Envío local y best effort: si el escucha no está, la petición sigue
    # respondiendo igual. Solo van indicadores: ni filas ni texto de pregunta.
    try:
        httpx.post(
            trace_endpoint,
            json={
                "endpoint": endpoint,
                "ollama_called": tracked.called,
                "ollama_responded": tracked.responded,
                "explanation_accepted": accepted,
                "num_predict": num_predict,
                "duration_ms": round(duration_ms, 2),
                "fallback": fallback,
                "resolved": resolved,
                "fallback_reason": fallback_reason,
                "input_tokens": input_tokens,
                "output_tokens": output_tokens,
            },
            timeout=1.0,
        )
    except httpx.HTTPError:
        logger.debug("no se pudo enviar la traza local a %s", trace_endpoint)


def _sheet_fingerprint(payload: SheetPayload) -> int:
    """Huella de la rejilla: compara por hash y no guarda las filas en la caché.

    Deja fuera las fórmulas porque solo `/quality` las recibe: la hoja es la
    misma si coinciden nombre, dirección, valores, texto, dimensiones y la
    decisión de encabezado, y así el informe reutiliza el análisis que pidió
    el panel. `has_header` entra en la huella porque cambia los nombres de
    columna y el rango de filas de datos.
    """
    return hash(
        (
            payload.sheet_name,
            payload.address,
            payload.values,
            payload.text,
            payload.row_count,
            payload.column_count,
            payload.has_header,
        )
    )


def _summary_reference(key: SummaryKey) -> str:
    """Referencia opaca de un resumen cacheado: huella y configuración sin exponerlas.

    El token es un resumen SHA-256 de la huella de la rejilla, la granularidad y
    los intervalos, así que solo coincide con la clave exacta que lo creó.
    """
    fingerprint, granularity, intervals, measure_index = key
    if intervals is None:
        interval_key = ""
    else:
        interval_key = "|".join(
            (
                intervals.current_start.isoformat(),
                intervals.current_end.isoformat(),
                intervals.previous_start.isoformat(),
                intervals.previous_end.isoformat(),
            )
        )
    canonical = f"{fingerprint}:{granularity.value}:{interval_key}:{measure_index}"
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _keep(cache: OrderedDict[Key, Value], key: Key, value: Value) -> None:
    """Guarda el valor y desaloja la entrada más antigua al pasar del tope."""
    with _CACHE_LOCK:
        cache[key] = value
        if len(cache) > SUMMARY_CACHE_SIZE:
            cache.popitem(last=False)


def _reuse_or_compute(
    cache: OrderedDict[Key, Value], key: Key, compute: Callable[[], Value]
) -> Value:
    """Devuelve lo guardado para la clave y, si no está, lo calcula y lo guarda.

    El cálculo se serializa con un candado por clave: varias peticiones con la
    misma clave esperan al primer cálculo y leen la caché después, mientras que
    claves distintas se calculan en paralelo.
    """
    lock_key = (id(cache), key)
    with _CACHE_LOCK:
        if key in cache:
            cache.move_to_end(key)
            return cache[key]
        key_lock = _COMPUTE_LOCKS.get(lock_key)
        if key_lock is None:
            key_lock = Lock()
            _COMPUTE_LOCKS[lock_key] = key_lock
        _COMPUTE_LOCK_USERS[lock_key] = _COMPUTE_LOCK_USERS.get(lock_key, 0) + 1
    try:
        with key_lock:
            with _CACHE_LOCK:
                if key in cache:
                    cache.move_to_end(key)
                    return cache[key]
            value = compute()
            _keep(cache, key, value)
            return value
    finally:
        with _CACHE_LOCK:
            users = _COMPUTE_LOCK_USERS.get(lock_key, 0) - 1
            if users <= 0:
                _COMPUTE_LOCK_USERS.pop(lock_key, None)
                _COMPUTE_LOCKS.pop(lock_key, None)
            else:
                _COMPUTE_LOCK_USERS[lock_key] = users


def create_app(explainer: Explain | None = None) -> FastAPI:
    """Crea la aplicación y conecta configuración, adaptadores y rutas.

    Sin explicador propio se monta el adaptador del modelo local con la
    configuración; las pruebas pasan el suyo para no depender de Ollama.
    """
    settings = load_settings()
    date_text = PandasDateText()
    column_statistics = PandasColumnStatistics()

    # Análisis por huella de rejilla y configuración: las rutas del panel y el
    # informe comparten lo ya calculado, y la caché guarda hallazgos, no hojas.
    profiles: OrderedDict[int, SheetProfile] = OrderedDict()
    qualities: OrderedDict[int, _CachedQuality] = OrderedDict()
    comparisons: OrderedDict[SummaryKey, SheetPeriodComparison] = OrderedDict()
    anomalies: OrderedDict[tuple[int, AnomalyThresholds], SheetAnomalies] = OrderedDict()
    summaries: OrderedDict[SummaryKey, InsightSummary] = OrderedDict()

    def profile(payload: SheetPayload, fingerprint: int | None = None) -> SheetProfile:
        key = _sheet_fingerprint(payload) if fingerprint is None else fingerprint
        return _reuse_or_compute(
            profiles,
            key,
            lambda: profile_sheet(payload, date_text, column_statistics),
        )

    def quality(payload: SheetPayload, fingerprint: int | None = None) -> SheetQuality:
        """Reutiliza la calidad ya diagnosticada si no aporta menos información.

        El panel solo manda las fórmulas a `/quality`, así que una petición sin
        ellas reutiliza el diagnóstico completo; con fórmulas y sin ese
        diagnóstico previo se calcula de nuevo para no perder incidencias.
        """
        key = _sheet_fingerprint(payload) if fingerprint is None else fingerprint
        reads_formulas = bool(payload.formulas)
        lock_key = (id(qualities), key)
        with _CACHE_LOCK:
            cached = qualities.get(key)
            if cached is not None and (cached.reads_formulas or not reads_formulas):
                qualities.move_to_end(key)
                return cached.quality
            key_lock = _COMPUTE_LOCKS.get(lock_key)
            if key_lock is None:
                key_lock = Lock()
                _COMPUTE_LOCKS[lock_key] = key_lock
            _COMPUTE_LOCK_USERS[lock_key] = _COMPUTE_LOCK_USERS.get(lock_key, 0) + 1
        try:
            with key_lock:
                with _CACHE_LOCK:
                    cached = qualities.get(key)
                    if cached is not None and (cached.reads_formulas or not reads_formulas):
                        qualities.move_to_end(key)
                        return cached.quality
                diagnosed = diagnose_quality(payload, date_text)
                _keep(qualities, key, _CachedQuality(diagnosed, reads_formulas))
                return diagnosed
        finally:
            with _CACHE_LOCK:
                users = _COMPUTE_LOCK_USERS.get(lock_key, 0) - 1
                if users <= 0:
                    _COMPUTE_LOCK_USERS.pop(lock_key, None)
                    _COMPUTE_LOCKS.pop(lock_key, None)
                else:
                    _COMPUTE_LOCK_USERS[lock_key] = users

    def _measure_cache_index(measure_column_index: int | None) -> int:
        return -1 if measure_column_index is None else measure_column_index

    def _resolve_measure(
        payload: SheetPayload,
        fingerprint: int,
        measure_column_index: int | None,
        measure_column_name: str | None,
    ) -> int | None:
        return resolve_measure_column_index(
            profile(payload, fingerprint),
            measure_column_index,
            measure_column_name,
        )

    def compare(
        payload: SheetPayload,
        granularity: PeriodGranularity,
        intervals: PeriodIntervals | None,
        fingerprint: int | None = None,
        measure_column_index: int | None = None,
        measure_column_name: str | None = None,
        resolved_measure_index: int | None = None,
    ) -> SheetPeriodComparison:
        key = _sheet_fingerprint(payload) if fingerprint is None else fingerprint
        measure = (
            resolved_measure_index
            if resolved_measure_index is not None
            else _resolve_measure(payload, key, measure_column_index, measure_column_name)
        )
        cache_key = (key, granularity, intervals, _measure_cache_index(measure))
        return _reuse_or_compute(
            comparisons,
            cache_key,
            lambda: compare_periods(
                payload, granularity, intervals, date_text, measure_column_index=measure
            ),
        )

    def detect(
        payload: SheetPayload,
        thresholds: AnomalyThresholds,
        fingerprint: int | None = None,
    ) -> SheetAnomalies:
        key = _sheet_fingerprint(payload) if fingerprint is None else fingerprint
        return _reuse_or_compute(
            anomalies,
            (key, thresholds),
            lambda: detect_anomalies(payload, thresholds, date_text),
        )

    local_explainer = (
        explainer
        if explainer is not None
        else OllamaExplainer(
            settings.ollama_model,
            settings.ollama_base_url,
            json_format=settings.ollama_json_format,
            num_predict=settings.ollama_num_predict,
            think=settings.ollama_think,
            timeout_seconds=settings.ollama_timeout_seconds,
            max_concurrent=settings.ollama_max_concurrent,
        )
    )

    # Resumen por huella de rejilla y configuración: la caché guarda resúmenes,
    # no hojas, y un acierto no compara la rejilla celda a celda.
    def summarize(
        payload: SheetPayload,
        granularity: PeriodGranularity,
        intervals: PeriodIntervals | None,
        fingerprint: int | None = None,
        measure_column_index: int | None = None,
        measure_column_name: str | None = None,
        resolved_measure_index: int | None = None,
    ) -> InsightSummary:
        """Resume una vez por huella de rejilla y configuración; el resumen no tiene filas.

        Los cuatro análisis llegan conectados a la caché, así que el resumen
        reutiliza lo que el panel ya pidió para la misma hoja. La huella puede
        venir ya calculada por el llamador para no repetir el hash de la rejilla.
        """
        key = _sheet_fingerprint(payload) if fingerprint is None else fingerprint
        measure = (
            resolved_measure_index
            if resolved_measure_index is not None
            else _resolve_measure(payload, key, measure_column_index, measure_column_name)
        )
        cache_key = (key, granularity, intervals, _measure_cache_index(measure))
        return _reuse_or_compute(
            summaries,
            cache_key,
            lambda: summarize_sheet(
                payload,
                granularity,
                intervals,
                lambda sheet: profile(sheet, key),
                lambda sheet: quality(sheet, key),
                lambda sheet, requested, requested_intervals: compare(
                    sheet,
                    requested,
                    requested_intervals,
                    key,
                    resolved_measure_index=measure,
                ),
                lambda sheet, thresholds: detect(sheet, thresholds, key),
            ),
        )

    def summary_reference(
        payload: SheetPayload,
        granularity: PeriodGranularity,
        intervals: PeriodIntervals | None,
        fingerprint: int | None = None,
        measure_column_index: int | None = None,
        measure_column_name: str | None = None,
        resolved_measure_index: int | None = None,
    ) -> str:
        """Cachea el resumen de la hoja y devuelve la referencia que lo resuelve."""
        key = _sheet_fingerprint(payload) if fingerprint is None else fingerprint
        measure = (
            resolved_measure_index
            if resolved_measure_index is not None
            else _resolve_measure(payload, key, measure_column_index, measure_column_name)
        )
        cache_key = (key, granularity, intervals, _measure_cache_index(measure))
        summarize(
            payload,
            granularity,
            intervals,
            key,
            resolved_measure_index=measure,
        )
        return _summary_reference(cache_key)

    def resolve_summary(reference: str) -> InsightSummary | None:
        """Busca el resumen cuya referencia coincide; una referencia caducada no resuelve."""
        with _CACHE_LOCK:
            for key, summary in summaries.items():
                if _summary_reference(key) == reference:
                    summaries.move_to_end(key)
                    return summary
        return None

    def explain_cached(reference: str) -> InsightsReport | None:
        """Redacta el informe sobre el resumen cacheado al que apunta la referencia."""
        started_at = time.perf_counter()
        tracked = _TrackedExplain(local_explainer)
        report: InsightsReport | None = None
        try:
            summary = resolve_summary(reference)
            if summary is not None:
                report = explain_results(summary, tracked)
            return report
        finally:
            _log_request_metrics(
                endpoint="/insights",
                num_predict=settings.ollama_num_predict,
                started_at=started_at,
                tracked=tracked,
                accepted=report is not None and report.source == SOURCE_MODEL,
                fallback=report is not None and report.source != SOURCE_MODEL,
                resolved=report is not None,
                trace_endpoint=settings.trace_endpoint,
                input_tokens=tracked.input_tokens,
                output_tokens=tracked.output_tokens,
            )

    def answer_cached(
        reference: str,
        question: str,
        previous_evidence_id: str | None,
        truncated: bool,
    ) -> ChatAnswer | None:
        """Responde con el resumen cacheado al que apunta la referencia."""
        started_at = time.perf_counter()
        tracked = _TrackedExplain(local_explainer)
        answer: ChatAnswer | None = None
        try:
            summary = resolve_summary(reference)
            if summary is not None:
                answer = answer_question(
                    summary,
                    question,
                    tracked,
                    previous_evidence_id,
                    truncated,
                )
            return answer
        finally:
            _log_request_metrics(
                endpoint="/chat",
                num_predict=settings.ollama_num_predict,
                started_at=started_at,
                tracked=tracked,
                accepted=answer is not None and answer.source == SOURCE_MODEL,
                fallback=answer is not None and answer.source != SOURCE_MODEL,
                resolved=answer is not None,
                fallback_reason=answer.fallback_reason if answer is not None else None,
                trace_endpoint=settings.trace_endpoint,
                input_tokens=tracked.input_tokens,
                output_tokens=tracked.output_tokens,
            )

    app = FastAPI(title="DataPilot")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_methods=["POST"],
        allow_headers=["Content-Type"],
    )
    app.include_router(
        create_analyze_router(
            profile,
            quality,
            detect,
            compare,
            lambda payload: _sheet_fingerprint(payload),
            summary_reference,
        )
    )
    app.include_router(create_profile_router(profile))
    app.include_router(create_quality_router(quality))
    app.include_router(
        create_periods_router(
            compare,
            summary_reference,
            lambda payload: _sheet_fingerprint(payload),
            profile,
        )
    )
    app.include_router(create_anomalies_router(detect))
    app.include_router(create_insights_router(explain_cached))
    app.include_router(create_chat_router(answer_cached))
    # La ruta de salud no recibe payload: solo confirma que el motor responde.
    app.include_router(create_health_router())
    return app


app = create_app()
