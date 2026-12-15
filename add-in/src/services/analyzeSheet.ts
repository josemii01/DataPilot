import type { SheetPayload } from "../shared/sheetPayload";
import type { AnalyzeResponse } from "../shared/sheetAnalyze";
import { AnalyzeRequestError } from "./analyzeRequestError";
import { isSheetPeriodComparison } from "./comparePeriods";
import { isSheetAnomalies } from "./detectAnomalies";
import { isSheetQuality } from "./diagnoseQuality";
import { isSheetProfile } from "./profileSheet";

export type AnalyzeSheetRequest = {
  payload: SheetPayload;
  hasHeader: boolean;
};

export type AnalyzeSheet = (request: AnalyzeSheetRequest) => Promise<AnalyzeResponse>;

function isAnalyzeResponse(value: unknown): value is AnalyzeResponse {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const { profile, quality, anomalies, periods, summaryReference } = value as Record<
    string,
    unknown
  >;
  return (
    typeof summaryReference === "string" &&
    summaryReference.trim() !== "" &&
    isSheetProfile(profile) &&
    isSheetQuality(quality) &&
    isSheetAnomalies(anomalies) &&
    isSheetPeriodComparison(periods)
  );
}

export async function analyzeSheet(
  port: AnalyzeSheet,
  request: AnalyzeSheetRequest
): Promise<AnalyzeResponse> {
  let result: AnalyzeResponse;
  try {
    result = await port(request);
  } catch (error) {
    if (error instanceof AnalyzeRequestError) {
      throw error;
    }
    throw new AnalyzeRequestError("backend-unreachable", error);
  }

  if (!isAnalyzeResponse(result)) {
    throw new AnalyzeRequestError("backend-unreachable");
  }
  return result;
}
