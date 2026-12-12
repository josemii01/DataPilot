import type { AskQuestion } from "../services/askQuestion";
import { ChatRequestError } from "../services/chatRequestError";
import type { ChatAnswer, ChatRequest } from "../shared/chat";

/* global fetch, Response, AbortController, setTimeout, clearTimeout */

export const CHAT_ENDPOINT = "https://localhost:8000/chat";

// El panel espera 90 s: 30 s más que el plazo por defecto del motor (60 s).
// Si cambia DATAPILOT_OLLAMA_TIMEOUT, revisar este margen.
const REQUEST_TIMEOUT_MS = 90_000;

function _kindFor(status: number): "backend-unreachable" | "invalid-request" {
  // Un 4xx es una petición que el motor rechaza, no un motor caído.
  return status >= 400 && status < 500 ? "invalid-request" : "backend-unreachable";
}

export const httpAskQuestion: AskQuestion = async (request: ChatRequest): Promise<ChatAnswer> => {
  let response: Response;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    response = await fetch(CHAT_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      signal: controller.signal,
    });
  } catch (error) {
    throw new ChatRequestError("backend-unreachable", error);
  } finally {
    clearTimeout(timer);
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
