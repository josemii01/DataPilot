"""Caso de uso: detectar anomalías potenciales de la hoja."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from src.application.detect_anomalies import (
    PotentialAnomaly,
    SheetAnomalies,
    detect_anomalies,
)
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
        has_header=payload["hasHeader"],
    )


def make_payload(
    values: list[list[object]],
    text: list[list[object]] | None = None,
    has_header: bool = True,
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
        has_header=has_header,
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


def finding_of(result: SheetAnomalies, method: str) -> PotentialAnomaly:
    """El hallazgo único de un método en el resultado."""
    matches = [anomaly for anomaly in result.anomalies if anomaly.method == method]
    assert len(matches) == 1
    return matches[0]


def test_the_known_outlier_is_flagged_by_the_four_methods() -> None:
    result = detect(payload_of(anomalies_payload()))

    assert result.sheet_name == "Ventas"
    assert result.address == "A1:C13"
    assert len(result.anomalies) == 4
    assert [anomaly.method for anomaly in result.anomalies] == METHODS
    for anomaly in result.anomalies:
        assert anomaly.column == "unidades"
        assert anomaly.column_index == 2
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


def test_the_iqr_reason_names_the_two_bounds_of_the_known_outlier() -> None:
    result = detect(payload_of(anomalies_payload()))
    anomaly = finding_of(result, "iqr")

    assert anomaly.row == 13
    assert "El valor 500 se aleja 490 de la mediana 10" in anomaly.reason
    assert "con factor 1.50;" in anomaly.reason
    assert "la desviación absoluta media de reserva de 74.86" in anomaly.reason
    assert "los límites son -102.29 y 122.29." in anomaly.reason


def test_the_iqr_reason_names_two_different_concrete_bounds() -> None:
    payload = make_payload([["unidades"]] + [[value] for value in range(1, 11)] + [[100]])

    result = detect(payload)
    anomaly = finding_of(result, "iqr")

    assert anomaly.row == 12
    assert "los límites son -4 y 16." in anomaly.reason


def test_the_z_score_reason_gives_the_real_number_of_deviations() -> None:
    result = detect(payload_of(anomalies_payload()))
    anomaly = finding_of(result, "z-score")

    assert (
        "El valor 500 se aleja 449.17 de la media 50.83, 3.32 desviaciones típicas poblacionales"
        in anomaly.reason
    )
    assert "más del umbral de 3." in anomaly.reason


def test_the_modified_z_score_reason_names_the_scale_and_its_origin() -> None:
    # CB-05: el MAD de la columna es cero y el motivo nombra la reserva.
    result = detect(payload_of(anomalies_payload()))
    anomaly = finding_of(result, "modified-z-score")

    assert "la desviación absoluta media de reserva de 74.86" in anomaly.reason
    assert "El valor 500 se aleja 490 de la mediana 10" in anomaly.reason
    assert "el factor 0.6745 del score modificado" in anomaly.reason
    assert "supera el umbral de 3 veces" in anomaly.reason


def test_the_modified_z_score_reason_names_the_median_absolute_deviation() -> None:
    payload = make_payload([["unidades"]] + [[value] for value in range(1, 11)] + [[100]])

    result = detect(payload)
    anomaly = finding_of(result, "modified-z-score")

    assert "la desviación absoluta mediana de 3" in anomaly.reason


def test_the_moving_average_reason_gives_the_threshold_in_deviations(
    sales_sheet_payload: dict[str, Any],
) -> None:
    result = detect(payload_of(sales_sheet_payload))
    anomaly = finding_of(result, "moving-average")

    assert (
        "El valor 9 se aleja 5.67 de la media móvil 3.33 de la ventana de 3 valores"
        in anomaly.reason
    )
    assert "más del umbral de 3 desviaciones típicas poblacionales." in anomaly.reason


def test_the_moving_average_reason_says_the_window_has_no_dispersion() -> None:
    # CB-04: ventana constante; la redacción de esta rama la fija la spec.
    payload = make_payload([["unidades"], [5], [5], [5], [7]])

    result = detect(payload)
    anomaly = finding_of(result, "moving-average")

    assert anomaly.reason == (
        "El valor 7 se aleja 2 de la media móvil 5 de la ventana de 3 valores: "
        "la ventana no tiene dispersión, así que cualquier diferencia se señala."
    )


def test_the_reason_paints_a_millions_figure_without_scientific_notation() -> None:
    payload = make_payload([["unidades"]] + [[10]] * 11 + [[1234567]])

    result = detect(payload)
    anomaly = finding_of(result, "iqr")

    assert anomaly.value == 1234567
    assert anomaly.deviation == pytest.approx(1234557)
    assert "El valor 1234567 se aleja 1234557 de la mediana 10" in anomaly.reason
    assert all("e+" not in other.reason and "e-" not in other.reason for other in result.anomalies)


def test_the_reason_paints_small_figures_without_scientific_notation() -> None:
    payload = make_payload(
        [["unidades"]] + [[0.01]] * 11 + [[0.00001]],
        [["unidades"]] + [["0.01"]] * 11 + [["0.00001"]],
    )

    result = detect(payload)
    anomaly = finding_of(result, "iqr")

    assert anomaly.value == pytest.approx(0.00001)
    assert "El valor 0.00001 se aleja 0.01 de la mediana 0.01" in anomaly.reason
    assert all("e-" not in other.reason and "e+" not in other.reason for other in result.anomalies)


def test_the_reason_caps_the_decimals_of_a_negligible_figure() -> None:
    # CB-05: la cifra no llega ni al tope de decimales; se pinta el tope, plano.
    payload = make_payload([["unidades"]] + [[0.01]] * 11 + [[1e-17]])

    result = detect(payload)
    anomaly = finding_of(result, "iqr")

    assert "El valor 0.000000000000000 se aleja" in anomaly.reason
    assert all("e-" not in other.reason and "e+" not in other.reason for other in result.anomalies)


def test_the_degenerate_iqr_widens_the_bounds_with_the_reserve() -> None:
    # CB-01: once 10, un 10.05 y un 10.35; con IQR cero la reserva (≈0.0521,
    # pintada con los dos decimales que ya la distinguen) deja los límites en
    # ≈9.92 y 10.08: el 10.05 dentro y el 10.35 señalado.
    payload = make_payload([["unidades"]] + [[10]] * 11 + [[10.05], [10.35]])

    result = detect(payload)
    iqr = [anomaly for anomaly in result.anomalies if anomaly.method == "iqr"]

    assert len(iqr) == 1
    assert iqr[0].row == 14
    assert iqr[0].value == pytest.approx(10.35)
    assert "El valor 10.35 se aleja 0.35 de la mediana 10" in iqr[0].reason
    assert (
        "el rango intercuartílico es cero, así que los límites se ensanchan con "
        "la desviación absoluta media de reserva de 0.05: los límites son 9.92 y 10.08."
    ) in iqr[0].reason


def test_a_greater_factor_retires_the_degenerate_iqr_finding() -> None:
    # CB-01: el factor mínimo que retira al 10.35 es 0.35 / 0.0521 ≈ 6.722; con
    # 6.72 el límite queda en 10.34992 y el 10.35 sigue señalado, así que el
    # factor mayor que lo retira es 6.73.
    payload = make_payload([["unidades"]] + [[10]] * 11 + [[10.05], [10.35]])

    result = detect(payload, AnomalyThresholds(iqr_factor=6.73))
    iqr = [anomaly for anomaly in result.anomalies if anomaly.method == "iqr"]

    assert iqr == []


def test_a_column_of_equal_values_gives_no_findings() -> None:
    # CB-02: con IQR y reserva ambos cero (todos iguales), la regla no señala
    # nada, y tampoco las demás: sin escala o sin diferencia no hay hallazgo.
    payload = make_payload([["unidades"]] + [[10]] * 12)

    assert detect(payload).anomalies == ()


def test_without_header_names_columns_by_position_and_includes_the_first_row() -> None:
    payload = make_payload([[500]] + [[10]] * 12, has_header=False)

    result = detect(payload)

    assert result.anomalies
    assert all(anomaly.column == "Columna 1" for anomaly in result.anomalies)
    # Sin encabezado la posición de la columna sigue existiendo: el índice
    # identifica la columna aunque el nombre sea el genérico por posición.
    assert all(anomaly.column_index == 0 for anomaly in result.anomalies)
    assert {anomaly.row for anomaly in result.anomalies} == {1}
    assert all(anomaly.value == 500 for anomaly in result.anomalies)
