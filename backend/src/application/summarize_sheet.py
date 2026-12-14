"""Caso de uso: resumir la hoja para el informe y el chat.

Ejecuta los cuatro análisis deterministas y entrega solo el resumen. La
granularidad de la comparación de periodos llega de la petición HTTP, para que
el informe y el chat coincidan con la sección de periodos del panel. Ni el
informe ni el chat vuelven a leer las filas de la hoja.
"""

from __future__ import annotations

from typing import Callable

from src.application.build_summary import build_summary
from src.application.compare_periods import ComparePeriods
from src.application.detect_anomalies import DetectAnomalies
from src.application.diagnose_quality import DiagnoseQuality
from src.application.profile_sheet import ProfileSheet
from src.application.sheet_payload import SheetPayload
from src.domain.anomaly_rules import DEFAULT_ANOMALY_THRESHOLDS
from src.domain.insight_summary import InsightSummary
from src.domain.period_comparison import PeriodGranularity, PeriodIntervals

SummarizeSheet = Callable[
    [SheetPayload, PeriodGranularity, PeriodIntervals | None], InsightSummary
]


def summarize_sheet(
    payload: SheetPayload,
    granularity: PeriodGranularity,
    intervals: PeriodIntervals | None,
    profile: ProfileSheet,
    quality: DiagnoseQuality,
    compare: ComparePeriods,
    detect: DetectAnomalies,
) -> InsightSummary:
    """Compone el resumen de la hoja con los análisis ya conectados."""
    return build_summary(
        profile(payload),
        quality(payload),
        compare(payload, granularity, intervals),
        detect(payload, DEFAULT_ANOMALY_THRESHOLDS),
        payload.row_count,
        payload.has_header,
    )
