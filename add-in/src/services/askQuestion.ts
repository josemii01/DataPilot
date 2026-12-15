import type { ChatAnswer, ChatRequest } from "../shared/chat";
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

export function buildChatRequest(
  payload: SheetPayload,
  question: string,
  granularity?: PeriodGranularity,
  intervals?: PeriodIntervals | null,
  hasHeader = true
): ChatRequest {
  const request: ChatRequest = { ...payload, hasHeader, question };
  if (granularity !== undefined) {
    request.granularity = granularity;
  }
  if (intervals !== undefined) {
    request.intervals = intervals;
  }
  return request;
}

export async function askQuestion(
  port: AskQuestion,
  payload: SheetPayload,
  question: string,
  granularity?: PeriodGranularity,
  intervals?: PeriodIntervals | null,
  hasHeader = true
): Promise<ChatAnswer> {
  let answer: ChatAnswer;
  try {
    answer = await port(buildChatRequest(payload, question, granularity, intervals, hasHeader));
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
