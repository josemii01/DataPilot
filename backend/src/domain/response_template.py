"""Plantilla única de las respuestas del chat.

El modelo y el respaldo determinista escriben la misma forma: la cifra con su
etiqueta, la fuente y la hoja. No se añaden cifras ni causas: las pautas de
datos calculados siguen mandando.
"""

from __future__ import annotations

from src.domain.insight_summary import Evidence, evidence_text

SOURCE_LABELS = {
    "profile": "perfil",
    "quality": "calidad",
    "periods": "periodos",
    "anomalies": "anomalías",
}

ANSWER_TEMPLATE = "{figure}. Fuente: {source} del resumen calculado de {sheet}."
WITHOUT_FIGURE_TEMPLATE = "Sin cifra determinista en {sheet}. {detail}"
DETAIL_WITH_FIGURES = "Cifras disponibles: {listing}."
DETAIL_WITHOUT_FIGURES = "El resumen calculado no tiene titulares."


def figure_text(evidence: Evidence) -> str:
    """Etiqueta y valor exactos de una evidencia, sin nada inventado."""
    return f"{evidence.label}: {evidence_text(evidence)}"


def format_answer(sheet: str, figures: tuple[Evidence, ...] | list[Evidence]) -> str:
    """Una o varias cifras con la forma que debe usar también el modelo."""
    items = "; ".join(figure_text(figure) for figure in figures)
    labels: list[str] = []
    for figure in figures:
        label = SOURCE_LABELS.get(figure.source, figure.source)
        if label not in labels:
            labels.append(label)
    if len(labels) == 1:
        sources = labels[0]
    else:
        sources = f"{', '.join(labels[:-1])} y {labels[-1]}"
    return ANSWER_TEMPLATE.format(figure=items, source=sources, sheet=sheet)


def format_without_figure(sheet: str, listing: str) -> str:
    """Respuesta sin cifra determinista, con las cifras que sí están disponibles."""
    detail = (
        DETAIL_WITH_FIGURES.format(listing=listing)
        if listing
        else DETAIL_WITHOUT_FIGURES
    )
    return WITHOUT_FIGURE_TEMPLATE.format(sheet=sheet, detail=detail)


__all__ = [
    "ANSWER_TEMPLATE",
    "WITHOUT_FIGURE_TEMPLATE",
    "format_answer",
    "format_without_figure",
    "figure_text",
]
