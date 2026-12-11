"""Lectura del texto de fecha con Pandas.

Acepta ISO y los formatos con barra o guion en orden día primero, que es el
del producto. Un texto ilegible no devuelve fecha.
"""

from __future__ import annotations

from datetime import date

import pandas as pd

DATE_FORMATS = (
    "%Y-%m-%d",
    "%Y-%m-%d %H:%M:%S",
    "%d/%m/%Y",
    "%d-%m-%Y",
    "%d/%m/%Y %H:%M:%S",
)


class PandasDateText:
    """Implementa el puerto DateTextParser con Pandas."""

    def parse(self, text: str) -> date | None:
        """Fecha que representa el texto, o nada si ningún formato la lee."""
        value = text.strip()
        if value == "":
            return None
        for pattern in DATE_FORMATS:
            moment = pd.to_datetime(value, format=pattern, errors="coerce")
            if pd.notna(moment):
                return moment.date()
        return None
