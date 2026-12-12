import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatAnswer, ChatRequest } from "../shared/chat";
import type { SheetPayload } from "../shared/sheetPayload";
import { ChatRequestError } from "../services/chatRequestError";
import { CHAT_ENDPOINT, httpAskQuestion } from "./httpAskQuestion";

/* global Response */

function makeRequest(): ChatRequest {
  const payload: SheetPayload = {
    sheetName: "Ventas",
    address: "A1:E4",
    values: [
      ["fecha", "producto", "unidades"],
      ["2026-01-03", "Teclado", 3],
    ],
    formulas: [
      ["", "", ""],
      ["", "", ""],
    ],
    text: [
      ["fecha", "producto", "unidades"],
      ["2026-01-03", "Teclado", "3"],
    ],
    rowCount: 2,
    columnCount: 3,
  };
  return { ...payload, question: "¿Cuántas celdas vacías hay?" };
}

function makeAnswer(): ChatAnswer {
  return {
    question: "¿Cuántas celdas vacías hay?",
    answer: "Celdas vacías: 0. Fuente: calidad del resumen calculado de Ventas.",
    source: "resumen-calculado",
    figures: [],
  };
}

function jsonResponse(answer: ChatAnswer): Response {
  return {
    ok: true,
    status: 200,
    json: vi.fn(async () => answer),
  } as unknown as Response;
}

async function captureError(promise: Promise<unknown>): Promise<ChatRequestError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ChatRequestError);
    return error as ChatRequestError;
  }
  throw new Error("Se esperaba un ChatRequestError y la petición terminó bien");
}

describe("httpAskQuestion", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("envía la pregunta en un POST al endpoint del chat", async () => {
    const request = makeRequest();
    const answer = makeAnswer();
    const fetchMock = vi.fn(async () => jsonResponse(answer));
    vi.stubGlobal("fetch", fetchMock);

    const result = await httpAskQuestion(request);

    expect(CHAT_ENDPOINT).toBe("https://localhost:8000/chat");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(CHAT_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });
    expect(result).toBe(answer);
  });

  it("lanza invalid-request cuando la respuesta es 4xx", async () => {
    const response = { ok: false, status: 422, json: vi.fn() } as unknown as Response;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => response)
    );

    const error = await captureError(httpAskQuestion(makeRequest()));

    expect(error.kind).toBe("invalid-request");
    expect(error.name).toBe("ChatRequestError");
  });

  it("lanza backend-unreachable cuando la respuesta es 5xx", async () => {
    const body = { json: vi.fn() };
    const response = { ok: false, status: 500, json: body.json } as unknown as Response;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => response)
    );

    const error = await captureError(httpAskQuestion(makeRequest()));

    expect(error.kind).toBe("backend-unreachable");
    expect(body.json).not.toHaveBeenCalled();
  });

  it("traduce el fallo de red conservando la causa", async () => {
    const cause = new Error("fetch failed: connect ECONNREFUSED");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw cause;
      })
    );

    const error = await captureError(httpAskQuestion(makeRequest()));

    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBe(cause);
  });

  it("lanza backend-unreachable cuando el cuerpo no se puede leer", async () => {
    const cause = new SyntaxError("Unexpected token < in JSON");
    const response = {
      ok: true,
      status: 200,
      json: vi.fn(async () => {
        throw cause;
      }),
    } as unknown as Response;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => response)
    );

    const error = await captureError(httpAskQuestion(makeRequest()));

    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBe(cause);
  });
});
