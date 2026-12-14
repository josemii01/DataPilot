import { describe, expect, it, vi } from "vitest";
import type { SheetPayload } from "../../src/shared/sheetPayload";
import type { ExplainInsightsRequest, InsightsReport } from "../../src/shared/sheetInsights";
import {
  buildInsightsRequest,
  explainInsights,
  type ExplainInsights,
} from "../../src/services/explainInsights";
import { InsightsRequestError } from "../../src/services/insightsRequestError";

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

function makeReport(): InsightsReport {
  return {
    sheetName: "Ventas",
    address: "A1:E4",
    source: "resumen-calculado",
    evidence: [
      {
        id: "quality.empty-cell",
        source: "quality",
        label: "Celdas vacías",
        value: "0",
        number: 0,
      },
    ],
    insights: [
      {
        text: "Celdas vacías: 0.",
        evidenceIds: ["quality.empty-cell"],
      },
    ],
  };
}

type ReportMutation = [string, (report: InsightsReport) => void];

const invalidResponses: ReportMutation[] = [
  [
    "sheetName que no es texto",
    (report) => {
      report.sheetName = 42 as unknown as string;
    },
  ],
  [
    "insights que no es matriz",
    (report) => {
      report.insights = "sin matriz" as unknown as InsightsReport["insights"];
    },
  ],
  [
    "insight sin evidenceIds",
    (report) => {
      delete (report.insights[0] as Partial<(typeof report.insights)[number]>).evidenceIds;
    },
  ],
  [
    "evidenceIds que no son textos",
    (report) => {
      report.insights[0].evidenceIds = [3 as unknown as string];
    },
  ],
  [
    "evidencia sin número ni texto",
    (report) => {
      (report.evidence[0] as Record<string, unknown>).label = 5;
    },
  ],
  [
    "source fuera del catálogo",
    (report) => {
      report.source = "gpt" as unknown as InsightsReport["source"];
    },
  ],
  [
    "source de evidencia fuera del catálogo",
    (report) => {
      report.evidence[0].source = "otro" as unknown as "quality";
    },
  ],
];

async function captureInsightsError(promise: Promise<unknown>): Promise<InsightsRequestError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(InsightsRequestError);
    return error as InsightsRequestError;
  }
  throw new Error("Se esperaba un InsightsRequestError y la petición terminó bien");
}

describe("buildInsightsRequest", () => {
  it("añade la granularidad y los intervalos al payload solo cuando se dan", () => {
    const payload = makePayload();

    expect(Object.keys(buildInsightsRequest(payload)).sort()).toEqual([
      "address",
      "columnCount",
      "formulas",
      "hasHeader",
      "rowCount",
      "sheetName",
      "text",
      "values",
    ]);
    expect(
      buildInsightsRequest(payload, "quarter", {
        currentStart: "2026-01-01",
        currentEnd: "2026-03-31",
        previousStart: "2025-10-01",
        previousEnd: "2025-12-31",
      }).intervals
    ).toEqual({
      currentStart: "2026-01-01",
      currentEnd: "2026-03-31",
      previousStart: "2025-10-01",
      previousEnd: "2025-12-31",
    });
  });
});

describe("explainInsights", () => {
  it("envía el payload de siete campos sin añadir nada", async () => {
    const payload = makePayload();
    const report = makeReport();
    const requests: SheetPayload[] = [];
    const port: ExplainInsights = vi.fn(async (request) => {
      requests.push(request);
      return report;
    });

    const result = await explainInsights(port, payload);

    expect(port).toHaveBeenCalledTimes(1);
    expect(requests[0]).toEqual({ ...payload, hasHeader: true });
    expect(Object.keys(requests[0]).sort()).toEqual([
      "address",
      "columnCount",
      "formulas",
      "hasHeader",
      "rowCount",
      "sheetName",
      "text",
      "values",
    ]);
    expect(result).toBe(report);
  });

  it("envía la granularidad elegida al puerto", async () => {
    const requests: ExplainInsightsRequest[] = [];
    const port: ExplainInsights = vi.fn(async (request) => {
      requests.push(request);
      return makeReport();
    });

    await explainInsights(port, makePayload(), "year");

    expect(requests[0].granularity).toBe("year");
  });

  it("acepta un informe redactado desde el resumen", async () => {
    const report = makeReport();
    const port: ExplainInsights = vi.fn(async () => report);

    await expect(explainInsights(port, makePayload())).resolves.toBe(report);
  });

  it("acepta un informe sin conclusiones", async () => {
    const report = makeReport();
    report.insights = [];
    const port: ExplainInsights = vi.fn(async () => report);

    await expect(explainInsights(port, makePayload())).resolves.toBe(report);
  });

  it.each(invalidResponses)("lanza backend-unreachable con %s", async (_label, mutate) => {
    const report = makeReport();
    mutate(report);
    const port: ExplainInsights = vi.fn(async () => report);

    const error = await captureInsightsError(explainInsights(port, makePayload()));

    expect(error.kind).toBe("backend-unreachable");
    expect(error.name).toBe("InsightsRequestError");
  });

  it("traduce el fallo del puerto conservando la causa", async () => {
    const cause = new Error("red caída");
    const port: ExplainInsights = vi.fn(async () => {
      throw cause;
    });

    const error = await captureInsightsError(explainInsights(port, makePayload()));

    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBe(cause);
  });

  it("propaga el InsightsRequestError del puerto sin reenvolverlo", async () => {
    const original = new InsightsRequestError("backend-unreachable", new Error("origen"));
    const port: ExplainInsights = vi.fn(async () => {
      throw original;
    });

    await expect(explainInsights(port, makePayload())).rejects.toBe(original);
  });
});

describe("InsightsRequestError", () => {
  it("lleva el nombre, el kind y la causa", () => {
    const cause = new Error("sin motor");
    const error = new InsightsRequestError("backend-unreachable", cause);

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("InsightsRequestError");
    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBe(cause);
    expect(error.message).toBe("backend-unreachable");
  });
});
