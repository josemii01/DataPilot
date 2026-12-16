import { afterEach, describe, expect, it, vi } from "vitest";
import { QualityRequestError } from "../../src/services/qualityRequestError";
import type { SheetPayload } from "../../src/shared/sheetPayload";
import type { SheetQuality } from "../../src/shared/sheetQuality";
import { httpDiagnoseQuality, QUALITY_ENDPOINT } from "../../src/excel/httpDiagnoseQuality";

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

function makeQuality(): SheetQuality {
  return {
    sheetName: "Ventas",
    address: "A1:E4",
    summary: {
      "empty-cell": 1,
      "duplicate-row": 1,
      "excel-error": 0,
      "wrong-type": 0,
      "inconsistent-category": 0,
    },
    issueCount: 2,
    issues: [
      {
        type: "empty-cell",
        column: "unidades",
        row: 3,
        reason: "Celda vacía en la columna unidades",
      },
      {
        type: "duplicate-row",
        column: "",
        row: 4,
        reason: "La fila 4 repite la fila 2",
      },
    ],
  };
}

function jsonResponse(quality: SheetQuality): Response {
  return {
    ok: true,
    status: 200,
    json: vi.fn(async () => quality),
  } as unknown as Response;
}

async function captureQualityError(promise: Promise<unknown>): Promise<QualityRequestError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(QualityRequestError);
    return error as QualityRequestError;
  }
  throw new Error("Se esperaba un QualityRequestError y la petición terminó bien");
}

describe("httpDiagnoseQuality", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("envía el payload de siete campos al endpoint por HTTPS", async () => {
    const payload = makePayload();
    const quality = makeQuality();
    const fetchMock = vi.fn(async () => jsonResponse(quality));
    vi.stubGlobal("fetch", fetchMock);

    const result = await httpDiagnoseQuality({ payload, hasHeader: true });

    expect(QUALITY_ENDPOINT).toBe("https://localhost:8000/quality");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      QUALITY_ENDPOINT,
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, hasHeader: true }),
      })
    );
    expect(Object.keys(payload).sort()).toEqual([
      "address",
      "columnCount",
      "formulas",
      "rowCount",
      "sheetName",
      "text",
      "values",
    ]);
    expect(result).toEqual(quality);
  });

  it("lanza backend-unreachable cuando la respuesta no es 2xx", async () => {
    const body = { json: vi.fn() };
    const response = { ok: false, status: 500, json: body.json } as unknown as Response;
    const fetchMock = vi.fn(async () => response);
    vi.stubGlobal("fetch", fetchMock);

    const error = await captureQualityError(
      httpDiagnoseQuality({ payload: makePayload(), hasHeader: true })
    );

    expect(error.kind).toBe("backend-unreachable");
    expect(error.name).toBe("QualityRequestError");
    expect(error.cause).toBeUndefined();
    expect(body.json).not.toHaveBeenCalled();
  });

  it("traduce el fallo de red como backend-unreachable conservando la causa", async () => {
    const cause = new Error("fetch failed: connect ECONNREFUSED");
    const fetchMock = vi.fn(async () => {
      throw cause;
    });
    vi.stubGlobal("fetch", fetchMock);

    const error = await captureQualityError(
      httpDiagnoseQuality({ payload: makePayload(), hasHeader: true })
    );

    expect(error.kind).toBe("backend-unreachable");
    expect(error.name).toBe("QualityRequestError");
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

    const error = await captureQualityError(
      httpDiagnoseQuality({ payload: makePayload(), hasHeader: true })
    );

    expect(error.kind).toBe("backend-unreachable");
    expect(error.name).toBe("QualityRequestError");
    expect(error.cause).toBe(cause);
  });
});
