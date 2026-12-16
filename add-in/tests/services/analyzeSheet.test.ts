import { describe, expect, it, vi } from "vitest";
import type { AnalyzeResponse } from "../../src/shared/sheetAnalyze";
import type { SheetPayload } from "../../src/shared/sheetPayload";
import { AnalyzeRequestError } from "../../src/services/analyzeRequestError";
import { analyzeSheet } from "../../src/services/analyzeSheet";

function makePayload(): SheetPayload {
  return {
    sheetName: "Ventas",
    address: "A1:C4",
    values: [
      ["fecha", "unidades", "total"],
      ["2026-01-03", 3, 46.5],
      ["2026-01-10", 10, 200],
      ["2026-01-17", 4, 60],
    ],
    formulas: [
      ["", "", ""],
      ["", "", "=B2*15.5"],
      ["", "", "=B3*20"],
      ["", "", "=B4*15"],
    ],
    text: [
      ["fecha", "unidades", "total"],
      ["2026-01-03", "3", "46.5"],
      ["2026-01-10", "10", "200"],
      ["2026-01-17", "4", "60"],
    ],
    rowCount: 4,
    columnCount: 3,
  };
}

function makeAnalyzeResponse(): AnalyzeResponse {
  return {
    profile: {
      sheetName: "Ventas",
      address: "A1:C4",
      columns: [],
    },
    quality: {
      sheetName: "Ventas",
      address: "A1:C4",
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
      address: "A1:C4",
      anomalyCount: 0,
      anomalies: [],
    },
    periods: {
      sheetName: "Ventas",
      address: "A1:C4",
      dateColumn: "fecha",
      measureColumn: "unidades",
      comparisons: [],
    },
    summaryReference: "resumen-ventas",
  };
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

describe("analyzeSheet", () => {
  it("devuelve perfil, calidad, anomalías y periodos cuando la respuesta es válida", async () => {
    const analyzeResponse = makeAnalyzeResponse();
    const port = vi.fn(async () => analyzeResponse);

    const result = await analyzeSheet(port, { payload: makePayload(), hasHeader: true });

    expect(port).toHaveBeenCalledTimes(1);
    expect(port).toHaveBeenCalledWith({ payload: makePayload(), hasHeader: true });
    expect(result).toEqual(analyzeResponse);
    expect(result.periods).toEqual(analyzeResponse.periods);
  });

  it("lanza el error tipado del cliente sin volver a envolverlo", async () => {
    const typed = new AnalyzeRequestError("invalid-request");
    const port = vi.fn(async () => {
      throw typed;
    });

    const error = await captureAnalyzeError(
      analyzeSheet(port, { payload: makePayload(), hasHeader: true })
    );

    expect(error).toBe(typed);
    expect(error.kind).toBe("invalid-request");
  });

  it("envuelve un fallo ajeno del cliente como backend-unreachable conservando la causa", async () => {
    const cause = new Error("la petición se cayó");
    const port = vi.fn(async () => {
      throw cause;
    });

    const error = await captureAnalyzeError(
      analyzeSheet(port, { payload: makePayload(), hasHeader: true })
    );

    expect(error.name).toBe("AnalyzeRequestError");
    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBe(cause);
  });

  it("lanza backend-unreachable cuando la respuesta no trae las cuatro secciones", async () => {
    const incomplete = makeAnalyzeResponse();
    delete (incomplete as Partial<AnalyzeResponse>).quality;
    const port = vi.fn(async () => incomplete);

    const error = await captureAnalyzeError(
      analyzeSheet(port, { payload: makePayload(), hasHeader: true })
    );

    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBeUndefined();
  });

  // Ronda 5 / RF-01: la sección periods es obligatoria; sin ella el caso de
  // uso rechaza la respuesta como no válida.
  it("lanza backend-unreachable cuando la respuesta no trae la sección periods", async () => {
    const incomplete = makeAnalyzeResponse();
    delete (incomplete as Partial<AnalyzeResponse>).periods;
    const port = vi.fn(async () => incomplete);

    const error = await captureAnalyzeError(
      analyzeSheet(port, { payload: makePayload(), hasHeader: true })
    );

    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBeUndefined();
  });

  it("lanza backend-unreachable cuando la sección periods no tiene la forma esperada", async () => {
    const malformed = makeAnalyzeResponse();
    malformed.periods = {
      sheetName: "Ventas",
      address: "A1:C4",
      dateColumn: "fecha",
      measureColumn: "unidades",
      comparisons: "no es una lista" as never,
    };
    const port = vi.fn(async () => malformed);

    const error = await captureAnalyzeError(
      analyzeSheet(port, { payload: makePayload(), hasHeader: true })
    );

    expect(error.kind).toBe("backend-unreachable");
  });

  it("lanza backend-unreachable cuando una sección no tiene la forma esperada", async () => {
    const malformed = makeAnalyzeResponse();
    malformed.profile = {
      sheetName: "Ventas",
      address: "A1:C4",
      columns: [
        {
          name: "unidades",
          type: "numerica" as never,
          uniqueCount: 3,
          uniqueSample: [3, 10, 4],
          statistics: { mean: 5.67, median: 4, min: 3, max: 10, std: 3.79 },
        },
      ],
    };
    const port = vi.fn(async () => malformed);

    const error = await captureAnalyzeError(
      analyzeSheet(port, { payload: makePayload(), hasHeader: true })
    );

    expect(error.kind).toBe("backend-unreachable");
  });

  it("valida la referencia del resumen cacheado en la respuesta", async () => {
    // RF-03 / escenario 3: la referencia es parte del contrato y se conserva
    // para las preguntas de chat sin rejilla.
    const port = vi.fn(async () => makeAnalyzeResponse());

    const result = await analyzeSheet(port, { payload: makePayload(), hasHeader: true });

    expect(result.summaryReference).toBe("resumen-ventas");
  });

  it("lanza backend-unreachable cuando la respuesta no trae la referencia del resumen", async () => {
    const incomplete = makeAnalyzeResponse();
    delete (incomplete as Partial<AnalyzeResponse>).summaryReference;
    const port = vi.fn(async () => incomplete);

    const error = await captureAnalyzeError(
      analyzeSheet(port, { payload: makePayload(), hasHeader: true })
    );

    expect(error.kind).toBe("backend-unreachable");
  });

  it("lanza backend-unreachable cuando la referencia del resumen está vacía", async () => {
    const blank = makeAnalyzeResponse();
    blank.summaryReference = "   ";
    const port = vi.fn(async () => blank);

    const error = await captureAnalyzeError(
      analyzeSheet(port, { payload: makePayload(), hasHeader: true })
    );

    expect(error.kind).toBe("backend-unreachable");
  });
});
