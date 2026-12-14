import type { AskQuestion } from "../services/askQuestion";
import { ChatRequestError } from "../services/chatRequestError";
import type { ChatAnswer, ChatRequest } from "../shared/chat";
import { BACKEND_URL, postJson } from "./postJson";

export const CHAT_ENDPOINT = `${BACKEND_URL}/chat`;

export const httpAskQuestion: AskQuestion = async (request: ChatRequest): Promise<ChatAnswer> =>
  postJson("/chat", request, (kind, cause) => new ChatRequestError(kind, cause));
