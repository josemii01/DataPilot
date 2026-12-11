"""Reglas puras del diagnóstico de calidad de la hoja.

Cinco reglas sobre los valores ya leídos: celda vacía, fila duplicada, error de
Excel, tipo incorrecto y categoría inconsistente. Las funciones no tienen
estado: el mismo payload produce siempre las mismas incidencias.
"""

from __future__ import annotations

import re
import unicodedata
from typing import Sequence

from src.domain.column_type import is_empty_cell

# Catálogo compartido: el router HTTP deriva su Literal de esta tupla y el
# add-in mantiene el mismo orden e ids en src/shared/sheetQuality.ts.
QUALITY_ISSUE_TYPES = (
    "empty-cell",
    "duplicate-row",
    "excel-error",
    "wrong-type",
    "inconsistent-category",
)

EXCEL_ERROR_LITERALS = ("#N/A", "#VALUE!", "#DIV/0!", "#NAME?", "#REF!", "#NULL!", "#NUM!")

LABEL_ALIASES = {"C REAL": "CIUDAD REAL"}

_NUMBER_PATTERN = re.compile(r"[+-]?[0-9]+(?:[.,][0-9]+)?")


def is_excel_error(cell: object) -> bool:
    """La celda es un literal de error de Excel, sin distinguir caja ni espacios."""
    if not isinstance(cell, str):
        return False
    return cell.strip().upper() in EXCEL_ERROR_LITERALS


def text_represents_number(text: str) -> bool:
    """El texto representa un número: signo opcional, dígitos y un separador decimal."""
    value = text.strip()
    if value == "":
        return False
    return _NUMBER_PATTERN.fullmatch(value) is not None


def normalize_label(label: str) -> str:
    """Etiqueta en mayúsculas, sin acentos ni puntuación y con espacios colapsados."""
    upper = unicodedata.normalize("NFD", label.upper())
    without_accents = "".join(
        character for character in upper if unicodedata.category(character) != "Mn"
    )
    without_punctuation = "".join(
        " " if unicodedata.category(character).startswith("P") else character
        for character in without_accents
    )
    return " ".join(without_punctuation.split())


def category_key(label: str) -> str:
    """Etiqueta canónica de una categoría: normalizada y con los alias fijos resueltos."""
    normalized = normalize_label(label)
    return LABEL_ALIASES.get(normalized, normalized)


def rows_are_equal(left: Sequence[object], right: Sequence[object]) -> bool:
    """Dos filas son iguales si coinciden celda a celda, con los vacíos como uno solo.

    Se mantiene como regla pura de comparación; la detección de duplicados del
    caso de uso no la usa: indexa las filas con `comparable_cell` en un dict.
    """
    length = max(len(left), len(right))
    return all(
        comparable_cell(left, index) == comparable_cell(right, index)
        for index in range(length)
    )


def comparable_cell(row: Sequence[object], index: int) -> object:
    """Celda comparable: vacíos como None y booleanos marcados para no igualarlos a 1 y 0."""
    if index >= len(row):
        return None
    value = row[index]
    if is_empty_cell(value):
        return None
    if isinstance(value, bool):
        return (True, value)
    return (False, value)
