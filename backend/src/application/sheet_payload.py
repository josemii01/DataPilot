"""Payload de siete campos con la hoja activa.

Modelo pasivo que comparten los casos de uso de perfilado y de diagnóstico de
calidad: no tiene reglas ni comportamiento, solo la forma que entrega el
add-in tras leer la hoja.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class SheetPayload:
    """Payload de siete campos con la hoja activa."""

    sheet_name: str
    address: str
    values: tuple[tuple[object, ...], ...]
    formulas: tuple[tuple[str, ...], ...]
    text: tuple[tuple[str, ...], ...]
    row_count: int
    column_count: int
    has_header: bool
