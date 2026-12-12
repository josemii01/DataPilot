"""Caso de uso: detectar anomalías potenciales de la hoja."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from src.application.detect_anomalies import SheetAnomalies, detect_anomalies
from src.application.diagnose_quality import diagnose_quality
from src.application.sheet_payload import SheetPayload
from src.domain.anomaly_rules import (
    ANOMALY_METHODS,
    DEFAULT_ANOMALY_THRESHOLDS,
    AnomalyThresholds,
)
from src.infrastructure.pandas_date_text import PandasDateText

FIXTURES_PATH = Path(__file__).parent / "fixtures"

METHODS = list(ANOMALY_METHODS)


def payload_of(payload: dict[str, Any]) -> SheetPayload:
    """Payload de siete campos convertido en el modelo del caso de uso."""
    return SheetPayload(
        sheet_name=payload["sheetName"],
        address=payload["address"],
        values=tuple(tuple(row) for row in payload["values"]),
        formulas=tuple(tuple(row) for row in payload["formulas"]),
        text=tuple(tuple(str(cell) for cell in row) for row in payload["text"]),
        row_count=payload["rowCount"],
        column_count=payload["columnCount"],
    )


def make_payload(
    values: list[list[object]], text: list[list[object]] | None = None
) -> SheetPayload:
    """Payload de siete campos con las rejillas derivadas de values."""
    if text is None:
        text = [["" if cell is None else str(cell) for cell in row] for row in values]
    return SheetPayload(
        sheet_name="Hoja",
        address="A1",
        values=tuple(tuple(row) for row in values),
        formulas=tuple(tuple("" for _ in row) for row in values),
        text=tuple(tuple(str(cell) for cell in row) for row in text),
        row_count=len(values),
        column_count=len(values[0]) if values else 0,
    )


def detect(
    payload: SheetPayload, thresholds: AnomalyThresholds | None = None
) -> SheetAnomalies:
    return detect_anomalies(
        payload, thresholds or DEFAULT_ANOMALY_THRESHOLDS, PandasDateText()
    )


def anomalies_payload() -> dict[str, Any]:
    fixture = FIXTURES_PATH / "sales_anomalies.json"
    return json.loads(fixture.read_text(encoding="utf-8"))


def test_the_known_outlier_is_flagged_by_the_four_methods() -> None:
    result = detect(payload_of(anomalies_payload()))

    assert result.sheet_name == "Ventas"
    assert result.address == "A1:C13"
    assert len(result.anomalies) == 4
    assert [anomaly.method for anomaly in result.anomalies] == METHODS
    for anomaly in result.anomalies:
        assert anomaly.column == "unidades"
        assert anomaly.row == 13
        assert anomaly.value == 500
        assert "500" in anomaly.reason
    mean = (11 * 10 + 500) / 12
    assert result.anomalies[0].deviation == pytest.approx(490)
    assert result.anomalies[1].deviation == pytest.approx(500 - mean)
    assert result.anomalies[2].deviation == pytest.approx(490)
    assert result.anomalies[3].deviation == pytest.approx(490)


def test_an_outlier_is_not_a_quality_issue() -> None:
    payload = payload_of(anomalies_payload())

    quality = diagnose_quality(payload, PandasDateText())
    anomalies = detect(payload)

    assert not any(
        issue.column == "unidades" and issue.row == 13 for issue in quality.issues
    )
    assert any(anomaly.row == 13 for anomaly in anomalies.anomalies)


def test_a_sheet_without_numeric_columns_has_no_anomalies() -> None:
    payload = make_payload(
        values=[["fecha", "producto"], [46025, "Teclado"], [46032, "Ratón"]],
        text=[
            ["fecha", "producto"],
            ["03/01/2026", "Teclado"],
            ["10/01/2026", "Ratón"],
        ],
    )

    assert detect(payload).anomalies == ()


def test_a_sheet_with_only_a_header_has_no_anomalies() -> None:
    assert detect(make_payload([["unidades"]])).anomalies == ()


def test_non_numeric_cells_do_not_join_the_analysis() -> None:
    # Texto, vacía, booleano y error de Excel en la columna numérica: fuera de la secuencia.
    payload = make_payload(
        values=[
            ["producto", "unidades"],
            ["Teclado", 10],
            ["Ratón", "n/d"],
            ["Teclado", None],
            ["Ratón", True],
            ["Teclado", "#N/A"],
            ["Monitor", 10],
            ["Monitor", 10],
            ["Monitor", 10],
            ["Monitor", 10],
            ["Monitor", 10],
            ["Monitor", 10],
            ["Monitor", 10],
            ["Monitor", 10],
            ["Monitor", 10],
            ["Portátil", 500],
        ]
    )

    result = detect(payload)

    assert [anomaly.row for anomaly in result.anomalies] == [16, 16, 16, 16]
    assert [anomaly.method for anomaly in result.anomalies] == METHODS
    for anomaly in result.anomalies:
        assert anomaly.column == "unidades"
        assert anomaly.value == 500
    # La mediana sigue en 10: las celdas no numéricas no alteran las referencias.
    assert result.anomalies[0].deviation == pytest.approx(490)


def test_the_sales_sheet_only_flags_the_moving_average_jump(
    sales_sheet_payload: dict[str, Any],
) -> None:
    result = detect(payload_of(sales_sheet_payload))

    assert len(result.anomalies) == 1
    finding = result.anomalies[0]
    assert finding.method == "moving-average"
    assert finding.column == "unidades"
    assert finding.row == 7
    assert finding.value == 9
    assert finding.deviation == pytest.approx(17 / 3)


def test_a_higher_z_score_threshold_drops_the_z_finding() -> None:
    result = detect(
        payload_of(anomalies_payload()),
        AnomalyThresholds(z_score_threshold=5.0),
    )

    assert [anomaly.method for anomaly in result.anomalies] == [
        "iqr",
        "modified-z-score",
        "moving-average",
    ]
    assert all(anomaly.row == 13 for anomaly in result.anomalies)


def test_a_temporal_cell_does_not_join_the_sequence() -> None:
    # Un serial de fecha con su texto en la columna numérica queda fuera de la secuencia.
    payload = make_payload(
        values=[
            ["unidades"],
            [10],
            [10],
            [10],
            [10],
            [10],
            [46025],
            [10],
            [10],
            [10],
            [10],
            [10],
            [500],
        ],
        text=[
            ["unidades"],
            ["10"],
            ["10"],
            ["10"],
            ["10"],
            ["10"],
            ["03/01/2026"],
            ["10"],
            ["10"],
            ["10"],
            ["10"],
            ["10"],
            ["500"],
        ],
    )

    result = detect(payload)

    assert [anomaly.row for anomaly in result.anomalies] == [13, 13, 13, 13]
    assert all(anomaly.value == 500 for anomaly in result.anomalies)
    assert not any(anomaly.row == 7 for anomaly in result.anomalies)
    assert result.anomalies[0].deviation == pytest.approx(490)


def test_findings_are_ordered_by_row_then_column_then_catalog() -> None:
    # La beta señala en la fila 2 y la alfa en la 13: manda la fila sobre la columna.
    payload = make_payload(
        values=[["alfa", "beta"]]
        + [[10, 500] if row == 2 else [10, 10] for row in range(2, 13)]
        + [[500, 10]]
    )

    result = detect(payload)

    assert [
        (anomaly.row, anomaly.column, anomaly.method) for anomaly in result.anomalies
    ] == [
        (2, "beta", "iqr"),
        (2, "beta", "z-score"),
        (2, "beta", "modified-z-score"),
        (13, "alfa", "iqr"),
        (13, "alfa", "z-score"),
        (13, "alfa", "modified-z-score"),
        (13, "alfa", "moving-average"),
    ]


def test_findings_of_the_same_row_follow_the_column_order() -> None:
    payload = make_payload(
        values=[["alfa", "beta"]] + [[10, 10]] * 11 + [[500, 500]]
    )

    result = detect(payload)

    assert [
        (anomaly.column, anomaly.method) for anomaly in result.anomalies
    ] == [
        ("alfa", "iqr"),
        ("alfa", "z-score"),
        ("alfa", "modified-z-score"),
        ("alfa", "moving-average"),
        ("beta", "iqr"),
        ("beta", "z-score"),
        ("beta", "modified-z-score"),
        ("beta", "moving-average"),
    ]


def test_a_column_without_a_header_reports_an_empty_name() -> None:
    payload = make_payload(
        values=[["Producto", None]]
        + [["Teclado", 10]] * 11
        + [["Portátil", 500]],
        text=[["Producto", ""]]
        + [["Teclado", "10"]] * 11
        + [["Portátil", "500"]],
    )

    result = detect(payload)

    assert result.anomalies
    assert all(anomaly.column == "" for anomaly in result.anomalies)
    assert all(anomaly.row == 13 for anomaly in result.anomalies)


def test_the_same_payload_produces_the_same_findings() -> None:
    payload = payload_of(anomalies_payload())

    assert detect(payload) == detect(payload)
