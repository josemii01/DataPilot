import type { ExplainInsights } from "../services/explainInsights";
import { InsightsRequestError } from "../services/insightsRequestError";
import type { ExplainInsightsRequest, InsightsReport } from "../shared/sheetInsights";
import { BACKEND_URL, type RequestKind, postJson } from "./postJson";

export const INSIGHTS_ENDPOINT = `${BACKEND_URL}/insights`;

const mapInsightsClientError = (status: number) =>
  status === 404 ? ("stale-summary" as const) : undefined;

export const httpExplainInsights: ExplainInsights = async (
  request: ExplainInsightsRequest
): Promise<InsightsReport> =>
  postJson(
    "/insights",
    request,
    (kind: RequestKind, cause?: unknown) => new InsightsRequestError(kind, cause),
    mapInsightsClientError
  );
