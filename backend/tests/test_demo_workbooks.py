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

from src.application.detect_anomalies import detect_anomalies
from src.application.diagnose_quality import diagnose_quality
from src.application.sheet_payload import SheetPayload
from src.domain.anomaly_rules import DEFAULT_ANOMALY_THRESHOLDS
from src.infrastructure.pandas_date_text import PandasDateText

REPO_ROOT = Path(__file__).resolve().parents[2]
DEMO_BOOK = REPO_ROOT / "demo-ventas.xlsx"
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
    assert demo.sheetnames == ["Ventas"]
    assert test.sheetnames == ["Ventas", "Calidad", "Como probar"]

    demo_sheet = demo["Ventas"]
    test_sheet = test["Ventas"]
    # Los dos libros son distintos y usan los campos acordados.
    assert demo_sheet["B2"].value != test_sheet["B2"].value
    assert demo_sheet["A2"].value != test_sheet["A2"].value
    assert isinstance(demo_sheet["A2"].value, datetime)
    for sheet in (demo_sheet, test_sheet):
        assert (sheet.max_row, sheet.max_column) == (13, 5)
        assert tuple(cell.value for cell in sheet[1]) == SALES_COLUMNS
        assert sheet.max_row - 1 == 12

    # Los problemas deliberados del libro de demo, uno por tipo.
    assert demo_sheet["C7"].value is None
    assert demo_sheet["D8"].value == "4,5"
    assert demo_sheet["C10"].value == "#N/A"
    assert demo_sheet["C6"].value == "Sevilla" and demo_sheet["C8"].value == "SEVILLA"
    row_11 = [demo_sheet.cell(row=11, column=column).value for column in range(1, 6)]
    row_12 = [demo_sheet.cell(row=12, column=column).value for column in range(1, 6)]
    assert row_12 == row_11
    assert demo_sheet["E13"].value == 5000

    # El libro de pruebas conserva su catálogo: las dos anomalías y la fórmula.
    assert test_sheet["E12"].value == 999
    assert test_sheet["D13"].value == 500
    test_formulas = load_workbook(TEST_BOOK, data_only=False)
    assert test_formulas["Calidad"]["D11"].value == "=D2+D3"
    # La hoja Calidad lleva 10 filas de datos.
    assert test["Calidad"].max_row - 1 == 10


def test_catalog_counts_match_current_analysis() -> None:
    date_text = PandasDateText()

    # Libro de demo: una incidencia de cada tipo y el atípico de la fila 13.
    demo = workbook_payload(DEMO_BOOK, "Ventas")
    demo_quality = diagnose_quality(demo, date_text)
    assert dict(demo_quality.summary) == {
        "empty-cell": 1,
        "duplicate-row": 1,
        "excel-error": 1,
        "wrong-type": 1,
        "inconsistent-category": 1,
    }
    demo_anomalies = detect_anomalies(demo, DEFAULT_ANOMALY_THRESHOLDS, date_text)
    assert [
        (item.column, item.row, item.value, item.method)
        for item in demo_anomalies.anomalies
    ] == [
        ("facturación", 13, 5000.0, "iqr"),
        ("facturación", 13, 5000.0, "z-score"),
        ("facturación", 13, 5000.0, "modified-z-score"),
        ("facturación", 13, 5000.0, "moving-average"),
    ]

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
