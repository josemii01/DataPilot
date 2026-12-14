import { afterEach, describe, expect, it, vi } from "vitest";
import type { SheetPayload } from "../../src/shared/sheetPayload";
import type { ExplainInsightsRequest, InsightsReport } from "../../src/shared/sheetInsights";
import { InsightsRequestError } from "../../src/services/insightsRequestError";
import { INSIGHTS_ENDPOINT, httpExplainInsights } from "../../src/excel/httpExplainInsights";
import { withoutFormulas } from "../../src/shared/sheetPayload";

/* global Response, AbortSignal, DOMException */

function makePayload(): SheetPayload {
  return {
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
}

function makeRequest(): ExplainInsightsRequest {
  return { ...makePayload(), hasHeader: true };
}

function makeReport(): InsightsReport {
  return {
    sheetName: "Ventas",
    address: "A1:E4",
    source: "resumen-calculado",
    evidence: [],
    insights: [],
  };
}

function jsonResponse(report: InsightsReport): Response {
  return {
    ok: true,
    status: 200,
    json: vi.fn(async () => report),
  } as unknown as Response;
}

async function captureError(promise: Promise<unknown>): Promise<InsightsRequestError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(InsightsRequestError);
    return error as InsightsRequestError;
  }
  throw new Error("Se esperaba un InsightsRequestError y la petición terminó bien");
}

describe("httpExplainInsights", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("envía el payload en un POST al endpoint de insights", async () => {
    const payload = makeRequest();
    const report = makeReport();
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse(report));
    vi.stubGlobal("fetch", fetchMock);

    const result = await httpExplainInsights(payload);

    expect(INSIGHTS_ENDPOINT).toBe("https://localhost:8000/insights");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      INSIGHTS_ENDPOINT,
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // RF-13: solo /quality envía formulas; /insights las omite.
        body: JSON.stringify({ ...withoutFormulas(payload), hasHeader: true }),
      })
    );
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).not.toHaveProperty("formulas");
    expect(result).toBe(report);
  });

  it("lanza backend-unreachable cuando la respuesta no es 2xx", async () => {
    const body = { json: vi.fn() };
    const response = { ok: false, status: 500, json: body.json } as unknown as Response;
    const fetchMock = vi.fn(async () => response);
    vi.stubGlobal("fetch", fetchMock);

    const error = await captureError(httpExplainInsights(makeRequest()));

    expect(error.kind).toBe("backend-unreachable");
    expect(error.name).toBe("InsightsRequestError");
    expect(error.cause).toBeUndefined();
    expect(body.json).not.toHaveBeenCalled();
  });

  it("lanza invalid-request cuando la respuesta es 4xx", async () => {
    const response = { ok: false, status: 422, json: vi.fn() } as unknown as Response;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => response)
    );

    const error = await captureError(httpExplainInsights(makeRequest()));

    expect(error.kind).toBe("invalid-request");
    expect(error.name).toBe("InsightsRequestError");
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

    const captured = captureError(httpExplainInsights(makeRequest()));
    await vi.advanceTimersByTimeAsync(90_000);
    const error = await captured;

    expect(error.kind).toBe("backend-unreachable");
    expect(error.name).toBe("InsightsRequestError");
    vi.useRealTimers();
  });

  it("traduce el fallo de red conservando la causa", async () => {
    const cause = new Error("fetch failed: connect ECONNREFUSED");
    const fetchMock = vi.fn(async () => {
      throw cause;
    });
    vi.stubGlobal("fetch", fetchMock);

    const error = await captureError(httpExplainInsights(makeRequest()));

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

    const error = await captureError(httpExplainInsights(makeRequest()));

    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBe(cause);
  });
});
