"""Nombres de columna, recuento de únicos y muestra del perfil.

La primera fila del payload nombra las columnas cuando la hoja tiene
encabezado; sin encabezado las columnas se nombran por su posición («Columna
1», «Columna 2»...). La muestra de únicos guarda hasta 20 valores en orden de
primera aparición.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Hashable, Sequence

UNIQUE_SAMPLE_LIMIT = 20
EMPTY_COLUMN_NAME = ""


@dataclass(frozen=True)
class UniqueSample:
    """Recuento de valores únicos y los primeros de ellos."""

    count: int
    sample: tuple[object, ...]


def column_names(
    text_row: Sequence[object] | None,
    values_row: Sequence[object] | None,
    column_count: int,
) -> tuple[str, ...]:
    """Nombre de cada columna a partir de la primera fila.

    Sin fila de encabezado (ambas filas nulas) cada columna se nombra por su
    posición; una fila de encabezado vacía deja los nombres vacíos.
    """
    if text_row is None and values_row is None:
        return tuple(f"Columna {index + 1}" for index in range(column_count))
    return tuple(_column_name(text_row, values_row, index) for index in range(column_count))


def unique_values(values: Sequence[Hashable], limit: int = UNIQUE_SAMPLE_LIMIT) -> UniqueSample:
    """Recuenta valores únicos y guarda los primeros en orden de aparición."""
    seen: dict[Hashable, None] = {}
    for value in values:
        if value not in seen:
            seen[value] = None
    return UniqueSample(len(seen), tuple(seen)[:limit])


def cell_at(row: Sequence[object] | None, index: int) -> object:
    """Celda de la fila en esa posición, o nada si la fila no llega tan lejos."""
    if row is None or index >= len(row):
        return None
    return row[index]


def _column_name(text_row: Sequence[object] | None, values_row: Sequence[object] | None, index: int) -> str:
    text = cell_at(text_row, index)
    if isinstance(text, str) and text.strip() != "":
        return text
    value = cell_at(values_row, index)
    if value is None:
        return EMPTY_COLUMN_NAME
    if isinstance(value, str):
        return value if value.strip() != "" else EMPTY_COLUMN_NAME
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    return str(value)
