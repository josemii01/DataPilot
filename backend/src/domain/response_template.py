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


def sources_label(figures: tuple[Evidence, ...] | list[Evidence]) -> str:
    """Fuente o fuentes de las evidencias, con nombres legibles."""
    labels: list[str] = []
    for figure in figures:
        label = SOURCE_LABELS.get(figure.source, figure.source)
        if label not in labels:
            labels.append(label)
    if len(labels) == 1:
        return labels[0]
    return f"{', '.join(labels[:-1])} y {labels[-1]}"


def format_answer(sheet: str, figures: tuple[Evidence, ...] | list[Evidence]) -> str:
    """Una o varias cifras con la forma que debe usar también el modelo."""
    items = "; ".join(figure_text(figure) for figure in figures)
    return ANSWER_TEMPLATE.format(
        figure=items, source=sources_label(figures), sheet=sheet
    )


def format_model_answer(sheet: str, text: str, source: str) -> str:
    """Dar la plantilla a una frase del modelo ya validada, sin tocar su cifra."""
    clean = text.strip()
    if clean.endswith("."):
        clean = clean[:-1]
    return ANSWER_TEMPLATE.format(figure=clean, source=source, sheet=sheet)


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
    "format_model_answer",
    "format_without_figure",
    "figure_text",
    "sources_label",
]
