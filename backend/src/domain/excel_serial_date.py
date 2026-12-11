"""Seriales de fecha de Excel.

Excel cuenta los días desde la época 1899-12-30, que absorbe el 29 de febrero
de 1900, inexistente en el calendario. Los seriales anteriores a 61
(1900-03-01) quedan fuera del cálculo temporal.
"""

from __future__ import annotations

import math
from datetime import date, timedelta

EXCEL_EPOCH = date(1899, 12, 30)
FIRST_TEMPORAL_SERIAL = 61


def excel_serial_to_date(serial: float) -> date | None:
    """Devuelve la fecha del serial o nada si cae fuera del rango temporal."""
    if not math.isfinite(serial):
        return None
    whole_days = int(serial)
    if whole_days < FIRST_TEMPORAL_SERIAL:
        return None
    try:
        return EXCEL_EPOCH + timedelta(days=whole_days)
    except OverflowError:
        return None
