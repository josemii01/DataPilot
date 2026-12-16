import type { SheetPayload } from "../shared/sheetPayload";
import { QUALITY_ISSUE_TYPES } from "../shared/sheetQuality";
import type { QualityIssue, QualityIssueType, SheetQuality } from "../shared/sheetQuality";
import { QualityRequestError } from "./qualityRequestError";

export type DiagnoseQualityRequest = {
  payload: SheetPayload;
  hasHeader: boolean;
};

export type DiagnoseQuality = (request: DiagnoseQualityRequest) => Promise<SheetQuality>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isOneBasedRow(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1;
}

function isQualityIssueType(value: unknown): value is QualityIssueType {
  return typeof value === "string" && QUALITY_ISSUE_TYPES.includes(value as QualityIssueType);
}

function isQualityIssue(value: unknown): value is QualityIssue {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isQualityIssueType(value.type) &&
    typeof value.column === "string" &&
    isOneBasedRow(value.row) &&
    typeof value.reason === "string"
  );
}

function isQualitySummary(value: unknown): boolean {
  if (!isRecord(value)) {
    return false;
  }
  return QUALITY_ISSUE_TYPES.every((type) => isNonNegativeInteger(value[type]));
}

export function isSheetQuality(value: unknown): value is SheetQuality {
  if (!isRecord(value)) {
    return false;
  }
  const issueCount = value.issueCount;
  return (
    typeof value.sheetName === "string" &&
    typeof value.address === "string" &&
    isQualitySummary(value.summary) &&
    typeof issueCount === "number" &&
    Number.isInteger(issueCount) &&
    issueCount >= 0 &&
    Array.isArray(value.issues) &&
    value.issues.every(isQualityIssue)
  );
}

export async function diagnoseQuality(
  port: DiagnoseQuality,
  request: DiagnoseQualityRequest
): Promise<SheetQuality> {
  let quality: SheetQuality;
  try {
    quality = await port(request);
  } catch (error) {
    if (error instanceof QualityRequestError) {
      throw error;
    }
    throw new QualityRequestError("backend-unreachable", error);
  }

  if (!isSheetQuality(quality)) {
    throw new QualityRequestError("backend-unreachable");
  }
  return quality;
}
