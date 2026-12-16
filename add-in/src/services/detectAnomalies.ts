import type { SheetPayload } from "../shared/sheetPayload";
import { ANOMALY_METHODS } from "../shared/sheetAnomalies";
import type {
  Anomaly,
  AnomalyMethod,
  AnomalyThresholdOverrides,
  DetectAnomaliesRequest,
  SheetAnomalies,
} from "../shared/sheetAnomalies";
import { AnomaliesRequestError } from "./anomaliesRequestError";

export type DetectAnomaliesInput = {
  payload: SheetPayload;
  hasHeader: boolean;
  overrides?: AnomalyThresholdOverrides;
};

export type DetectAnomalies = (request: DetectAnomaliesRequest) => Promise<SheetAnomalies>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isOneBasedRow(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1;
}

function isColumnIndex(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isAnomalyMethod(value: unknown): value is AnomalyMethod {
  return typeof value === "string" && ANOMALY_METHODS.includes(value as AnomalyMethod);
}

function isAnomaly(value: unknown): value is Anomaly {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.column === "string" &&
    isColumnIndex(value.columnIndex) &&
    isOneBasedRow(value.row) &&
    typeof value.value === "number" &&
    isAnomalyMethod(value.method) &&
    typeof value.deviation === "number" &&
    typeof value.reason === "string"
  );
}

export function isSheetAnomalies(value: unknown): value is SheetAnomalies {
  if (!isRecord(value)) {
    return false;
  }
  const anomalyCount = value.anomalyCount;
  return (
    typeof value.sheetName === "string" &&
    typeof value.address === "string" &&
    typeof anomalyCount === "number" &&
    Number.isInteger(anomalyCount) &&
    anomalyCount >= 0 &&
    Array.isArray(value.anomalies) &&
    value.anomalies.every(isAnomaly)
  );
}

function buildRequest(
  payload: SheetPayload,
  hasHeader: boolean,
  overrides?: AnomalyThresholdOverrides
): DetectAnomaliesRequest {
  const request: DetectAnomaliesRequest = { ...payload, hasHeader };
  if (overrides?.iqrFactor !== undefined) {
    request.iqrFactor = overrides.iqrFactor;
  }
  if (overrides?.zScoreThreshold !== undefined) {
    request.zScoreThreshold = overrides.zScoreThreshold;
  }
  if (overrides?.modifiedZScoreThreshold !== undefined) {
    request.modifiedZScoreThreshold = overrides.modifiedZScoreThreshold;
  }
  if (overrides?.movingAverageWindow !== undefined) {
    request.movingAverageWindow = overrides.movingAverageWindow;
  }
  if (overrides?.movingAverageThreshold !== undefined) {
    request.movingAverageThreshold = overrides.movingAverageThreshold;
  }
  return request;
}

export async function detectAnomalies(
  port: DetectAnomalies,
  input: DetectAnomaliesInput
): Promise<SheetAnomalies> {
  let anomalies: SheetAnomalies;
  try {
    anomalies = await port(buildRequest(input.payload, input.hasHeader, input.overrides));
  } catch (error) {
    if (error instanceof AnomaliesRequestError) {
      throw error;
    }
    throw new AnomaliesRequestError("backend-unreachable", error);
  }

  if (!isSheetAnomalies(anomalies)) {
    throw new AnomaliesRequestError("backend-unreachable");
  }
  return anomalies;
}
