"""Chat: la cifra la elige el motor y el modelo solo la explica."""

from __future__ import annotations

import pytest

from src.application.answer_question import (
    FALLBACK_REASON_DRAFT_REJECTED,
    FALLBACK_REASON_MODEL_UNAVAILABLE,
    FALLBACK_REASON_WITHOUT_FIGURE,
    answer_question,
)
from src.domain.explanation import Explanation, ExplanationUnavailable
from src.domain.insight_summary import (
    SOURCE_MODEL,
    SOURCE_SUMMARY,
    SOURCE_SUMMARY_WITHOUT_FIGURE,
    InsightSummary,
    find_evidence,
)
from tests.conftest import RecordingExplain

EMPTY_CELLS_QUESTION = "¿Cuántas celdas vacías hay?"


def test_the_answer_uses_the_deterministic_figure(sales_summary: InsightSummary) -> None:
    explainer = RecordingExplain(Explanation(text="Hay 0 celdas vacías."))

    answer = answer_question(sales_summary, EMPTY_CELLS_QUESTION, explainer)

    assert answer.source == SOURCE_MODEL
    assert answer.question == EMPTY_CELLS_QUESTION
    assert answer.answer == (
        "Hay 0 celdas vacías. Fuente: calidad del resumen calculado de Ventas."
    )
    assert [figure.id for figure in answer.figures] == ["quality.empty-cell"]

    request = explainer.requests[0]
    assert request.kind == "chat"
    assert request.question == EMPTY_CELLS_QUESTION
    assert request.summary is sales_summary
    assert request.figure == find_evidence(sales_summary, "quality.empty-cell")


def test_a_question_asking_for_two_statistics_gets_both_calculated_evidences(
    sales_summary: InsightSummary,
) -> None:
    explainer = RecordingExplain(Explanation(text="La media es 5,33 y la mediana es 4,50."))

    answer = answer_question(sales_summary, "¿Cuál es la media de unidades y la mediana?", explainer)

    assert explainer.requests == []
    assert "Media de unidades: 5.33" in answer.answer
    assert "Mediana de unidades: 4.50" in answer.answer
    assert [figure.id for figure in answer.figures] == [
        "profile.column-3.mean",
        "profile.column-3.median",
    ]
    assert answer.source == SOURCE_SUMMARY


def test_a_statistic_over_two_columns_gets_both_calculated_evidences(
    sales_summary: InsightSummary,
) -> None:
    explainer = RecordingExplain(Explanation(text="La media de unidades es 5,33."))

    answer = answer_question(
        sales_summary,
        "¿Cuál es la media de unidades y de facturación?",
        explainer,
    )

    assert explainer.requests == []
    assert "Media de unidades: 5.33" in answer.answer
    assert "Media de facturación: 108.54" in answer.answer
    assert [figure.id for figure in answer.figures] == [
        "profile.column-3.mean",
        "profile.column-4.mean",
    ]
    assert answer.source == SOURCE_SUMMARY


def test_the_chat_rejects_a_variation_with_the_direction_inverted(
    sales_summary: InsightSummary,
) -> None:
    answer = answer_question(
        sales_summary,
        "¿Cuál es la variación porcentual?",
        RecordingExplain(Explanation(text="Las ventas bajaron un 50 %.")),
    )

    assert answer.source == SOURCE_SUMMARY
    assert "Variación porcentual del último periodo: 50." in answer.answer


def test_the_fallback_lists_the_available_sheet_totals(
    sales_summary: InsightSummary,
) -> None:
    answer = answer_question(
        sales_summary,
        "¿Cuál es el total de la hoja?",
        RecordingExplain(Explanation(text="El total es 32.")),
    )

    assert "Suma de unidades en toda la hoja (32)" in answer.answer


def test_the_chat_accepts_the_model_figure_with_comma_decimal(
    sales_summary: InsightSummary,
) -> None:
    answer = answer_question(
        sales_summary,
        "¿Cuál es la media de unidades?",
        RecordingExplain(Explanation(text="La media de unidades es 5,33.")),
    )

    assert answer.source == SOURCE_MODEL
    assert answer.answer == (
        "La media de unidades es 5,33. Fuente: perfil del resumen calculado de Ventas."
    )
    assert [figure.id for figure in answer.figures] == ["profile.column-3.mean"]


@pytest.mark.parametrize(
    "text",
    [
        "Hay 99 celdas vacías.",
        "Hay 10 celdas vacías.",
        "Hay 0 celdas vacías porque falló la carga.",
        "",
    ],
)
def test_a_wrong_explanation_falls_back_to_the_calculated_figure(
    sales_summary: InsightSummary, text: str
) -> None:
    answer = answer_question(sales_summary, EMPTY_CELLS_QUESTION, RecordingExplain(Explanation(text=text)))

    assert answer.source == SOURCE_SUMMARY
    assert "Celdas vacías: 0." in answer.answer
    assert "Fuente: calidad" in answer.answer
    assert [figure.id for figure in answer.figures] == ["quality.empty-cell"]


def test_without_a_model_the_answer_keeps_the_figure_and_its_source(
    sales_summary: InsightSummary,
) -> None:
    explainer = RecordingExplain(error=ExplanationUnavailable("sin Ollama"))

    answer = answer_question(
        sales_summary, "¿Cuál es la media de unidades?", explainer
    )

    assert answer.source == SOURCE_SUMMARY
    assert answer.answer.startswith("Media de unidades: 5.33.")
    assert "Fuente: perfil del resumen calculado de Ventas." in answer.answer
    assert [figure.id for figure in answer.figures] == ["profile.column-3.mean"]


def test_a_median_question_gets_the_median_and_not_the_mean(
    sales_summary: InsightSummary,
) -> None:
    explainer = RecordingExplain(error=ExplanationUnavailable())

    answer = answer_question(sales_summary, "¿Cuál es la mediana de unidades?", explainer)

    assert "Mediana de unidades: 4.50." in answer.answer
    assert [figure.id for figure in answer.figures] == ["profile.column-3.median"]


def test_a_question_without_a_figure_does_not_get_one(
    sales_summary: InsightSummary,
) -> None:
    explainer = RecordingExplain(Explanation(text="El resumen contiene perfil y calidad."))

    answer = answer_question(sales_summary, "¿Qué contiene el resumen?", explainer)

    assert explainer.requests == []  # sin cifra no se llama al modelo
    assert answer.figures == ()
    assert answer.source == SOURCE_SUMMARY_WITHOUT_FIGURE
    assert "Sin cifra determinista en Ventas. Cifras disponibles:" in answer.answer


def test_a_model_text_with_a_figure_from_another_evidence_falls_back(
    sales_summary: InsightSummary,
) -> None:
    answer = answer_question(
        sales_summary,
        "¿Cuánto vendimos?",
        RecordingExplain(
            Explanation(text="La suma de unidades del último periodo 2026-03 es 9.")
        ),
    )

    assert answer.source == SOURCE_SUMMARY
    assert [figure.id for figure in answer.figures] == ["profile.column-3.total"]
    assert "Suma de unidades en toda la hoja: 32." in answer.answer


def test_without_a_model_or_a_figure_the_answer_names_the_available_figures(
    sales_summary: InsightSummary,
) -> None:
    explainer = RecordingExplain(error=ExplanationUnavailable())

    answer = answer_question(sales_summary, "¿De qué color es la hoja?", explainer)

    assert answer.source == SOURCE_SUMMARY_WITHOUT_FIGURE
    assert answer.figures == ()
    assert "Sin cifra determinista en Ventas. Cifras disponibles:" in answer.answer
    assert "no tiene una cifra" not in answer.answer
    assert "Filas de datos de la hoja (6)" in answer.answer
    assert "Celdas vacías (0)" in answer.answer


def test_a_natural_sale_question_answers_the_period_sum(
    sales_summary: InsightSummary,
) -> None:
    answer = answer_question(
        sales_summary,
        "¿Cuántas unidades se vendieron en el último mes?",
        RecordingExplain(error=ExplanationUnavailable()),
    )

    assert [figure.id for figure in answer.figures] == ["periods.latest.current-value"]
    assert "Suma de unidades del último periodo 2026-03: 9." in answer.answer


def test_a_verb_variation_question_answers_the_percentage_change(
    sales_summary: InsightSummary,
) -> None:
    answer = answer_question(
        sales_summary,
        "¿Cuánto varió el último mes?",
        RecordingExplain(error=ExplanationUnavailable()),
    )

    assert [figure.id for figure in answer.figures] == ["periods.latest.percentage-change"]
    assert "Variación porcentual del último periodo: 50." in answer.answer


def test_the_fallback_lists_the_absolute_variation(sales_summary: InsightSummary) -> None:
    answer = answer_question(
        sales_summary,
        "¿De qué color es la hoja?",
        RecordingExplain(error=ExplanationUnavailable()),
    )

    assert "Variación absoluta del último periodo (3)" in answer.answer


def test_a_month_outside_the_summary_is_not_answered_with_the_sheet_total(
    sales_summary: InsightSummary,
) -> None:
    # RF-05 / escenario 5: «abril» no está en el resumen (enero, febrero y
    # marzo); la cifra de la hoja entera no responde por abril.
    explainer = RecordingExplain(error=ExplanationUnavailable())

    answer = answer_question(
        sales_summary, "¿Cuántas unidades se vendieron en abril?", explainer
    )

    assert explainer.requests == []
    assert answer.figures == ()
    assert answer.source == SOURCE_SUMMARY_WITHOUT_FIGURE
    assert not answer.answer.startswith("Suma de unidades en toda la hoja: 32.")


def test_a_month_and_a_year_the_summary_lacks_get_no_figure(
    sales_summary: InsightSummary,
) -> None:
    # CB-02: el resumen solo tiene 2026; «marzo de 2027» no se inventa con el
    # marzo de 2026 ni con el total de la hoja.
    explainer = RecordingExplain(error=ExplanationUnavailable())

    answer = answer_question(
        sales_summary, "¿Cuántas unidades se vendieron en marzo de 2027?", explainer
    )

    assert explainer.requests == []
    assert answer.figures == ()
    assert answer.source == SOURCE_SUMMARY_WITHOUT_FIGURE


def test_a_total_facturation_verb_answers_the_facturation_total(
    sales_summary: InsightSummary,
) -> None:
    # RF-06 / escenario 6: «facturó en total» nombra «total», pero la cifra es
    # la de la columna de facturación, no la genérica de la hoja.
    answer = answer_question(
        sales_summary,
        "¿Cuánto facturó en total?",
        RecordingExplain(error=ExplanationUnavailable()),
    )

    assert [figure.id for figure in answer.figures] == ["profile.column-4.total"]
    assert "Suma de facturación en toda la hoja: 651.25." in answer.answer


def test_a_sold_verb_answers_the_units_total(sales_summary: InsightSummary) -> None:
    answer = answer_question(
        sales_summary,
        "¿Cuánto se vendió?",
        RecordingExplain(error=ExplanationUnavailable()),
    )

    assert [figure.id for figure in answer.figures] == ["profile.column-3.total"]
    assert "Suma de unidades en toda la hoja: 32." in answer.answer


def test_the_fallback_source_is_not_the_calculated_figure_source(
    sales_summary: InsightSummary,
) -> None:
    # RF-07 / escenario 7: el respaldo sin cifra determinista lleva una fuente
    # distinta de la cifra calculada por el motor.
    explainer = RecordingExplain(error=ExplanationUnavailable())

    answer = answer_question(sales_summary, "¿De qué color es la hoja?", explainer)

    assert answer.source == SOURCE_SUMMARY_WITHOUT_FIGURE
    assert answer.source != SOURCE_SUMMARY
    assert answer.figures == ()


def test_the_fallback_without_headlines_avoids_the_empty_list() -> None:
    # RF-17 / escenario 17: sin titulares no queda el listado vacío «: .».
    empty = InsightSummary(sheet_name="Vacia", address="A1", evidence=())
    explainer = RecordingExplain(error=ExplanationUnavailable())

    answer = answer_question(empty, "¿De qué color es la hoja?", explainer)

    assert answer.source == SOURCE_SUMMARY_WITHOUT_FIGURE
    assert ": ." not in answer.answer
    assert "no tiene titulares" in answer.answer


def test_follow_up_answers_same_metric_for_named_period(
    sales_summary: InsightSummary,
) -> None:
    # RF-01 / escenario 1: con la evidencia de marzo conservada, «¿y en
    # febrero?» responde febrero con la misma métrica, no otra cifra.
    explainer = RecordingExplain(error=ExplanationUnavailable())

    answer = answer_question(
        sales_summary,
        "¿y en febrero?",
        explainer,
        previous_evidence_id="periods.latest.current-value",
    )

    assert [figure.id for figure in answer.figures] == [
        "periods.latest.previous-value"
    ]
    assert "Suma de unidades del periodo anterior 2026-02: 6." in answer.answer
    assert "Suma de unidades del último periodo 2026-03" not in answer.answer


def test_a_change_follow_up_answers_the_named_period_variation(
    sales_summary: InsightSummary,
) -> None:
    # RF-01: tras la variación porcentual del último periodo, «¿y en febrero?»
    # responde la variación que incluye febrero con la misma métrica, no el
    # resumen genérico.
    explainer = RecordingExplain(error=ExplanationUnavailable())

    answer = answer_question(
        sales_summary,
        "¿y en febrero?",
        explainer,
        previous_evidence_id="periods.latest.percentage-change",
    )

    assert [figure.id for figure in answer.figures] == [
        "periods.latest.percentage-change"
    ]
    assert "Variación porcentual del último periodo: 50." in answer.answer
    assert answer.source == SOURCE_SUMMARY


def test_a_column_anomaly_question_answers_from_the_column_evidence(
    sales_summary: InsightSummary,
) -> None:
    # La pregunta que nombra método y columna sale de la evidencia de esa
    # columna, no del total del método ni de `anomalies.count`.
    explainer = RecordingExplain(error=ExplanationUnavailable())

    answer = answer_question(
        sales_summary,
        "¿Cuántas anomalías hay por media móvil en unidades?",
        explainer,
    )

    assert [figure.id for figure in answer.figures] == [
        "anomalies.method.moving-average.column-3"
    ]
    assert "Anomalías por media móvil en unidades: 1." in answer.answer
    assert "Anomalías por media móvil: 1." not in answer.answer


def test_a_follow_up_without_previous_evidence_does_not_call_the_model(
    sales_summary: InsightSummary,
) -> None:
    # RF-01: sin evidencia anterior la pregunta de seguimiento no se responde
    # con una cifra inventada; tampoco se llama al modelo.
    explainer = RecordingExplain(
        Explanation(text="En febrero se vendieron 6 unidades.")
    )

    answer = answer_question(sales_summary, "¿y en febrero?", explainer)

    assert explainer.requests == []
    assert answer.figures == ()
    assert answer.source == SOURCE_SUMMARY_WITHOUT_FIGURE


def test_truncated_sheet_scope_is_included_in_answer(
    sales_summary: InsightSummary,
) -> None:
    # RF-06 / escenario 5: con la hoja leída con recorte, la respuesta aclara
    # que las cifras corresponden solo a la parte leída; sin recorte no
    # aparece el aviso.
    explainer = RecordingExplain(error=ExplanationUnavailable())

    truncated = answer_question(
        sales_summary, EMPTY_CELLS_QUESTION, explainer, truncated=True
    )
    complete = answer_question(sales_summary, EMPTY_CELLS_QUESTION, explainer)

    assert "corresponden solo a la parte leída." in truncated.answer
    assert truncated.answer.endswith("parte leída.")
    assert "parte leída" not in complete.answer


def test_the_scope_notice_also_accompanies_the_model_answer(
    sales_summary: InsightSummary,
) -> None:
    # CB-05: el aviso de alcance acompaña también a la respuesta redactada por
    # el modelo, no solo al respaldo determinista.
    explainer = RecordingExplain(Explanation(text="Hay 0 celdas vacías."))

    answer = answer_question(
        sales_summary, EMPTY_CELLS_QUESTION, explainer, truncated=True
    )

    assert answer.source == SOURCE_MODEL
    assert answer.answer.startswith("Hay 0 celdas vacías.")
    assert "corresponden solo a la parte leída." in answer.answer


def test_distingue_motivos_de_respaldo(sales_summary: InsightSummary) -> None:
    # RF-03 / escenario 3: el caso de uso distingue ausencia de cifra,
    # modelo no disponible y redacción rechazada; la redacción válida no
    # lleva motivo. El rechazo conserva la cifra y su fuente del resumen.
    sin_cifra = answer_question(
        sales_summary,
        "¿De qué color es la hoja?",
        RecordingExplain(error=ExplanationUnavailable()),
    )
    assert sin_cifra.fallback_reason == FALLBACK_REASON_WITHOUT_FIGURE
    assert sin_cifra.figures == ()

    sin_modelo = answer_question(
        sales_summary,
        EMPTY_CELLS_QUESTION,
        RecordingExplain(error=ExplanationUnavailable()),
    )
    assert sin_modelo.fallback_reason == FALLBACK_REASON_MODEL_UNAVAILABLE
    assert [figure.id for figure in sin_modelo.figures] == ["quality.empty-cell"]
    assert sin_modelo.source == SOURCE_SUMMARY

    rechazada = answer_question(
        sales_summary,
        EMPTY_CELLS_QUESTION,
        RecordingExplain(Explanation(text="Hay 99 celdas vacías.")),
    )
    assert rechazada.fallback_reason == FALLBACK_REASON_DRAFT_REJECTED
    assert [figure.id for figure in rechazada.figures] == ["quality.empty-cell"]
    assert rechazada.source == SOURCE_SUMMARY
    assert "Celdas vacías: 0." in rechazada.answer

    valida = answer_question(
        sales_summary,
        EMPTY_CELLS_QUESTION,
        RecordingExplain(Explanation(text="Hay 0 celdas vacías.")),
    )
    assert valida.fallback_reason is None
    assert valida.source == SOURCE_MODEL


def test_no_inventa_comparaciones_mensuales_sin_evidencia(
    sales_summary: InsightSummary,
) -> None:
    # RF-05 / escenario 5 y CB-03: «abril» no está en el resumen; la
    # comparación con marzo no usa el total de la hoja ni otra evidencia.
    explainer = RecordingExplain(error=ExplanationUnavailable())

    variacion = answer_question(
        sales_summary,
        "¿Cuál es la variación de unidades entre abril y marzo?",
        explainer,
    )
    assert explainer.requests == []
    assert variacion.figures == ()
    assert variacion.source == SOURCE_SUMMARY_WITHOUT_FIGURE
    assert variacion.fallback_reason == FALLBACK_REASON_WITHOUT_FIGURE
    # El listado de titulares del respaldo no es una cifra atribuida a abril.
    assert "Suma de unidades en toda la hoja:" not in variacion.answer

    dos_meses = answer_question(
        sales_summary,
        "¿Cuántas unidades se vendieron en abril y marzo?",
        explainer,
    )
    assert dos_meses.figures == ()
    assert dos_meses.source == SOURCE_SUMMARY_WITHOUT_FIGURE

    # Con evidencia para los dos meses, la variación del resumen responde.
    comparacion = answer_question(
        sales_summary,
        "¿Cuál es la variación de unidades entre febrero y marzo?",
        explainer,
    )
    assert [figure.id for figure in comparacion.figures] == [
        "periods.latest.percentage-change"
    ]
    assert comparacion.source == SOURCE_SUMMARY
    assert "Variación porcentual" in comparacion.answer


def test_dos_meses_sin_variacion_conserva_las_dos_cifras(
    sales_summary: InsightSummary,
) -> None:
    # Revisión de la PR: el dominio ya devuelve las dos evidencias de los dos
    # meses, pero el caso de uso descartaba la segunda al no pedir «variación».
    explainer = RecordingExplain(Explanation(text="Las unidades son 6 y 9."))

    answer = answer_question(
        sales_summary,
        "¿Cuántas unidades se vendieron en febrero y en marzo?",
        explainer,
    )

    assert explainer.requests == []
    assert [figure.id for figure in answer.figures] == [
        "periods.latest.previous-value",
        "periods.latest.current-value",
    ]
    assert answer.source == SOURCE_SUMMARY
    assert answer.fallback_reason is None
    assert "6" in answer.answer
    assert "9" in answer.answer


def test_modelo_no_disponible_y_respuesta_de_varias_cifras_no_son_rechazos(
    sales_summary: InsightSummary,
) -> None:
    # CB-05: la falta de modelo y la respuesta determinista de varias cifras
    # no se etiquetan como redacción rechazada.
    sin_modelo = answer_question(
        sales_summary,
        EMPTY_CELLS_QUESTION,
        RecordingExplain(error=ExplanationUnavailable()),
    )
    assert sin_modelo.fallback_reason == FALLBACK_REASON_MODEL_UNAVAILABLE
    assert sin_modelo.fallback_reason != FALLBACK_REASON_DRAFT_REJECTED

    varias = answer_question(
        sales_summary,
        "¿Cuál es la media de unidades y la mediana?",
        RecordingExplain(Explanation(text="La media es 5,33 y la mediana es 4,50.")),
    )
    assert varias.fallback_reason is None
    assert [figure.id for figure in varias.figures] == [
        "profile.column-3.mean",
        "profile.column-3.median",
    ]
