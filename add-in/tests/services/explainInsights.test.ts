import { describe, expect, it, vi } from "vitest";
import type { ExplainInsightsRequest, InsightsReport } from "../../src/shared/sheetInsights";
import { explainInsights, type ExplainInsights } from "../../src/services/explainInsights";
import { InsightsRequestError } from "../../src/services/insightsRequestError";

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

describe("explainInsights", () => {
  it("envía solo la referencia vigente al puerto", async () => {
    const report = makeReport();
    const requests: ExplainInsightsRequest[] = [];
    const port: ExplainInsights = vi.fn(async (request) => {
      requests.push(request);
      return report;
    });

    const result = await explainInsights(port, "resumen-ventas");

    expect(port).toHaveBeenCalledTimes(1);
    expect(requests[0]).toEqual({ summaryReference: "resumen-ventas" });
    expect(result).toBe(report);
  });

  it("rechaza una referencia vacía", async () => {
    const port: ExplainInsights = vi.fn(async () => makeReport());

    const error = await captureInsightsError(explainInsights(port, "   "));

    expect(error.kind).toBe("invalid-request");
    expect(port).not.toHaveBeenCalled();
  });

  it.each(invalidResponses)("lanza backend-unreachable con %s", async (_label, mutate) => {
    const report = makeReport();
    mutate(report);
    const port: ExplainInsights = vi.fn(async () => report);

    const error = await captureInsightsError(explainInsights(port, "resumen-ventas"));

    expect(error.kind).toBe("backend-unreachable");
  });
});