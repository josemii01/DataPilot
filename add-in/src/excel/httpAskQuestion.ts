import type { AskQuestion } from "../services/askQuestion";
import { ChatRequestError } from "../services/chatRequestError";
import type { ChatAnswer, ChatRequest } from "../shared/chat";

/* global fetch, Response */

export const CHAT_ENDPOINT = "https://localhost:8000/chat";

function _kindFor(status: number): "backend-unreachable" | "invalid-request" {
  // Un 4xx es una petición que el motor rechaza, no un motor caído.
  return status >= 400 && status < 500 ? "invalid-request" : "backend-unreachable";
}

export const httpAskQuestion: AskQuestion = async (request: ChatRequest): Promise<ChatAnswer> => {
  let response: Response;
  try {
    response = await fetch(CHAT_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });
  } catch (error) {
    throw new ChatRequestError("backend-unreachable", error);
  }

  if (!response.ok) {
    throw new ChatRequestError(_kindFor(response.status));
  }

  try {
    return (await response.json()) as ChatAnswer;
  } catch (error) {
    throw new ChatRequestError("backend-unreachable", error);
  }
};
