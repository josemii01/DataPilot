import type { ExplainInsights } from "../services/explainInsights";
import { InsightsRequestError } from "../services/insightsRequestError";
import type { ExplainInsightsRequest, InsightsReport } from "../shared/sheetInsights";
import { BACKEND_URL, postJson } from "./postJson";

export const INSIGHTS_ENDPOINT = `${BACKEND_URL}/insights`;

export const httpExplainInsights: ExplainInsights = async (
  payload: ExplainInsightsRequest
): Promise<InsightsReport> =>
  postJson("/insights", payload, (kind, cause) => new InsightsRequestError(kind, cause));
