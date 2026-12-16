"""Plantilla compartida: la misma forma para el modelo y el respaldo."""

from src.domain.insight_summary import Evidence
from src.domain.response_template import (
    format_answer,
    format_model_answer,
    format_without_figure,
)


def _evidence() -> Evidence:
    return Evidence(
        id="quality.empty-cell",
        source="quality",
        label="Celdas vacías",
        value="0",
        number=0,
    )


def test_con_figura_la_respuesta_sigue_la_plantilla() -> None:
    assert format_answer("Ventas", (_evidence(),)) == (
        "Celdas vacías: 0. Fuente: calidad del resumen calculado de Ventas."
    )


def test_la_frase_del_modelo_recibe_la_misma_plantilla() -> None:
    assert format_model_answer("Ventas", "Hay 0 celdas vacías.", "calidad") == (
        "Hay 0 celdas vacías. Fuente: calidad del resumen calculado de Ventas."
    )


def test_sin_figura_lista_las_cifras_disponibles() -> None:
    assert format_without_figure("Ventas", "Celdas vacías (0)") == (
        "Sin cifra determinista en Ventas. Cifras disponibles: Celdas vacías (0)."
    )


def test_sin_figura_y_sin_titulares_no_deja_lista_vacia() -> None:
    assert format_without_figure("Ventas", "") == (
        "Sin cifra determinista en Ventas. El resumen calculado no tiene titulares."
    )
