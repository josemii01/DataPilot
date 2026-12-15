"""Fixtures compartidas: hoja de ventas y cliente del router."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from src.application.build_summary import build_summary
from src.application.compare_periods import compare_periods
from src.application.detect_anomalies import detect_anomalies
from src.application.diagnose_quality import diagnose_quality
from src.application.profile_sheet import profile_sheet
from src.domain.anomaly_rules import DEFAULT_ANOMALY_THRESHOLDS
from src.domain.explanation import Explanation, ExplanationRequest, ExplanationUnavailable
from src.domain.insight_summary import InsightSummary
from src.domain.period_comparison import PeriodGranularity
from src.infrastructure.pandas_column_statistics import PandasColumnStatistics
from src.infrastructure.pandas_date_text import PandasDateText
from src.main import create_app

FIXTURES_PATH = Path(__file__).parent / "fixtures"

SALES_HEADER = ["fecha", "producto", "provincia", "unidades", "facturación"]

SALES_VALUES = [
    [46025, "Teclado", "Madrid", 3, 45.5],
    [46032, "Ratón", "Barcelona", 10, 200.0],
    [46039, "Teclado", "Madrid", 4, 60.0],
    [46060, "Monitor", "Valencia", 5, 150.25],
    [46067, "Teclado", "Madrid", 1, 15.0],
    [46108, "Portátil", "Barcelona", 9, 180.5],
]

SALES_TEXT = [
    ["03/01/2026", "Teclado", "Madrid", "3", "45.5"],
    ["10/01/2026", "Ratón", "Barcelona", "10", "200"],
    ["17/01/2026", "Teclado", "Madrid", "4", "60"],
    ["07/02/2026", "Monitor", "Valencia", "5", "150.25"],
    ["14/02/2026", "Teclado", "Madrid", "1", "15"],
    ["27/03/2026", "Portátil", "Barcelona", "9", "180.5"],
]


def sales_payload() -> dict[str, Any]:
    """Payload de siete campos de una hoja de ventas con fila de encabezado."""
    values = [SALES_HEADER] + SALES_VALUES
    text = [SALES_HEADER] + SALES_TEXT
    return {
        "sheetName": "Ventas",
        "address": "A1:E7",
        "values": values,
        "formulas": [["" for _ in row] for row in values],
        "text": text,
        "rowCount": len(values),
        "columnCount": len(SALES_HEADER),
        "hasHeader": True,
    }


@pytest.fixture
def sales_sheet_payload() -> dict[str, Any]:
    return sales_payload()


@pytest.fixture
def profile_client() -> TestClient:
    return TestClient(create_app())


@pytest.fixture
def sales_quality_payload() -> dict[str, Any]:
    """Hoja de ventas de la fixture con una incidencia de cada regla de calidad."""
    fixture = FIXTURES_PATH / "sales_quality.json"
    return json.loads(fixture.read_text(encoding="utf-8"))


@pytest.fixture
def quality_client() -> TestClient:
    return TestClient(create_app())


@pytest.fixture
def periods_client() -> TestClient:
    return TestClient(create_app())


class UnavailableExplain:
    """Puerto de explicación de pruebas: siempre sin modelo."""

    def explain(self, request: ExplanationRequest) -> Explanation:
        raise ExplanationUnavailable("stub de pruebas: sin modelo")


@pytest.fixture
def insights_client() -> TestClient:
    # El modelo local no participa en las pruebas HTTP: el respaldo del
    # resumen es determinista y no depende de que Ollama esté arrancado.
    return TestClient(create_app(UnavailableExplain()))


def make_summary(
    payload: dict[str, Any], granularity: PeriodGranularity = PeriodGranularity.MONTH
) -> InsightSummary:
    """Resumen real de una hoja, calculado con los adaptadores del motor."""
    from src.application.sheet_payload import SheetPayload

    sheet = SheetPayload(
        sheet_name=payload["sheetName"],
        address=payload["address"],
        values=tuple(tuple(row) for row in payload["values"]),
        formulas=tuple(tuple(row) for row in payload["formulas"]),
        text=tuple(tuple(row) for row in payload["text"]),
        row_count=payload["rowCount"],
        column_count=payload["columnCount"],
        has_header=payload["hasHeader"],
    )
    date_text = PandasDateText()
    return build_summary(
        profile_sheet(sheet, date_text, PandasColumnStatistics()),
        diagnose_quality(sheet, date_text),
        compare_periods(sheet, granularity, None, date_text),
        detect_anomalies(sheet, DEFAULT_ANOMALY_THRESHOLDS, date_text),
        sheet.row_count,
        sheet.has_header,
    )


@pytest.fixture
def sales_summary(sales_sheet_payload: dict[str, Any]) -> InsightSummary:
    return make_summary(sales_sheet_payload)


class RecordingExplain:
    """Puerto de explicación de pruebas: devuelve una salida o falla."""

    def __init__(
        self,
        explanation: Explanation | None = None,
        error: ExplanationUnavailable | None = None,
    ) -> None:
        self.explanation = explanation
        self.error = error
        self.requests: list[ExplanationRequest] = []

    def explain(self, request: ExplanationRequest) -> Explanation:
        self.requests.append(request)
        if self.error is not None:
            raise self.error
        if self.explanation is None:
            return Explanation()
        return self.explanation

