import type { SheetPayload } from "../shared/sheetPayload";
import { PERIOD_COMPARISON_KINDS } from "../shared/sheetPeriods";
import type {
  ComparePeriodsRequest,
  PeriodComparison,
  PeriodComparisonKind,
  PeriodGranularity,
  PeriodIntervals,
  PeriodValue,
  SheetPeriodComparison,
  SheetPeriodsResult,
} from "../shared/sheetPeriods";
import { PeriodsRequestError } from "./periodsRequestError";

export type ComparePeriodsOptions = {
  granularity: PeriodGranularity;
  intervals?: PeriodIntervals | null;
  measureColumnIndex?: number;
};

export type ComparePeriodsInput = {
  payload: SheetPayload;
  hasHeader: boolean;
  options: ComparePeriodsOptions;
};

export type ComparePeriods = (request: ComparePeriodsRequest) => Promise<SheetPeriodComparison>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isNullableNumber(value: unknown): boolean {
  return value === null || typeof value === "number";
}

function isComparisonKind(value: unknown): value is PeriodComparisonKind {
  return (
    typeof value === "string" && PERIOD_COMPARISON_KINDS.includes(value as PeriodComparisonKind)
  );
}

function isPeriodValue(value: unknown): value is PeriodValue {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.period === "string" &&
    (value.value === null || typeof value.value === "number") &&
    isNonNegativeInteger(value.rows)
  );
}

function isPeriodComparison(value: unknown): value is PeriodComparison {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isComparisonKind(value.kind) &&
    isPeriodValue(value.current) &&
    isPeriodValue(value.previous) &&
    isNullableNumber(value.absoluteChange) &&
    isNullableNumber(value.percentageChange)
  );
}

function isColumnName(value: unknown): boolean {
  return value === null || typeof value === "string";
}

export function isSheetPeriodComparison(value: unknown): value is SheetPeriodComparison {
  if (!isRecord(value)) {
    return false;
  }
  const referenceIsValid =
    value.summaryReference === undefined ||
    (typeof value.summaryReference === "string" && value.summaryReference.trim() !== "");
  return (
    typeof value.sheetName === "string" &&
    typeof value.address === "string" &&
    isColumnName(value.dateColumn) &&
    isColumnName(value.measureColumn) &&
    Array.isArray(value.comparisons) &&
    value.comparisons.every(isPeriodComparison) &&
    referenceIsValid
  );
}

export function isSheetPeriodsResult(value: unknown): value is SheetPeriodsResult {
  if (!isSheetPeriodComparison(value)) {
    return false;
  }
  return typeof value.summaryReference === "string" && value.summaryReference.trim() !== "";
}

function buildRequest(
  payload: SheetPayload,
  hasHeader: boolean,
  options: ComparePeriodsOptions
): ComparePeriodsRequest {
  const request: ComparePeriodsRequest = {
    ...payload,
    hasHeader,
    granularity: options.granularity,
    intervals: options.intervals ?? null,
  };
  if (options.measureColumnIndex !== undefined) {
    request.measureColumnIndex = options.measureColumnIndex;
  }
  return request;
}

export async function comparePeriods(
  port: ComparePeriods,
  input: ComparePeriodsInput
): Promise<SheetPeriodComparison> {
  let comparison: SheetPeriodComparison;
  try {
    comparison = await port(buildRequest(input.payload, input.hasHeader, input.options));
  } catch (error) {
    if (error instanceof PeriodsRequestError) {
      throw error;
    }
    throw new PeriodsRequestError("backend-unreachable", error);
  }

  if (!isSheetPeriodsResult(comparison)) {
    throw new PeriodsRequestError("backend-unreachable");
  }
  return comparison;
}
