import type { DetectAnomalies } from "../services/detectAnomalies";
import { AnomaliesRequestError } from "../services/anomaliesRequestError";
import type { DetectAnomaliesRequest, SheetAnomalies } from "../shared/sheetAnomalies";
import { BACKEND_URL, postJson } from "./postJson";

export const ANOMALIES_ENDPOINT = `${BACKEND_URL}/anomalies`;

export const httpDetectAnomalies: DetectAnomalies = async (
  request: DetectAnomaliesRequest
): Promise<SheetAnomalies> =>
  postJson("/anomalies", request, (kind, cause) => new AnomaliesRequestError(kind, cause));
