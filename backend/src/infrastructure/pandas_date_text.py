"""Lectura del texto de fecha del portador de infraestructura.

Acepta ISO y los formatos con barra o guion en orden día primero, que es el
del producto. Un texto ilegible no devuelve fecha. El nombre de la clase se
conserva por compatibilidad, pero el parseo usa ``datetime.strptime``: llamar a
``pd.to_datetime`` por celda era el coste dominante al perfilar hojas grandes.
"""

from __future__ import annotations

from datetime import date, datetime

DATE_FORMATS = (
    "%Y-%m-%d",
    "%Y-%m-%d %H:%M:%S",
    "%d/%m/%Y",
    "%d-%m-%Y",
    "%d/%m/%Y %H:%M:%S",
)


class PandasDateText:
    """Implementa el puerto DateTextParser con la biblioteca estándar."""

    def parse(self, text: str) -> date | None:
        """Fecha que representa el texto, o nada si ningún formato la lee."""
        value = text.strip()
        # Descarte barato: una fecha empieza por dígito.
        if not value or not value[0].isdigit():
            return None
        for pattern in DATE_FORMATS:
            try:
                return datetime.strptime(value, pattern).date()
            except ValueError:
                continue
        return None
