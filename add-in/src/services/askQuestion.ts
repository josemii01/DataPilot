import type { ChatAnswer, ChatQuestionContext, ChatRequest } from "../shared/chat";
import type { SheetPayload } from "../shared/sheetPayload";
import type { PeriodGranularity, PeriodIntervals } from "../shared/sheetPeriods";
import { INSIGHT_SOURCES } from "../shared/sheetInsights";
import type { InsightSource } from "../shared/sheetInsights";
import { ChatRequestError } from "./chatRequestError";
import { isEvidence, isRecord } from "./insightResponse";

export type AskQuestion = (request: ChatRequest) => Promise<ChatAnswer>;

function isInsightSource(value: unknown): value is InsightSource {
  return typeof value === "string" && INSIGHT_SOURCES.includes(value as InsightSource);
}

function isChatAnswer(value: unknown): value is ChatAnswer {
  if (!isRecord(value)) {
    return false;
  }
  const suggestionsAreValid =
    value.suggestions === undefined ||
    (Array.isArray(value.suggestions) && value.suggestions.every(isEvidence));
  return (
    typeof value.question === "string" &&
    typeof value.answer === "string" &&
    Array.isArray(value.figures) &&
    value.figures.every(isEvidence) &&
    isInsightSource(value.source) &&
    suggestionsAreValid
  );
}

function addQuestionContext(request: ChatRequest, context: ChatQuestionContext): ChatRequest {
  const previousEvidenceId = context.previousEvidenceId?.trim();
  if (previousEvidenceId !== undefined && previousEvidenceId !== "") {
    request.previousEvidenceId = previousEvidenceId;
  }
  if (context.truncated !== undefined) {
    request.truncated = context.truncated;
  }
  return request;
}

export function buildChatRequest(
  _payload: SheetPayload | null,
  question: string,
  _granularity?: PeriodGranularity,
  _intervals?: PeriodIntervals | null,
  _hasHeader?: boolean,
  context: ChatQuestionContext = {}
): ChatRequest {
  const summaryReference = context.summaryReference?.trim();
  if (summaryReference === undefined || summaryReference === "") {
    throw new Error(
      "Falta summaryReference: el chat exige la referencia vigente del resumen y no se envía la rejilla"
    );
  }
  // La referencia identifica la hoja y la configuración; la rejilla nunca
  // viaja al chat ni se usa como alternativa cuando falta la referencia.
  return addQuestionContext({ summaryReference, question }, context);
}

export async function askQuestion(
  port: AskQuestion,
  payload: SheetPayload | null,
  question: string,
  granularity?: PeriodGranularity,
  intervals?: PeriodIntervals | null,
  hasHeader = true,
  context: ChatQuestionContext = {}
): Promise<ChatAnswer> {
  let request: ChatRequest;
  try {
    request = buildChatRequest(payload, question, granularity, intervals, hasHeader, context);
  } catch (error) {
    throw new ChatRequestError("invalid-request", error);
  }

  let answer: ChatAnswer;
  try {
    answer = await port(request);
  } catch (error) {
    if (error instanceof ChatRequestError) {
      throw error;
    }
    throw new ChatRequestError("backend-unreachable", error);
  }

  if (!isChatAnswer(answer)) {
    throw new ChatRequestError("backend-unreachable");
  }
  return answer;
}
