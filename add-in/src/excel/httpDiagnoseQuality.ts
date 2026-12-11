import type { DiagnoseQuality } from "../services/diagnoseQuality";
import { QualityRequestError } from "../services/qualityRequestError";
import type { SheetQuality } from "../shared/sheetQuality";

/* global fetch, Response */

export const QUALITY_ENDPOINT = "https://localhost:8000/quality";

export const httpDiagnoseQuality: DiagnoseQuality = async (payload): Promise<SheetQuality> => {
  let response: Response;
  try {
    response = await fetch(QUALITY_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    throw new QualityRequestError("backend-unreachable", error);
  }

  if (!response.ok) {
    throw new QualityRequestError("backend-unreachable");
  }

  try {
    return (await response.json()) as SheetQuality;
  } catch (error) {
    throw new QualityRequestError("backend-unreachable", error);
  }
};
