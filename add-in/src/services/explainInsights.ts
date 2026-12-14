import type { SheetPayload } from "../shared/sheetPayload";
import type { PeriodGranularity, PeriodIntervals } from "../shared/sheetPeriods";
import { INSIGHT_SOURCES } from "../shared/sheetInsights";
import type {
  ExplainInsightsRequest,
  Insight,
  InsightSource,
  InsightsReport,
} from "../shared/sheetInsights";
import { isEvidence, isRecord } from "./insightResponse";
import { InsightsRequestError } from "./insightsRequestError";

export type ExplainInsights = (request: ExplainInsightsRequest) => Promise<InsightsReport>;

export function buildInsightsRequest(
  payload: SheetPayload,
  granularity?: PeriodGranularity,
  intervals?: PeriodIntervals | null,
  hasHeader = true
): ExplainInsightsRequest {
  const request: ExplainInsightsRequest = { ...payload, hasHeader };
  if (granularity !== undefined) {
    request.granularity = granularity;
  }
  if (intervals !== undefined) {
    request.intervals = intervals;
  }
  return request;
}

function isInsightSource(value: unknown): value is InsightSource {
  return typeof value === "string" && INSIGHT_SOURCES.includes(value as InsightSource);
}

function isInsight(value: unknown): value is Insight {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.text === "string" &&
    Array.isArray(value.evidenceIds) &&
    value.evidenceIds.every((id: unknown) => typeof id === "string")
  );
}

function isInsightsReport(value: unknown): value is InsightsReport {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.sheetName === "string" &&
    typeof value.address === "string" &&
    Array.isArray(value.insights) &&
    value.insights.every(isInsight) &&
    Array.isArray(value.evidence) &&
    value.evidence.every(isEvidence) &&
    isInsightSource(value.source)
  );
}

export async function explainInsights(
  port: ExplainInsights,
  payload: SheetPayload,
  granularity?: PeriodGranularity,
  intervals?: PeriodIntervals | null,
  hasHeader = true
): Promise<InsightsReport> {
  let report: InsightsReport;
  try {
    report = await port(buildInsightsRequest(payload, granularity, intervals, hasHeader));
  } catch (error) {
    if (error instanceof InsightsRequestError) {
      throw error;
    }
    throw new InsightsRequestError("backend-unreachable", error);
  }

  if (!isInsightsReport(report)) {
    throw new InsightsRequestError("backend-unreachable");
  }
  return report;
}
