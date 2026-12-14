import { afterEach, describe, expect, it, vi } from "vitest";
import { PeriodsRequestError } from "../../src/services/periodsRequestError";
import type { SheetPayload } from "../../src/shared/sheetPayload";
import type { ComparePeriodsRequest, SheetPeriodComparison } from "../../src/shared/sheetPeriods";
import { httpComparePeriods, PERIODS_ENDPOINT } from "../../src/excel/httpComparePeriods";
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

function makeRequest(): ComparePeriodsRequest {
  return {
    ...makePayload(),
    hasHeader: true,
    granularity: "quarter",
    intervals: {
      currentStart: "2026-01-01",
      currentEnd: "2026-01-31",
      previousStart: "2026-02-01",
      previousEnd: "2026-02-28",
    },
  };
}

function makeComparison(): SheetPeriodComparison {
  return {
    sheetName: "Ventas",
    address: "A1:E7",
    dateColumn: "fecha",
    measureColumn: "unidades",
    comparisons: [
      {
        kind: "latest",
        current: { period: "2026-03", value: 9, rows: 1 },
        previous: { period: "2026-02", value: 6, rows: 2 },
        absoluteChange: 3,
        percentageChange: 50,
      },
    ],
  };
}

function jsonResponse(comparison: SheetPeriodComparison): Response {
  return {
    ok: true,
    status: 200,
    json: vi.fn(async () => comparison),
  } as unknown as Response;
}

async function capturePeriodsError(promise: Promise<unknown>): Promise<PeriodsRequestError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(PeriodsRequestError);
    return error as PeriodsRequestError;
  }
  throw new Error("Se esperaba un PeriodsRequestError y la petición terminó bien");
}

describe("httpComparePeriods", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("envía la granularidad y los intervalos en el POST al endpoint", async () => {
    const request = makeRequest();
    const comparison = makeComparison();
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse(comparison));
    vi.stubGlobal("fetch", fetchMock);

    const result = await httpComparePeriods(request);

    expect(PERIODS_ENDPOINT).toBe("https://localhost:8000/periods");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      PERIODS_ENDPOINT,
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // RF-13: solo /quality envía formulas; /periods las omite.
        body: JSON.stringify(withoutFormulas(request)),
      })
    );
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).not.toHaveProperty("formulas");
    expect(Object.keys(request).sort()).toEqual([
      "address",
      "columnCount",
      "formulas",
      "granularity",
      "hasHeader",
      "intervals",
      "rowCount",
      "sheetName",
      "text",
      "values",
    ]);
    expect(request.granularity).toBe("quarter");
    expect(request.intervals).toEqual({
      currentStart: "2026-01-01",
      currentEnd: "2026-01-31",
      previousStart: "2026-02-01",
      previousEnd: "2026-02-28",
    });
    expect(result).toBe(comparison);
  });

  it("envía los intervalos a nulo cuando no se eligen", async () => {
    const request: ComparePeriodsRequest = {
      ...makePayload(),
      hasHeader: true,
      granularity: "month",
      intervals: null,
    };
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      jsonResponse(makeComparison())
    );
    vi.stubGlobal("fetch", fetchMock);

    await httpComparePeriods(request);

    expect(fetchMock).toHaveBeenCalledWith(
      PERIODS_ENDPOINT,
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(withoutFormulas(request)),
      })
    );
    expect(request.intervals).toBeNull();
  });

  it("lanza backend-unreachable cuando la respuesta no es 2xx", async () => {
    const body = { json: vi.fn() };
    const response = { ok: false, status: 500, json: body.json } as unknown as Response;
    const fetchMock = vi.fn(async () => response);
    vi.stubGlobal("fetch", fetchMock);

    const error = await capturePeriodsError(httpComparePeriods(makeRequest()));

    expect(error.kind).toBe("backend-unreachable");
    expect(error.name).toBe("PeriodsRequestError");
    expect(error.cause).toBeUndefined();
    expect(body.json).not.toHaveBeenCalled();
  });

  it("traduce el fallo de red como backend-unreachable conservando la causa", async () => {
    const cause = new Error("fetch failed: connect ECONNREFUSED");
    const fetchMock = vi.fn(async () => {
      throw cause;
    });
    vi.stubGlobal("fetch", fetchMock);

    const error = await capturePeriodsError(httpComparePeriods(makeRequest()));

    expect(error.kind).toBe("backend-unreachable");
    expect(error.name).toBe("PeriodsRequestError");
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

    const error = await capturePeriodsError(httpComparePeriods(makeRequest()));

    expect(error.kind).toBe("backend-unreachable");
    expect(error.name).toBe("PeriodsRequestError");
    expect(error.cause).toBe(cause);
  });
});
