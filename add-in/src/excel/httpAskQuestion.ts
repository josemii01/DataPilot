import type { AskQuestion } from "../services/askQuestion";
import { ChatRequestError } from "../services/chatRequestError";
import type { ChatAnswer, ChatRequest } from "../shared/chat";
import { BACKEND_URL, type RequestKind, postJson } from "./postJson";

export const CHAT_ENDPOINT = `${BACKEND_URL}/chat`;

// Transporta solo la referencia, la pregunta y el contexto mínimo de
// conversación; ningún campo de la rejilla puede salir hacia /chat.
function toChatBody(request: ChatRequest): ChatRequest {
  const body: ChatRequest = {
    summaryReference: request.summaryReference,
    question: request.question,
  };
  if (request.previousEvidenceId !== undefined) {
    body.previousEvidenceId = request.previousEvidenceId;
  }
  if (request.truncated !== undefined) {
    body.truncated = request.truncated;
  }
  return body;
}

const mapChatClientError = (status: number) =>
  status === 404 ? ("stale-summary" as const) : undefined;

export const httpAskQuestion: AskQuestion = async (request: ChatRequest): Promise<ChatAnswer> =>
  postJson(
    "/chat",
    toChatBody(request),
    (kind: RequestKind, cause?: unknown) => new ChatRequestError(kind, cause),
    mapChatClientError
  );
