"""Ruta HTTP del chat sobre el resumen calculado.

Valida la pregunta y la forma del payload de siete campos, y traduce la
respuesta a JSON. La capa de aplicación construye el resumen con la
granularidad y los intervalos pedidos; ni el router ni el modelo reciben las
filas de la hoja.
"""

from __future__ import annotations

from typing import Callable, Literal

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field, field_validator

from src.application.answer_question import ChatAnswer
from src.application.sheet_payload import SheetPayload
from src.domain.period_comparison import (
    PERIOD_GRANULARITIES,
    PeriodGranularity,
    PeriodIntervals,
)
from src.presentation.insight_evidence_response import EvidenceResponse, evidence_response
from src.presentation.periods_router import IntervalRequest
from src.presentation.sheet_payload_request import SheetPayloadRequest

MAX_QUESTION_LENGTH = 500

PeriodGranularityName = Literal[*PERIOD_GRANULARITIES]

AnswerChat = Callable[
    [SheetPayload, str, PeriodGranularity, PeriodIntervals | None], ChatAnswer
]


class ChatRequest(SheetPayloadRequest):
    """Payload de la hoja más la pregunta del usuario."""

    question: str = Field(min_length=1, max_length=MAX_QUESTION_LENGTH)
    granularity: PeriodGranularityName = PeriodGranularity.MONTH.value
    intervals: IntervalRequest | None = None

    @field_validator("question")
    @classmethod
    def question_is_not_blank(cls, value: str) -> str:
        """Una pregunta solo con espacios no es una pregunta."""
        stripped = value.strip()
        if stripped == "":
            raise ValueError("question no puede estar vacía")
        return stripped

    def to_domain(
        self,
    ) -> tuple[SheetPayload, str, PeriodGranularity, PeriodIntervals | None]:
        """Convierte la forma HTTP en payload, pregunta y valores de periodos."""
        return (
            self.to_sheet_payload(),
            self.question,
            PeriodGranularity(self.granularity),
            self.intervals.to_domain() if self.intervals is not None else None,
        )


class ChatAnswerResponse(BaseModel):
    """Respuesta con la cifra calculada, su fuente, la redacción y los titulares."""

    model_config = ConfigDict(populate_by_name=True)

    question: str
    answer: str
    figures: list[EvidenceResponse]
    source: str
    suggestions: list[EvidenceResponse]


def create_chat_router(answer: AnswerChat) -> APIRouter:
    """Crea el router que sirve POST /chat con el caso de uso recibido."""
    router = APIRouter()

    @router.post("/chat", response_model=ChatAnswerResponse)
    def answer_chat_handler(request: ChatRequest) -> ChatAnswerResponse:
        payload, question, granularity, intervals = request.to_domain()
        return _answer_response(answer(payload, question, granularity, intervals))

    return router


def _answer_response(answer: ChatAnswer) -> ChatAnswerResponse:
    return ChatAnswerResponse(
        question=answer.question,
        answer=answer.answer,
        figures=[evidence_response(figure) for figure in answer.figures],
        source=answer.source,
        suggestions=[
            evidence_response(suggestion) for suggestion in answer.suggestions
        ],
    )
