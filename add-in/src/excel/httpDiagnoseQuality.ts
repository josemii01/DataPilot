import type { DiagnoseQuality } from "../services/diagnoseQuality";
import { QualityRequestError } from "../services/qualityRequestError";
import type { SheetQuality } from "../shared/sheetQuality";
import { BACKEND_URL, postJson } from "./postJson";

export const QUALITY_ENDPOINT = `${BACKEND_URL}/quality`;

export const httpDiagnoseQuality: DiagnoseQuality = async ({
  payload,
  hasHeader,
}): Promise<SheetQuality> =>
  postJson(
    "/quality",
    { ...payload, hasHeader },
    (kind, cause) => new QualityRequestError(kind, cause)
  );
