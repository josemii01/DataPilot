import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatAnswer, ChatRequest } from "../../src/shared/chat";
import type { SheetPayload } from "../../src/shared/sheetPayload";
import { ChatRequestError } from "../../src/services/chatRequestError";
import { CHAT_ENDPOINT, httpAskQuestion } from "../../src/excel/httpAskQuestion";
import { withoutFormulas } from "../../src/shared/sheetPayload";

/* global Response, AbortSignal, DOMException */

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
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) => jsonResponse(answer)
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await httpAskQuestion(request);

    expect(CHAT_ENDPOINT).toBe("https://localhost:8000/chat");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      CHAT_ENDPOINT,
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // RF-13: solo /quality envía formulas; /chat las omite.
        body: JSON.stringify(withoutFormulas(request)),
      })
    );
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).not.toHaveProperty(
      "formulas"
    );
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

  it("corta la espera y lanza backend-unreachable cuando el motor no responde", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: unknown, init?: { signal?: AbortSignal }) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("The operation was aborted.", "AbortError"))
            );
          })
      )
    );

    const captured = captureError(httpAskQuestion(makeRequest()));
    await vi.advanceTimersByTimeAsync(90_000);
    const error = await captured;

    expect(error.kind).toBe("backend-unreachable");
    expect(error.name).toBe("ChatRequestError");
    vi.useRealTimers();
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
