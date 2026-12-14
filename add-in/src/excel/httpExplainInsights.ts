import type { ExplainInsights } from "../services/explainInsights";
import { InsightsRequestError } from "../services/insightsRequestError";
import type { ExplainInsightsRequest, InsightsReport } from "../shared/sheetInsights";
import { withoutFormulas } from "../shared/sheetPayload";
import { BACKEND_URL, postJson } from "./postJson";

export const INSIGHTS_ENDPOINT = `${BACKEND_URL}/insights`;

export const httpExplainInsights: ExplainInsights = async (
  payload: ExplainInsightsRequest
): Promise<InsightsReport> =>
  postJson(
    "/insights",
    { ...withoutFormulas(payload), hasHeader: payload.hasHeader },
    (kind, cause) => new InsightsRequestError(kind, cause)
  );
