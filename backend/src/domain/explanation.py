"""Contrato del puerto de explicación y del informe y el chat sobre el resumen.

El adaptador de modelo solo recibe un ``ExplanationRequest``: el resumen ya
calculado y, en el chat, la pregunta y la cifra determinista que la responde.
Nunca recibe las filas de la hoja. Si el modelo no está disponible, el caso de
uso sigue respondiendo solo con datos del resumen.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Protocol

from src.domain.insight_summary import Evidence, InsightSummary

EXPLANATION_KINDS = ("report", "chat")
ExplanationKind = Literal[*EXPLANATION_KINDS]


@dataclass(frozen=True)
class ProposedInsight:
    """Conclusión propuesta por el modelo, con las evidencias que la sostienen."""

    text: str
    evidence_ids: tuple[str, ...]


@dataclass(frozen=True)
class ExplanationRequest:
    """Entrada del modelo: resumen, tipo de salida y, si aplica, pregunta y cifra.

    En el chat, `context` lleva únicamente las evidencias que el modelo puede
    ver: la cifra elegida y, como máximo, un par de titulares pertinentes. El
    resto del resumen no se envía al modelo, aunque el caso de uso lo conserve
    para validar su salida.
    """

    summary: InsightSummary
    kind: ExplanationKind
    question: str = ""
    figure: Evidence | None = None
    context: tuple[Evidence, ...] = ()


@dataclass(frozen=True)
class Explanation:
    """Salida del modelo: conclusiones para el informe o texto para el chat."""

    insights: tuple[ProposedInsight, ...] = ()
    text: str = ""
    input_tokens: int | None = None
    output_tokens: int | None = None


class Explain(Protocol):
    """Puerto de explicación en lenguaje natural sobre el resumen calculado."""

    def explain(self, request: ExplanationRequest) -> Explanation:
        """Devuelve una explicación sin cifras ni causas inventadas."""
        ...


class ExplanationUnavailable(Exception):
    """El modelo local no ha podido explicar el resumen.

    `response_received` distingue un fallo de llamada de una respuesta recibida
    que no pasó la validación del esquema.
    """

    def __init__(
        self,
        cause: BaseException | str | None = None,
        *,
        response_received: bool = False,
    ) -> None:
        super().__init__(str(cause) if cause is not None else "modelo local no disponible")
        self.cause = cause
        self.response_received = response_received
