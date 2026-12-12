import type { DetectAnomalies } from "../services/detectAnomalies";
import { AnomaliesRequestError } from "../services/anomaliesRequestError";
import type { DetectAnomaliesRequest, SheetAnomalies } from "../shared/sheetAnomalies";

/* global fetch, Response */

export const ANOMALIES_ENDPOINT = "https://localhost:8000/anomalies";

export const httpDetectAnomalies: DetectAnomalies = async (
  request: DetectAnomaliesRequest
): Promise<SheetAnomalies> => {
  let response: Response;
  try {
    response = await fetch(ANOMALIES_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });
  } catch (error) {
    throw new AnomaliesRequestError("backend-unreachable", error);
  }

  if (!response.ok) {
    throw new AnomaliesRequestError("backend-unreachable");
  }

  try {
    return (await response.json()) as SheetAnomalies;
  } catch (error) {
    throw new AnomaliesRequestError("backend-unreachable", error);
  }
};
