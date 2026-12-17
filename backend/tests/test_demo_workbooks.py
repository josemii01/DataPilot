"""Libros de prueba y demo: forma acordada, problemas deliberados y recuentos.

Comprueba los dos libros versionados en la raíz con lo que el motor calcula
sobre el payload que envía el panel: una hoja leída de Excel lleva los valores
calculados (fechas como números de serie), el texto mostrado y las fórmulas.
"""

from __future__ import annotations

import re
from datetime import datetime
from functools import lru_cache
from pathlib import Path

from openpyxl import load_workbook
from openpyxl.utils import get_column_letter

from src.application.build_summary import build_summary
from src.application.compare_periods import compare_periods
from src.application.detect_anomalies import detect_anomalies
from src.application.diagnose_quality import diagnose_quality
from src.application.explain_results import explain_results
from src.application.profile_sheet import profile_sheet
from src.application.sheet_payload import SheetPayload
from src.domain.anomaly_rules import DEFAULT_ANOMALY_THRESHOLDS
from src.domain.explanation import ExplanationRequest, ExplanationUnavailable
from src.domain.period_comparison import PeriodGranularity
from src.infrastructure.pandas_column_statistics import PandasColumnStatistics
from src.infrastructure.pandas_date_text import PandasDateText

REPO_ROOT = Path(__file__).resolve().parents[2]
DEMO_BOOK = REPO_ROOT / "demo-datapilot.xlsx"
TEST_BOOK = REPO_ROOT / "hoja-prueba.xlsx"
EXCEL_TEMPORAL = REPO_ROOT / "~$hoja-prueba.xlsx"

SALES_COLUMNS = ("fecha", "producto", "provincia", "unidades", "facturación")

# Época de los números de serie de Excel: 1900-01-01 es el serial 2.
EXCEL_EPOCH = datetime(1899, 12, 30)

# El libro de pruebas lleva una fórmula de dos sumandos (=D2+D3). openpyxl
# devuelve su caché, que este libro no tiene; el panel de Excel sí lee el valor
# calculado, así que el payload lo resuelve con la misma aritmética.
_FORMULA_TWO_TERMS = re.compile(r"^=([A-Z]+[0-9]+)\+([A-Z]+[0-9]+)$")


def _number_text(value: float) -> str:
    """Número como lo muestra Excel con formato general."""
    if float(value).is_integer():
        return f"{value:.0f}"
    return f"{value:.15f}".rstrip("0").rstrip(".")


def _resolve_formulas(wb_sheet, plain: dict[str, object]) -> dict[str, float | None]:
    """Valor calculado de las fórmulas de dos sumandos del libro."""
    resolved: dict[str, float | None] = {}
    for row in wb_sheet.iter_rows():
        for cell in row:
            if not (isinstance(cell.value, str) and cell.value.startswith("=")):
                continue
            match = _FORMULA_TWO_TERMS.match(cell.value.replace(" ", ""))
            if match is None:
                resolved[cell.coordinate] = None
                continue
            try:
                resolved[cell.coordinate] = float(plain[match.group(1)]) + float(
                    plain[match.group(2)]
                )
            except (KeyError, TypeError):
                resolved[cell.coordinate] = None
    return resolved


@lru_cache(maxsize=None)
def workbook_payload(book_path: Path, sheet_name: str) -> SheetPayload:
    """Payload de siete campos de una hoja del libro, como lo envía el panel."""
    wb = load_workbook(book_path, data_only=True)
    wbf = load_workbook(book_path, data_only=False)
    ws, wsf = wb[sheet_name], wbf[sheet_name]
    rows = max(ws.max_row, wsf.max_row)
    columns = max(ws.max_column, wsf.max_column)
    plain = {
        cell.coordinate: cell.value
        for row in ws.iter_rows(min_row=1, max_row=rows, max_col=columns)
        for cell in row
    }
    resolved = _resolve_formulas(wsf, plain)
    values, text, formulas = [], [], []
    for row_index in range(1, rows + 1):
        value_row, text_row, formula_row = [], [], []
        for column_index in range(1, columns + 1):
            raw = ws.cell(row=row_index, column=column_index).value
            formula = wsf.cell(row=row_index, column=column_index).value
            is_formula = isinstance(formula, str) and formula.startswith("=")
            if is_formula:
                value = resolved.get(wsf.cell(row=row_index, column=column_index).coordinate)
            elif isinstance(raw, datetime):
                value = (raw - EXCEL_EPOCH).days
            else:
                value = raw
            value_row.append(value)
            if isinstance(raw, datetime) and not is_formula:
                text_row.append(f"{raw.day:02d}/{raw.month:02d}/{raw.year}")
            elif isinstance(value, (int, float)) and not isinstance(value, bool):
                text_row.append(_number_text(value))
            else:
                text_row.append("" if value is None else str(value))
            formula_row.append(formula if is_formula else "")
        values.append(tuple(value_row))
        text.append(tuple(text_row))
        formulas.append(tuple(formula_row))
    return SheetPayload(
        sheet_name=sheet_name,
        address=f"A1:{get_column_letter(columns)}{rows}",
        values=tuple(values),
        formulas=tuple(formulas),
        text=tuple(text),
        row_count=rows,
        column_count=columns,
        has_header=True,
    )


def test_demo_workbooks_have_expected_shape_and_deliberate_issues() -> None:
    assert TEST_BOOK.exists() and DEMO_BOOK.exists()
    # CB-05: el archivo temporal de Excel no se versiona.
    assert not EXCEL_TEMPORAL.exists()

    demo = load_workbook(DEMO_BOOK, data_only=True)
    test = load_workbook(TEST_BOOK, data_only=True)
    assert demo.sheetnames == ["Ventas", "Calidad"]
    assert test.sheetnames == ["Ventas", "Calidad", "Como probar"]

    demo_sheet = demo["Ventas"]
    test_sheet = test["Ventas"]
    assert demo_sheet["B2"].value != test_sheet["B2"].value
    assert demo_sheet["A2"].value != test_sheet["A2"].value
    assert isinstance(demo_sheet["A2"].value, datetime)
    assert (demo_sheet.max_row, demo_sheet.max_column) == (37, 5)
    assert tuple(cell.value for cell in demo_sheet[1]) == SALES_COLUMNS
    assert demo_sheet.max_row - 1 == 36

    # Atípicos deliberados del libro de demo: una cifra de facturación y dos
    # valores de unidades/facturación en la misma fila.
    assert demo_sheet["E28"].value == 4800
    assert demo_sheet["D35"].value == 120
    assert demo_sheet["E35"].value == 2100

    # La hoja Calidad del libro de demo concentra las incidencias deliberadas.
    demo_calidad = demo["Calidad"]
    assert (demo_calidad.max_row, demo_calidad.max_column) == (15, 5)
    assert demo_calidad["B8"].value is None
    assert demo_calidad["D9"].value is None
    assert demo_calidad["D10"].value == "8,5"
    assert demo_calidad["E11"].value == "#N/A"
    row_12 = [demo_calidad.cell(row=12, column=column).value for column in range(1, 6)]
    row_13 = [demo_calidad.cell(row=13, column=column).value for column in range(1, 6)]
    assert row_13 == row_12

    # El libro de pruebas conserva su catálogo: las dos anomalías y la fórmula.
    assert test_sheet["E12"].value == 999
    assert test_sheet["D13"].value == 500
    test_formulas = load_workbook(TEST_BOOK, data_only=False)
    assert test_formulas["Calidad"]["D11"].value == "=D2+D3"
    # La hoja Calidad lleva 10 filas de datos.
    assert test["Calidad"].max_row - 1 == 10


def test_catalog_counts_match_current_analysis() -> None:
    date_text = PandasDateText()

    # Libro de demo, hoja Ventas: sin incidencias y tres cifras atípicas.
    demo = workbook_payload(DEMO_BOOK, "Ventas")
    demo_quality = diagnose_quality(demo, date_text)
    assert dict(demo_quality.summary) == {
        "empty-cell": 0,
        "duplicate-row": 0,
        "excel-error": 0,
        "wrong-type": 0,
        "inconsistent-category": 0,
    }
    demo_anomalies = detect_anomalies(demo, DEFAULT_ANOMALY_THRESHOLDS, date_text)
    assert [
        (item.column, item.row, item.value, item.method)
        for item in demo_anomalies.anomalies
    ] == [
        ("facturación", 28, 4800.0, "iqr"),
        ("facturación", 28, 4800.0, "z-score"),
        ("facturación", 28, 4800.0, "modified-z-score"),
        ("facturación", 28, 4800.0, "moving-average"),
        ("unidades", 35, 120.0, "iqr"),
        ("unidades", 35, 120.0, "z-score"),
        ("unidades", 35, 120.0, "modified-z-score"),
        ("unidades", 35, 120.0, "moving-average"),
        ("facturación", 35, 2100.0, "iqr"),
        ("facturación", 35, 2100.0, "modified-z-score"),
        ("facturación", 35, 2100.0, "moving-average"),
    ]

    # Libro de demo, hoja Calidad: una incidencia de cada tipo y sin anomalías.
    demo_calidad = workbook_payload(DEMO_BOOK, "Calidad")
    demo_calidad_quality = diagnose_quality(demo_calidad, date_text)
    assert dict(demo_calidad_quality.summary) == {
        "empty-cell": 3,
        "duplicate-row": 1,
        "excel-error": 1,
        "wrong-type": 1,
        "inconsistent-category": 2,
    }
    demo_calidad_anomalies = detect_anomalies(
        demo_calidad, DEFAULT_ANOMALY_THRESHOLDS, date_text
    )
    assert demo_calidad_anomalies.anomalies == ()

    # Libro de pruebas, hoja Ventas: calidad limpia y las dos anomalías del
    # catálogo, señaladas por los cuatro métodos.
    ventas = workbook_payload(TEST_BOOK, "Ventas")
    ventas_quality = diagnose_quality(ventas, date_text)
    assert dict(ventas_quality.summary) == {
        "empty-cell": 0,
        "duplicate-row": 0,
        "excel-error": 0,
        "wrong-type": 0,
        "inconsistent-category": 0,
    }
    ventas_anomalies = detect_anomalies(ventas, DEFAULT_ANOMALY_THRESHOLDS, date_text)
    assert [
        (item.column, item.row, item.value, item.method)
        for item in ventas_anomalies.anomalies
    ] == [
        ("facturación", 12, 999.0, "iqr"),
        ("facturación", 12, 999.0, "z-score"),
        ("facturación", 12, 999.0, "modified-z-score"),
        ("facturación", 12, 999.0, "moving-average"),
        ("unidades", 13, 500.0, "iqr"),
        ("unidades", 13, 500.0, "z-score"),
        ("unidades", 13, 500.0, "modified-z-score"),
        ("unidades", 13, 500.0, "moving-average"),
    ]

    # Libro de pruebas, hoja Calidad: los recuentos del catálogo y la anomalía
    # de unidades de la fila 11 (13, resultado de la fórmula deliberada =D2+D3).
    calidad = workbook_payload(TEST_BOOK, "Calidad")
    calidad_quality = diagnose_quality(calidad, date_text)
    assert dict(calidad_quality.summary) == {
        "empty-cell": 6,
        "duplicate-row": 0,
        "excel-error": 1,
        "wrong-type": 1,
        "inconsistent-category": 2,
    }
    calidad_anomalies = detect_anomalies(calidad, DEFAULT_ANOMALY_THRESHOLDS, date_text)
    assert [
        (item.column, item.row, item.value, item.method)
        for item in calidad_anomalies.anomalies
    ] == [("unidades", 11, 13.0, "moving-average")]


class _NoModel:
    """Explicador sin modelo: el informe sale del resumen calculado."""

    def explain(self, request: ExplanationRequest):
        raise ExplanationUnavailable("sin modelo en la prueba")


def _report(payload: SheetPayload, date_text: PandasDateText):
    profile = profile_sheet(payload, date_text, PandasColumnStatistics())
    quality = diagnose_quality(payload, date_text)
    comparison = compare_periods(payload, PeriodGranularity.MONTH, None, date_text)
    anomalies = detect_anomalies(payload, DEFAULT_ANOMALY_THRESHOLDS, date_text)
    summary = build_summary(
        profile,
        quality,
        comparison,
        anomalies,
        payload.row_count,
        payload.has_header,
    )
    return profile, comparison, explain_results(summary, _NoModel())


def test_catalog_profile_periods_and_insights_match_current_analysis() -> None:
    date_text = PandasDateText()
    expected_columns = [
        ("fecha", "temporal"),
        ("producto", "categorical"),
        ("provincia", "categorical"),
        ("unidades", "numeric"),
        ("facturación", "numeric"),
    ]

    demo = workbook_payload(DEMO_BOOK, "Ventas")
    demo_profile, demo_periods, demo_report = _report(demo, date_text)
    assert [(column.name, column.column_type) for column in demo_profile.columns] == (
        expected_columns
    )
    dates, products, provinces, units, billing = demo_profile.columns
    assert (
        dates.temporal.min_date.isoformat(),
        dates.temporal.max_date.isoformat(),
    ) == ("2025-10-06", "2026-03-27")
    assert (products.unique_count, provinces.unique_count) == (4, 5)
    assert (units.numeric.minimum, units.numeric.maximum, units.numeric.total) == (
        7.0,
        120.0,
        493.0,
    )
    assert (
        billing.numeric.minimum,
        billing.numeric.maximum,
        billing.numeric.total,
    ) == (147.23, 4800.0, 14736.75)
    assert (demo_periods.date_column, demo_periods.measure_column) == (
        "fecha",
        "unidades",
    )
    demo_latest = demo_periods.comparisons[0]
    assert (
        demo_latest.current.period,
        demo_latest.current.value,
        demo_latest.current.rows,
    ) == ("2026-03", 185.0, 6)
    assert (
        demo_latest.previous.period,
        demo_latest.previous.value,
        demo_latest.previous.rows,
    ) == ("2026-02", 64.0, 6)
    assert (demo_latest.absolute_change, demo_latest.percentage_change) == (121.0, 189.06)
    assert [(item.evidence_ids, item.text) for item in demo_report.insights][:4] == [
        (("profile.column-3.mean",), "Media de unidades: 13.69."),
        (("profile.column-3.total",), "Suma de unidades en toda la hoja: 493."),
        (("profile.row-count",), "Filas de datos de la hoja: 36."),
        (("quality.empty-cell",), "Celdas vacías: 0."),
    ]
    assert (
        "periods.latest.percentage-change",
        "Variación porcentual del último periodo: 189.06.",
    ) in {
        (item.evidence_ids[0], item.text) for item in demo_report.insights
    }
    assert (
        "anomalies.count",
        "Anomalías potenciales: 11.",
    ) in {(item.evidence_ids[0], item.text) for item in demo_report.insights}

    demo_calidad = workbook_payload(DEMO_BOOK, "Calidad")
    demo_calidad_profile, demo_calidad_periods, demo_calidad_report = _report(
        demo_calidad, date_text
    )
    demo_dates, demo_products, demo_provinces, demo_units, demo_billing = (
        demo_calidad_profile.columns
    )
    assert (
        demo_dates.temporal.min_date.isoformat(),
        demo_dates.temporal.max_date.isoformat(),
    ) == ("2026-01-05", "2026-03-30")
    assert (demo_products.unique_count, demo_provinces.unique_count) == (4, 7)
    assert (
        demo_units.numeric.minimum,
        demo_units.numeric.maximum,
        demo_units.numeric.total,
    ) == (7.0, 10.0, 104.0)
    assert (
        demo_billing.numeric.minimum,
        demo_billing.numeric.maximum,
        demo_billing.numeric.total,
    ) == (147.0, 210.0, 2184.0)
    demo_calidad_latest = demo_calidad_periods.comparisons[0]
    assert (
        demo_calidad_latest.current.period,
        demo_calidad_latest.current.value,
        demo_calidad_latest.current.rows,
    ) == ("2026-03", 42.0, 5)
    assert (
        demo_calidad_latest.previous.period,
        demo_calidad_latest.previous.value,
        demo_calidad_latest.previous.rows,
    ) == ("2026-02", 28.0, 3)
    assert (demo_calidad_latest.absolute_change, demo_calidad_latest.percentage_change) == (
        14.0,
        50.0,
    )
    demo_calidad_insights = {
        (item.evidence_ids[0], item.text) for item in demo_calidad_report.insights
    }
    assert ("profile.column-3.mean", "Media de unidades: 8.67.") in demo_calidad_insights
    assert ("quality.empty-cell", "Celdas vacías: 3.") in demo_calidad_insights
    assert (
        "periods.latest.percentage-change",
        "Variación porcentual del último periodo: 50.",
    ) in demo_calidad_insights
    assert ("anomalies.count", "Anomalías potenciales: 0.") in demo_calidad_insights

    ventas = workbook_payload(TEST_BOOK, "Ventas")
    ventas_profile, ventas_periods, ventas_report = _report(ventas, date_text)
    assert [
        (column.name, column.column_type) for column in ventas_profile.columns
    ] == expected_columns
    dates, products, provinces, units, billing = ventas_profile.columns
    assert (
        dates.temporal.min_date.isoformat(),
        dates.temporal.max_date.isoformat(),
    ) == ("2026-01-03", "2026-03-28")
    assert (products.unique_count, provinces.unique_count) == (4, 4)
    assert (units.numeric.minimum, units.numeric.maximum, units.numeric.total) == (
        1.0,
        500.0,
        556.0,
    )
    assert (
        billing.numeric.minimum,
        billing.numeric.maximum,
        billing.numeric.total,
    ) == (15.0, 999.0, 2206.25)
    ventas_latest = ventas_periods.comparisons[0]
    assert (ventas_periods.date_column, ventas_periods.measure_column) == (
        "fecha",
        "unidades",
    )
    assert (
        ventas_latest.current.period,
        ventas_latest.current.value,
        ventas_latest.current.rows,
    ) == ("2026-03", 519.0, 5)
    assert (
        ventas_latest.previous.period,
        ventas_latest.previous.value,
        ventas_latest.previous.rows,
    ) == ("2026-02", 15.0, 3)
    assert (ventas_latest.absolute_change, ventas_latest.percentage_change) == (
        504.0,
        3360.0,
    )
    ventas_insights = {
        (item.evidence_ids[0], item.text) for item in ventas_report.insights
    }
    assert (
        "profile.column-3.mean",
        "Media de unidades: 46.33.",
    ) in ventas_insights
    assert ("quality.empty-cell", "Celdas vacías: 0.") in ventas_insights
    assert (
        "periods.latest.percentage-change",
        "Variación porcentual del último periodo: 3360.",
    ) in ventas_insights
    assert ("anomalies.count", "Anomalías potenciales: 8.") in ventas_insights

    calidad = workbook_payload(TEST_BOOK, "Calidad")
    calidad_profile, calidad_periods, calidad_report = _report(calidad, date_text)
    assert [
        (column.name, column.column_type) for column in calidad_profile.columns
    ] == expected_columns
    dates, products, provinces, units, billing = calidad_profile.columns
    assert (
        dates.temporal.min_date.isoformat(),
        dates.temporal.max_date.isoformat(),
    ) == ("2026-01-03", "2026-03-21")
    assert (products.unique_count, provinces.unique_count) == (4, 7)
    assert (units.numeric.minimum, units.numeric.maximum, units.numeric.total) == (
        2.0,
        13.0,
        44.0,
    )
    assert (
        billing.numeric.minimum,
        billing.numeric.maximum,
        billing.numeric.total,
    ) == (45.5, 200.0, 932.75)
    calidad_latest = calidad_periods.comparisons[0]
    assert (calidad_latest.current.period, calidad_latest.current.value) == (
        "2026-03",
        13.0,
    )
    assert (calidad_latest.previous.period, calidad_latest.previous.value) == (
        "2026-02",
        14.0,
    )
    assert (calidad_latest.absolute_change, calidad_latest.percentage_change) == (
        -1.0,
        -7.14,
    )
    calidad_insights = {
        (item.evidence_ids[0], item.text)
        for item in calidad_report.insights
    }
    assert (
        "profile.column-3.mean",
        "Media de unidades: 6.29.",
    ) in calidad_insights
    assert ("quality.empty-cell", "Celdas vacías: 6.") in calidad_insights
    assert (
        "periods.latest.percentage-change",
        "Variación porcentual del último periodo: -7.14.",
    ) in calidad_insights
    assert ("anomalies.count", "Anomalías potenciales: 1.") in calidad_insights
