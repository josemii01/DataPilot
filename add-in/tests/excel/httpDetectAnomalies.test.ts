import { afterEach, describe, expect, it, vi } from "vitest";
import { AnomaliesRequestError } from "../../src/services/anomaliesRequestError";
import type { SheetPayload } from "../../src/shared/sheetPayload";
import type { DetectAnomaliesRequest, SheetAnomalies } from "../../src/shared/sheetAnomalies";
import { ANOMALIES_ENDPOINT, httpDetectAnomalies } from "../../src/excel/httpDetectAnomalies";
import { withoutFormulas } from "../../src/shared/sheetPayload";

/* global Response */

function makePayload(): SheetPayload {
  return {
    sheetName: "Ventas",
    address: "A1:E4",
    values: [
      ["fecha", "producto", "unidades"],
      ["2026-01-03", "Teclado", 3],
      ["2026-01-10", "Ratón", 10],
      ["2026-01-17", "Teclado", 4],
    ],
    formulas: [
      ["", "", ""],
      ["", "", ""],
      ["", "", ""],
      ["", "", ""],
    ],
    text: [
      ["fecha", "producto", "unidades"],
      ["2026-01-03", "Teclado", "3"],
      ["2026-01-10", "Ratón", "10"],
      ["2026-01-17", "Teclado", "4"],
    ],
    rowCount: 4,
    columnCount: 3,
  };
}

function makeRequest(): DetectAnomaliesRequest {
  return { ...makePayload(), hasHeader: true, zScoreThreshold: 5 };
}

function makeAnomalies(): SheetAnomalies {
  return {
    sheetName: "Ventas",
    address: "A1:C13",
    anomalyCount: 1,
    anomalies: [
      {
        column: "unidades",
        columnIndex: 2,
        row: 13,
        value: 500,
        method: "iqr",
        deviation: 490,
        reason: "El valor 500 se aleja 490 de la mediana 10.",
      },
    ],
  };
}

function jsonResponse(anomalies: SheetAnomalies): Response {
  return {
    ok: true,
    status: 200,
    json: vi.fn(async () => anomalies),
  } as unknown as Response;
}

async function captureAnomaliesError(promise: Promise<unknown>): Promise<AnomaliesRequestError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AnomaliesRequestError);
    return error as AnomaliesRequestError;
  }
  throw new Error("Se esperaba un AnomaliesRequestError y la petición terminó bien");
}

describe("httpDetectAnomalies", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("envía el request con los umbrales en un POST al endpoint", async () => {
    const request = makeRequest();
    const anomalies = makeAnomalies();
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse(anomalies));
    vi.stubGlobal("fetch", fetchMock);

    const result = await httpDetectAnomalies(request);

    expect(ANOMALIES_ENDPOINT).toBe("https://localhost:8000/anomalies");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      ANOMALIES_ENDPOINT,
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // RF-13: solo /quality envía formulas; /anomalies las omite.
        body: JSON.stringify(withoutFormulas(request)),
      })
    );
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).not.toHaveProperty("formulas");
    expect(Object.keys(request).sort()).toEqual([
      "address",
      "columnCount",
      "formulas",
      "hasHeader",
      "rowCount",
      "sheetName",
      "text",
      "values",
      "zScoreThreshold",
    ]);
    expect(result).toBe(anomalies);
  });

  it("lanza backend-unreachable cuando la respuesta no es 2xx", async () => {
    const body = { json: vi.fn() };
    const response = { ok: false, status: 500, json: body.json } as unknown as Response;
    const fetchMock = vi.fn(async () => response);
    vi.stubGlobal("fetch", fetchMock);

    const error = await captureAnomaliesError(httpDetectAnomalies(makeRequest()));

    expect(error.kind).toBe("backend-unreachable");
    expect(error.name).toBe("AnomaliesRequestError");
    expect(error.cause).toBeUndefined();
    expect(body.json).not.toHaveBeenCalled();
  });

  it("traduce el fallo de red como backend-unreachable conservando la causa", async () => {
    const cause = new Error("fetch failed: connect ECONNREFUSED");
    const fetchMock = vi.fn(async () => {
      throw cause;
    });
    vi.stubGlobal("fetch", fetchMock);

    const error = await captureAnomaliesError(httpDetectAnomalies(makeRequest()));

    expect(error.kind).toBe("backend-unreachable");
    expect(error.name).toBe("AnomaliesRequestError");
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
    const fetchMock = vi.fn(async () => response);
    vi.stubGlobal("fetch", fetchMock);

    const error = await captureAnomaliesError(httpDetectAnomalies(makeRequest()));

    expect(error.kind).toBe("backend-unreachable");
    expect(error.name).toBe("AnomaliesRequestError");
    expect(error.cause).toBe(cause);
  });
});
