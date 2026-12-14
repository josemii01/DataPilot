import type { ComparePeriods } from "../services/comparePeriods";
import { PeriodsRequestError } from "../services/periodsRequestError";
import type { ComparePeriodsRequest, SheetPeriodComparison } from "../shared/sheetPeriods";
import { withoutFormulas } from "../shared/sheetPayload";
import { BACKEND_URL, postJson } from "./postJson";

export const PERIODS_ENDPOINT = `${BACKEND_URL}/periods`;

export const httpComparePeriods: ComparePeriods = async (
  request: ComparePeriodsRequest
): Promise<SheetPeriodComparison> =>
  postJson(
    "/periods",
    { ...withoutFormulas(request), hasHeader: request.hasHeader },
    (kind, cause) => new PeriodsRequestError(kind, cause)
  );
