import type { ExplainInsights } from "../services/explainInsights";
import { InsightsRequestError } from "../services/insightsRequestError";
import type { ExplainInsightsRequest, InsightsReport } from "../shared/sheetInsights";

/* global fetch, Response, AbortController, setTimeout, clearTimeout */

export const INSIGHTS_ENDPOINT = "https://localhost:8000/insights";

// El panel espera 90 s: 30 s más que el plazo por defecto del motor (60 s).
// Si cambia DATAPILOT_OLLAMA_TIMEOUT, revisar este margen.
const REQUEST_TIMEOUT_MS = 90_000;

function _kindFor(status: number): "backend-unreachable" | "invalid-request" {
  // Un 4xx es una petición que el motor rechaza, no un motor caído.
  return status >= 400 && status < 500 ? "invalid-request" : "backend-unreachable";
}

export const httpExplainInsights: ExplainInsights = async (
  payload: ExplainInsightsRequest
): Promise<InsightsReport> => {
  let response: Response;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    response = await fetch(INSIGHTS_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (error) {
    throw new InsightsRequestError("backend-unreachable", error);
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new InsightsRequestError(_kindFor(response.status));
  }

  try {
    return (await response.json()) as InsightsReport;
  } catch (error) {
    throw new InsightsRequestError("backend-unreachable", error);
  }
};
