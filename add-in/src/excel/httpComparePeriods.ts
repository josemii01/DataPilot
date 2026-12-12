import type { ComparePeriods } from "../services/comparePeriods";
import { PeriodsRequestError } from "../services/periodsRequestError";
import type { ComparePeriodsRequest, SheetPeriodComparison } from "../shared/sheetPeriods";

/* global fetch, Response */

export const PERIODS_ENDPOINT = "https://localhost:8000/periods";

export const httpComparePeriods: ComparePeriods = async (
  request: ComparePeriodsRequest
): Promise<SheetPeriodComparison> => {
  let response: Response;
  try {
    response = await fetch(PERIODS_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });
  } catch (error) {
    throw new PeriodsRequestError("backend-unreachable", error);
  }

  if (!response.ok) {
    throw new PeriodsRequestError("backend-unreachable");
  }

  try {
    return (await response.json()) as SheetPeriodComparison;
  } catch (error) {
    throw new PeriodsRequestError("backend-unreachable", error);
  }
};
