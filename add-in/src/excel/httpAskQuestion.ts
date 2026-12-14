import type { AskQuestion } from "../services/askQuestion";
import { ChatRequestError } from "../services/chatRequestError";
import type { ChatAnswer, ChatRequest } from "../shared/chat";
import { withoutFormulas } from "../shared/sheetPayload";
import { BACKEND_URL, postJson } from "./postJson";

export const CHAT_ENDPOINT = `${BACKEND_URL}/chat`;

export const httpAskQuestion: AskQuestion = async (request: ChatRequest): Promise<ChatAnswer> =>
  postJson(
    "/chat",
    { ...withoutFormulas(request), hasHeader: request.hasHeader },
    (kind, cause) => new ChatRequestError(kind, cause)
  );
