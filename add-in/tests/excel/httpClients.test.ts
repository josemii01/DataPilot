import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatRequest } from "../../src/shared/chat";
import type { SheetPayload } from "../../src/shared/sheetPayload";
import { withoutFormulas } from "../../src/shared/sheetPayload";
import { CHAT_ENDPOINT, httpAskQuestion } from "../../src/excel/httpAskQuestion";
import { httpComparePeriods, PERIODS_ENDPOINT } from "../../src/excel/httpComparePeriods";
import { httpDetectAnomalies, ANOMALIES_ENDPOINT } from "../../src/excel/httpDetectAnomalies";
import { httpExplainInsights, INSIGHTS_ENDPOINT } from "../../src/excel/httpExplainInsights";
import type { ComparePeriodsRequest } from "../../src/shared/sheetPeriods";
import type { DetectAnomaliesRequest } from "../../src/shared/sheetAnomalies";
import type { ExplainInsightsRequest } from "../../src/shared/sheetInsights";

/* global Response */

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

function jsonResponse(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: vi.fn(async () => body),
  } as unknown as Response;
}

async function captureBody(call: () => Promise<unknown>): Promise<string> {
  let captured: string | undefined;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (...args: unknown[]) => {
      const init = args[1] as { body?: unknown } | undefined;
      captured = typeof init?.body === "string" ? init.body : undefined;
      return jsonResponse({});
    })
  );
  await call();
  if (typeof captured !== "string") {
    throw new Error("Se esperaba un cuerpo JSON en la petición");
  }
  return captured;
}

// RF-04 / escenario 4: el cuerpo sale solo de la expansión de
// `withoutFormulas`; el cliente no vuelve a escribir `hasHeader` encima.
describe("clientes HTTP", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("httpAskQuestion no duplica hasHeader en el cuerpo", async () => {
    const request: ChatRequest = { ...makePayload(), hasHeader: true, question: "¿Celdas vacías?" };
    const body = await captureBody(() => httpAskQuestion(request));

    expect(body).toBe(JSON.stringify(withoutFormulas(request)));
    expect(JSON.parse(body)).toEqual(withoutFormulas(request));
    expect(Object.keys(JSON.parse(body))).toEqual(Object.keys(withoutFormulas(request)));
  });

  it("httpComparePeriods no duplica hasHeader en el cuerpo", async () => {
    const request: ComparePeriodsRequest = {
      ...makePayload(),
      hasHeader: true,
      granularity: "month",
      intervals: null,
    };
    const body = await captureBody(() => httpComparePeriods(request));

    expect(body).toBe(JSON.stringify(withoutFormulas(request)));
    expect(JSON.parse(body)).toEqual(withoutFormulas(request));
  });

  it("httpDetectAnomalies no duplica hasHeader en el cuerpo", async () => {
    const request: DetectAnomaliesRequest = { ...makePayload(), hasHeader: true };
    const body = await captureBody(() => httpDetectAnomalies(request));

    expect(body).toBe(JSON.stringify(withoutFormulas(request)));
    expect(JSON.parse(body)).toEqual(withoutFormulas(request));
  });

  it("httpExplainInsights no duplica hasHeader en el cuerpo", async () => {
    const payload: ExplainInsightsRequest = { ...makePayload(), hasHeader: true };
    const body = await captureBody(() => httpExplainInsights(payload));

    expect(body).toBe(JSON.stringify(withoutFormulas(payload)));
    expect(JSON.parse(body)).toEqual(withoutFormulas(payload));
  });

  it("apunta a los cuatro endpoints del motor local", () => {
    expect(CHAT_ENDPOINT).toBe("https://localhost:8000/chat");
    expect(PERIODS_ENDPOINT).toBe("https://localhost:8000/periods");
    expect(ANOMALIES_ENDPOINT).toBe("https://localhost:8000/anomalies");
    expect(INSIGHTS_ENDPOINT).toBe("https://localhost:8000/insights");
  });
});
