import type { ExplainInsights } from "../services/explainInsights";
import { InsightsRequestError } from "../services/insightsRequestError";
import type { ExplainInsightsRequest, InsightsReport } from "../shared/sheetInsights";

/* global fetch, Response */

export const INSIGHTS_ENDPOINT = "https://localhost:8000/insights";

export const httpExplainInsights: ExplainInsights = async (
  payload: ExplainInsightsRequest
): Promise<InsightsReport> => {
  let response: Response;
  try {
    response = await fetch(INSIGHTS_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    throw new InsightsRequestError("backend-unreachable", error);
  }

  if (!response.ok) {
    throw new InsightsRequestError("backend-unreachable");
  }

  try {
    return (await response.json()) as InsightsReport;
  } catch (error) {
    throw new InsightsRequestError("backend-unreachable", error);
  }
};
