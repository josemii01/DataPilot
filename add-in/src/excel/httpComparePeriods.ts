import type { ComparePeriods } from "../services/comparePeriods";
import { PeriodsRequestError } from "../services/periodsRequestError";
import type { ComparePeriodsRequest, SheetPeriodComparison } from "../shared/sheetPeriods";
import { BACKEND_URL, postJson } from "./postJson";

export const PERIODS_ENDPOINT = `${BACKEND_URL}/periods`;

export const httpComparePeriods: ComparePeriods = async (
  request: ComparePeriodsRequest
): Promise<SheetPeriodComparison> =>
  postJson("/periods", request, (kind, cause) => new PeriodsRequestError(kind, cause));
