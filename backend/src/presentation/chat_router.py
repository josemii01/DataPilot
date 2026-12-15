"""Ruta HTTP del chat sobre el resumen calculado.

La petición exige la referencia opaca del resumen cacheado que devolvieron
`/analyze` o `/periods`, la pregunta y, opcionalmente, el contexto mínimo de
conversación (`previousEvidenceId` y `truncated`). No transporta la rejilla de
la hoja ni acepta el payload completo como alternativa: una referencia ausente,
desconocida o caducada se rechaza sin reconstruir ni sustituir otro resumen.
"""

from __future__ import annotations

from typing import Callable

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from src.application.answer_question import ChatAnswer
from src.presentation.insight_evidence_response import EvidenceResponse, evidence_response

MAX_QUESTION_LENGTH = 500

# Campos del antiguo payload completo y de la rejilla: se rechazan con un
# mensaje explícito para que ningún cliente los envíe al chat.
FORBIDDEN_PAYLOAD_FIELDS = (
    "values",
    "formulas",
    "text",
    "sheetName",
    "sheet_name",
    "address",
    "rowCount",
    "row_count",
    "columnCount",
    "column_count",
    "hasHeader",
    "has_header",
    "granularity",
    "intervals",
)

AnswerCachedChat = Callable[
    [str, str, str | None, bool],
    ChatAnswer | None,
]


class ChatRequest(BaseModel):
    """Pregunta del chat con la referencia vigente del resumen cacheado.

    La referencia identifica la hoja, el encabezado, la granularidad y los
    intervalos del resumen; cualquier campo de la rejilla o del payload
    completo se rechaza en vez de aceptarse como sustituto.
    """

    model_config = ConfigDict(populate_by_name=True, extra="forbid")

    summary_reference: str = Field(alias="summaryReference", min_length=1)
    question: str = Field(min_length=1, max_length=MAX_QUESTION_LENGTH)
    previous_evidence_id: str | None = Field(default=None, alias="previousEvidenceId")
    truncated: bool = False

    @model_validator(mode="before")
    @classmethod
    def reject_sheet_payload(cls, data: object) -> object:
        """Rechaza la rejilla y los campos heredados del payload completo."""
        if isinstance(data, dict):
            forbidden = sorted(
                key for key in data if key in FORBIDDEN_PAYLOAD_FIELDS
            )
            if forbidden:
                raise ValueError(
                    "/chat no acepta la rejilla ni el payload de la hoja "
                    f"({', '.join(forbidden)}); envía summaryReference, la pregunta "
                    "y el contexto opcional"
                )
        return data

    @field_validator("question")
    @classmethod
    def question_is_not_blank(cls, value: str) -> str:
        """Una pregunta solo con espacios no es una pregunta."""
        stripped = value.strip()
        if stripped == "":
            raise ValueError("question no puede estar vacía")
        return stripped

    @field_validator("summary_reference")
    @classmethod
    def reference_is_not_blank(cls, value: str) -> str:
        """Una referencia solo con espacios no identifica ningún resumen."""
        stripped = value.strip()
        if stripped == "":
            raise ValueError("summaryReference no puede estar vacía")
        return stripped


class ChatAnswerResponse(BaseModel):
    """Respuesta con la cifra calculada, su fuente, la redacción y los titulares.

    `fallbackReason` indica por qué la respuesta no es la redacción del modelo:
    ausencia de cifra determinista, modelo no disponible o redacción rechazada.
    Es `null` cuando la respuesta no es un respaldo.
    """

    model_config = ConfigDict(populate_by_name=True)

    question: str
    answer: str
    figures: list[EvidenceResponse]
    source: str
    suggestions: list[EvidenceResponse]
    fallback_reason: str | None = Field(default=None, alias="fallbackReason")


def create_chat_router(answer_cached: AnswerCachedChat) -> APIRouter:
    """Crea el router que sirve POST /chat con el caso de uso recibido."""
    router = APIRouter()

    @router.post("/chat", response_model=ChatAnswerResponse)
    def answer_chat_handler(request: ChatRequest) -> ChatAnswerResponse:
        cached_answer = answer_cached(
            request.summary_reference,
            request.question,
            request.previous_evidence_id,
            request.truncated,
        )
        if cached_answer is None:
            raise HTTPException(
                status_code=404,
                detail=(
                    "La referencia no corresponde a un resumen cacheado vigente; "
                    "vuelve a analizar la hoja para obtener una referencia nueva."
                ),
            )
        return _answer_response(cached_answer)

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
        fallback_reason=answer.fallback_reason,
    )
