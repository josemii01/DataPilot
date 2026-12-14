import type { DetectAnomalies } from "../services/detectAnomalies";
import { AnomaliesRequestError } from "../services/anomaliesRequestError";
import type { DetectAnomaliesRequest, SheetAnomalies } from "../shared/sheetAnomalies";
import { withoutFormulas } from "../shared/sheetPayload";
import { BACKEND_URL, postJson } from "./postJson";

export const ANOMALIES_ENDPOINT = `${BACKEND_URL}/anomalies`;

export const httpDetectAnomalies: DetectAnomalies = async (
  request: DetectAnomaliesRequest
): Promise<SheetAnomalies> =>
  postJson(
    "/anomalies",
    { ...withoutFormulas(request), hasHeader: request.hasHeader },
    (kind, cause) => new AnomaliesRequestError(kind, cause)
  );
