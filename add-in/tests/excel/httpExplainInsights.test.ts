import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExplainInsightsRequest, InsightsReport } from "../../src/shared/sheetInsights";
import { InsightsRequestError } from "../../src/services/insightsRequestError";
import { INSIGHTS_ENDPOINT, httpExplainInsights } from "../../src/excel/httpExplainInsights";

/* global Response, AbortSignal, DOMException */

function makeRequest(): ExplainInsightsRequest {
  return { summaryReference: "resumen-ventas" };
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

  it("envía la referencia en un POST al endpoint de insights", async () => {
    const request = makeRequest();
    const report = makeReport();
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse(report));
    vi.stubGlobal("fetch", fetchMock);

    const result = await httpExplainInsights(request);

    expect(INSIGHTS_ENDPOINT).toBe("https://localhost:8000/insights");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      INSIGHTS_ENDPOINT,
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      })
    );
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({
      summaryReference: "resumen-ventas",
    });
    expect(result).toBe(report);
  });

  it("lanza stale-summary cuando la respuesta es 404", async () => {
    const response = { ok: false, status: 404, json: vi.fn() } as unknown as Response;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => response)
    );

    const error = await captureError(httpExplainInsights(makeRequest()));

    expect(error.kind).toBe("stale-summary");
  });

  it("lanza backend-unreachable cuando la respuesta no es 2xx", async () => {
    const body = { json: vi.fn() };
    const response = { ok: false, status: 500, json: body.json } as unknown as Response;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => response)
    );

    const error = await captureError(httpExplainInsights(makeRequest()));

    expect(error.kind).toBe("backend-unreachable");
  });

  it("lanza invalid-request cuando la respuesta es 422", async () => {
    const response = { ok: false, status: 422, json: vi.fn() } as unknown as Response;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => response)
    );

    const error = await captureError(httpExplainInsights(makeRequest()));

    expect(error.kind).toBe("invalid-request");
  });
});