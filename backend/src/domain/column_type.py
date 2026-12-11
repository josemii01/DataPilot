"""Reglas de tipo de una columna.

Una celda con datos es temporal si su valor es numérico y su texto se lee como
fecha; numérica si su valor es numérico; categórica en el resto. El tipo de la
columna es el mayoritario entre sus celdas con datos; un empate o una columna
sin datos dan categórica.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from enum import Enum
from typing import Protocol, Sequence

from src.domain.excel_serial_date import excel_serial_to_date


class ColumnType(Enum):
    """Tipo de una columna ya perfilada."""

    NUMERIC = "numeric"
    CATEGORICAL = "categorical"
    TEMPORAL = "temporal"


class DateTextParser(Protocol):
    """Puerto de lectura de fechas: texto a fecha o nada."""

    def parse(self, text: str) -> date | None:
        """Devuelve la fecha que representa el texto, o nada si no la representa."""
        ...


@dataclass(frozen=True)
class ClassifiedCell:
    """Celda con datos, ya clasificada, con el valor que usan las estadísticas."""

    column_type: ColumnType
    number: float | None = None
    moment: date | None = None
    label: str = ""


def is_empty_cell(value: object) -> bool:
    """Una celda vacía es un valor nulo o una cadena vacía."""
    if value is None:
        return True
    if isinstance(value, str):
        return value.strip() == ""
    return False


def is_numeric_cell(value: object) -> bool:
    """Un valor numérico de Excel; los booleanos no cuentan como números."""
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def classify_cell(value: object, text: str | None, date_text: DateTextParser) -> ClassifiedCell | None:
    """Clasifica una celda; devuelve nada cuando la celda está vacía."""
    if is_empty_cell(value):
        return None
    if is_numeric_cell(value):
        if isinstance(text, str) and text.strip() != "" and date_text.parse(text) is not None:
            serial_date = excel_serial_to_date(float(value))
            if serial_date is not None:
                return ClassifiedCell(ColumnType.TEMPORAL, moment=serial_date)
        return ClassifiedCell(ColumnType.NUMERIC, number=float(value))
    return ClassifiedCell(ColumnType.CATEGORICAL, label=_cell_label(value, text))


def column_type_of(cells: Sequence[ClassifiedCell | None]) -> ColumnType:
    """Tipo mayoritario de la columna; empate o columna sin datos dan categórica."""
    counts: dict[ColumnType, int] = {}
    for cell in cells:
        if cell is None:
            continue
        counts[cell.column_type] = counts.get(cell.column_type, 0) + 1
    if not counts:
        return ColumnType.CATEGORICAL
    winner_count = max(counts.values())
    winners = [column_type for column_type, count in counts.items() if count == winner_count]
    if len(winners) > 1:
        return ColumnType.CATEGORICAL
    return winners[0]


def _cell_label(value: object, text: str | None) -> str:
    if isinstance(text, str) and text.strip() != "":
        return text
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    return str(value)
