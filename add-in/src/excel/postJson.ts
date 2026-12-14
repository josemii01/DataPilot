/* global fetch, Response, AbortController, setTimeout, clearTimeout */

export const BACKEND_URL = "https://localhost:8000";

// Plazo del panel: 30 s más que el plazo por defecto del motor (60 s).
const REQUEST_TIMEOUT_MS = 90_000;

export type RequestKind = "backend-unreachable" | "invalid-request";

export type ErrorFactory = (kind: RequestKind, cause?: unknown) => Error;

export async function postJson<T>(
  path: string,
  body: unknown,
  makeError: ErrorFactory
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(`${BACKEND_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (error) {
    throw makeError("backend-unreachable", error);
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const kind: RequestKind =
      response.status >= 400 && response.status < 500 ? "invalid-request" : "backend-unreachable";
    throw makeError(kind);
  }

  try {
    return (await response.json()) as T;
  } catch (error) {
    throw makeError("backend-unreachable", error);
  }
}
