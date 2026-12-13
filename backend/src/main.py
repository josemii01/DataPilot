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

from functools import lru_cache

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from src.application.answer_question import ChatAnswer, answer_question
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
from src.domain.explanation import Explain
from src.domain.insight_summary import InsightSummary
from src.domain.period_comparison import PeriodGranularity, PeriodIntervals
from src.infrastructure.ollama_explainer import OllamaExplainer
from src.infrastructure.pandas_column_statistics import PandasColumnStatistics
from src.infrastructure.pandas_date_text import PandasDateText
from src.presentation.anomalies_router import create_anomalies_router
from src.presentation.chat_router import create_chat_router
from src.presentation.insights_router import create_insights_router
from src.presentation.periods_router import create_periods_router
from src.presentation.profile_router import create_profile_router
from src.presentation.quality_router import create_quality_router
from src.shared.config import load_settings


def create_app(explainer: Explain | None = None) -> FastAPI:
    """Crea la aplicación y conecta configuración, adaptadores y rutas.

    Sin explicador propio se monta el adaptador del modelo local con la
    configuración; las pruebas pasan el suyo para no depender de Ollama.
    """
    settings = load_settings()
    date_text = PandasDateText()
    column_statistics = PandasColumnStatistics()

    def profile(payload: SheetPayload) -> SheetProfile:
        return profile_sheet(payload, date_text, column_statistics)

    def quality(payload: SheetPayload) -> SheetQuality:
        return diagnose_quality(payload, date_text)

    def compare(
        payload: SheetPayload,
        granularity: PeriodGranularity,
        intervals: PeriodIntervals | None,
    ) -> SheetPeriodComparison:
        return compare_periods(payload, granularity, intervals, date_text)

    def detect(
        payload: SheetPayload, thresholds: AnomalyThresholds
    ) -> SheetAnomalies:
        return detect_anomalies(payload, thresholds, date_text)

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
        )
    )

    @lru_cache(maxsize=8)
    def summarize(
        payload: SheetPayload,
        granularity: PeriodGranularity,
        intervals: PeriodIntervals | None,
    ) -> InsightSummary:
        """Resume una vez por hoja y configuración; el resumen no tiene filas."""
        return summarize_sheet(
            payload, granularity, intervals, profile, quality, compare, detect
        )

    def explain(
        payload: SheetPayload,
        granularity: PeriodGranularity,
        intervals: PeriodIntervals | None,
    ) -> InsightsReport:
        return explain_results(
            summarize(payload, granularity, intervals), local_explainer
        )

    def chat(
        payload: SheetPayload,
        question: str,
        granularity: PeriodGranularity,
        intervals: PeriodIntervals | None,
    ) -> ChatAnswer:
        return answer_question(
            summarize(payload, granularity, intervals), question, local_explainer
        )

    app = FastAPI(title="DataPilot")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_methods=["POST"],
        allow_headers=["Content-Type"],
    )
    app.include_router(create_profile_router(profile))
    app.include_router(create_quality_router(quality))
    app.include_router(create_periods_router(compare))
    app.include_router(create_anomalies_router(detect))
    app.include_router(create_insights_router(explain))
    app.include_router(create_chat_router(chat))
    return app


app = create_app()
