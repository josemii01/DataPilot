import type { SheetPayload } from "../shared/sheetPayload";
import type { ColumnProfile, ColumnType, SheetProfile } from "../shared/sheetProfile";
import { ProfileRequestError } from "./profileRequestError";

export type ProfileSheetRequest = {
  payload: SheetPayload;
  hasHeader: boolean;
};

export type ProfileSheet = (request: ProfileSheetRequest) => Promise<SheetProfile>;

const COLUMN_TYPES: ColumnType[] = ["numeric", "categorical", "temporal"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isSampleValue(value: unknown): boolean {
  return typeof value === "number" || typeof value === "string";
}

function isCountEntry(value: unknown): boolean {
  return isRecord(value) && typeof value.value === "string" && isNonNegativeInteger(value.count);
}

function isNumericStatistics(value: Record<string, unknown>): boolean {
  return (
    typeof value.mean === "number" &&
    typeof value.median === "number" &&
    typeof value.min === "number" &&
    typeof value.max === "number" &&
    (value.std === null || typeof value.std === "number")
  );
}

function isCategoricalStatistics(value: Record<string, unknown>): boolean {
  return Array.isArray(value.counts) && value.counts.every(isCountEntry);
}

function isTemporalStatistics(value: Record<string, unknown>): boolean {
  return (
    (value.minDate === null || typeof value.minDate === "string") &&
    (value.maxDate === null || typeof value.maxDate === "string")
  );
}

function isStatisticsOfType(type: ColumnType, value: unknown): boolean {
  if (!isRecord(value)) {
    return false;
  }
  if (type === "numeric") {
    return isNumericStatistics(value);
  }
  if (type === "categorical") {
    return isCategoricalStatistics(value);
  }
  return isTemporalStatistics(value);
}

function isColumnProfile(value: unknown): value is ColumnProfile {
  if (!isRecord(value)) {
    return false;
  }
  const { name, type, uniqueCount, uniqueSample, statistics } = value;
  if (typeof name !== "string" || typeof type !== "string") {
    return false;
  }
  if (!COLUMN_TYPES.includes(type as ColumnType)) {
    return false;
  }
  if (!isNonNegativeInteger(uniqueCount)) {
    return false;
  }
  if (!Array.isArray(uniqueSample) || !uniqueSample.every(isSampleValue)) {
    return false;
  }
  return isStatisticsOfType(type as ColumnType, statistics);
}

export function isSheetProfile(value: unknown): value is SheetProfile {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.sheetName === "string" &&
    typeof value.address === "string" &&
    Array.isArray(value.columns) &&
    value.columns.every(isColumnProfile)
  );
}

export async function profileSheet(
  port: ProfileSheet,
  request: ProfileSheetRequest
): Promise<SheetProfile> {
  let profile: SheetProfile;
  try {
    profile = await port(request);
  } catch (error) {
    if (error instanceof ProfileRequestError) {
      throw error;
    }
    throw new ProfileRequestError("backend-unreachable", error);
  }

  if (!isSheetProfile(profile)) {
    throw new ProfileRequestError("backend-unreachable");
  }
  return profile;
}
