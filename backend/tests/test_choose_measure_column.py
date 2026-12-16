"""Heurística de columna medida alineada con el panel de gráficos."""

from __future__ import annotations

from src.application.choose_measure_column import choose_measure_column_index
from src.application.profile_sheet import ColumnProfile


def _numeric(name: str, unique_count: int) -> ColumnProfile:
    return ColumnProfile(
        name=name,
        column_type="numeric",
        unique_count=unique_count,
        unique_sample=(),
    )


def test_prefers_moderate_cardinality_over_identifiers() -> None:
    columns = (
        _numeric("id", 100),
        _numeric("unidades", 6),
    )

    assert choose_measure_column_index(columns) == 1


def test_resolves_explicit_index() -> None:
    from src.application.profile_sheet import SheetProfile

    profile = SheetProfile(
        sheet_name="Hoja",
        address="A1:B3",
        columns=(_numeric("id", 10), _numeric("unidades", 5)),
    )
    from src.application.choose_measure_column import resolve_measure_column_index

    assert resolve_measure_column_index(profile, measure_column_index=1) == 1