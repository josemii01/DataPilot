import { afterEach, describe, expect, it, vi } from "vitest";
import { AnalyzeRequestError } from "../../src/services/analyzeRequestError";
import type { AnalyzeResponse } from "../../src/shared/sheetAnalyze";
import type { SheetPayload } from "../../src/shared/sheetPayload";
import { ANALYZE_ENDPOINT, httpAnalyze } from "../../src/excel/httpAnalyze";

/* global Response */

function makePayload(): SheetPayload {
  return {
    sheetName: "Ventas",
    address: "A1:E4",
    values: [
      ["fecha", "producto", "unidades", "precio", "total"],
      ["2026-01-03", "Teclado", 3, 15.5, 46.5],
      ["2026-01-10", "Ratón", 10, 20, 200],
      ["2026-01-17", "Teclado", 4, 15, 60],
    ],
    formulas: [
      ["", "", "", "", ""],
      ["", "", "", "", "=C2*D2"],
      ["", "", "", "", "=C3*D3"],
      ["", "", "", "", "=C4*D4"],
    ],
    text: [
      ["fecha", "producto", "unidades", "precio", "total"],
      ["2026-01-03", "Teclado", "3", "15.5", "46.5"],
      ["2026-01-10", "Ratón", "10", "20", "200"],
      ["2026-01-17", "Teclado", "4", "15", "60"],
    ],
    rowCount: 4,
    columnCount: 5,
  };
}

function makeAnalyzeResponse(): AnalyzeResponse {
  return {
    profile: {
      sheetName: "Ventas",
      address: "A1:E4",
      columns: [
        {
          name: "unidades",
          type: "numeric",
          uniqueCount: 3,
          uniqueSample: [3, 10, 4],
          statistics: { mean: 5.67, median: 4, min: 3, max: 10, std: 3.79 },
        },
      ],
    },
    quality: {
      sheetName: "Ventas",
      address: "A1:E4",
      summary: {
        "empty-cell": 0,
        "duplicate-row": 0,
        "excel-error": 0,
        "wrong-type": 0,
        "inconsistent-category": 0,
      },
      issueCount: 0,
      issues: [],
    },
    anomalies: {
      sheetName: "Ventas",
      address: "A1:E4",
      anomalyCount: 1,
      anomalies: [
        {
          column: "unidades",
          columnIndex: 2,
          row: 3,
          value: 10,
          method: "iqr",
          deviation: 4.33,
          reason: "El valor 10 se aleja 4.33 de la mediana 4.",
        },
      ],
    },
    periods: {
      sheetName: "Ventas",
      address: "A1:E4",
      dateColumn: "fecha",
      measureColumn: "unidades",
      comparisons: [],
    },
    summaryReference: "resumen-ventas",
  };
}

function jsonResponse(response: AnalyzeResponse): Response {
  return {
    ok: true,
    status: 200,
    json: vi.fn(async () => response),
  } as unknown as Response;
}

async function captureAnalyzeError(promise: Promise<unknown>): Promise<AnalyzeRequestError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AnalyzeRequestError);
    return error as AnalyzeRequestError;
  }
  throw new Error("Se esperaba un AnalyzeRequestError y la petición terminó bien");
}

describe("httpAnalyze", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // RF-01 / escenario 1 y escenario 2: el cliente agrupado envía la rejilla
  // completa (con fórmulas y texto) una sola vez a /analyze.
  it("envía el payload completo con fórmulas y texto a /analyze", async () => {
    const payload = makePayload();
    const analyzeResponse = makeAnalyzeResponse();
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      jsonResponse(analyzeResponse)
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await httpAnalyze({ payload, hasHeader: true });

    expect(ANALYZE_ENDPOINT).toBe("https://localhost:8000/analyze");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      ANALYZE_ENDPOINT,
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
      })
    );
    const body = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string);
    expect(body).toEqual({ ...payload, hasHeader: true });
    expect(body.formulas).toEqual(payload.formulas);
    expect(body.text).toEqual(payload.text);
    expect(result).toEqual(analyzeResponse);
  });

  // Ronda 5 / RF-01: la respuesta de /analyze trae también los periodos y el
  // cliente los devuelve tal cual para que el panel no invoque /periods.
  it("devuelve también los periodos en la respuesta de /analyze", async () => {
    const analyzeResponse = makeAnalyzeResponse();
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      jsonResponse(analyzeResponse)
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await httpAnalyze({ payload: makePayload(), hasHeader: true });

    expect(result.periods).toEqual(analyzeResponse.periods);
    expect(result.periods.dateColumn).toBe("fecha");
    expect(result.periods.measureColumn).toBe("unidades");
  });

  it("lanza backend-unreachable cuando la respuesta es un error del servidor", async () => {
    const response = { ok: false, status: 500, json: vi.fn() } as unknown as Response;
    const fetchMock = vi.fn(async () => response);
    vi.stubGlobal("fetch", fetchMock);

    const error = await captureAnalyzeError(
      httpAnalyze({ payload: makePayload(), hasHeader: true })
    );

    expect(error.name).toBe("AnalyzeRequestError");
    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBeUndefined();
  });

  it("lanza invalid-request cuando la respuesta es un error del cliente", async () => {
    const response = { ok: false, status: 422, json: vi.fn() } as unknown as Response;
    const fetchMock = vi.fn(async () => response);
    vi.stubGlobal("fetch", fetchMock);

    const error = await captureAnalyzeError(
      httpAnalyze({ payload: makePayload(), hasHeader: true })
    );

    expect(error.kind).toBe("invalid-request");
  });

  it("traduce el fallo de red como backend-unreachable conservando la causa", async () => {
    const cause = new Error("fetch failed: connect ECONNREFUSED");
    const fetchMock = vi.fn(async () => {
      throw cause;
    });
    vi.stubGlobal("fetch", fetchMock);

    const error = await captureAnalyzeError(
      httpAnalyze({ payload: makePayload(), hasHeader: true })
    );

    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBe(cause);
  });
});
