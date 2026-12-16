"""Elige la columna medida para periodos con la misma heurística que el panel de gráficos."""

from __future__ import annotations

from typing import Sequence

from src.application.profile_sheet import ColumnProfile, SheetProfile

# Mismos rangos que BAR_MODERATE_* / findMeasureColumn en add-in recommendCharts.ts.
MEASURE_MODERATE_MIN = 2
MEASURE_MODERATE_MAX = 50


def choose_measure_column_index(
    columns: Sequence[ColumnProfile], exclude: int = -1
) -> int | None:
    """Numérica de cardinalidad moderada con menos valores únicos; si no hay, la primera numérica."""
    chosen: int | None = None
    chosen_unique = float("inf")
    for index, column in enumerate(columns):
        if index == exclude:
            continue
        if column.column_type != "numeric":
            continue
        unique = column.unique_count
        if unique < MEASURE_MODERATE_MIN or unique > MEASURE_MODERATE_MAX:
            continue
        if unique < chosen_unique:
            chosen = index
            chosen_unique = unique
    if chosen is not None:
        return chosen
    for index, column in enumerate(columns):
        if column.column_type == "numeric":
            return index
    return None


def resolve_measure_column_index(
    profile: SheetProfile,
    measure_column_index: int | None = None,
    measure_column_name: str | None = None,
) -> int | None:
    """Índice de medida pedido por nombre o índice, o la heurística por defecto."""
    if measure_column_name is not None:
        stripped = measure_column_name.strip()
        if stripped != "":
            for index, column in enumerate(profile.columns):
                if column.name == stripped and column.column_type == "numeric":
                    return index
    if measure_column_index is not None:
        if 0 <= measure_column_index < len(profile.columns):
            column = profile.columns[measure_column_index]
            if column.column_type == "numeric":
                return measure_column_index
        return None
    return choose_measure_column_index(profile.columns)
