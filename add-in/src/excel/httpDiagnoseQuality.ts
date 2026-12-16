import type { DiagnoseQuality } from "../services/diagnoseQuality";
import { QualityRequestError } from "../services/qualityRequestError";
import type { SheetQuality } from "../shared/sheetQuality";
import { BACKEND_URL, type BaseRequestKind, postJson } from "./postJson";

export const QUALITY_ENDPOINT = `${BACKEND_URL}/quality`;

export const httpDiagnoseQuality: DiagnoseQuality = async ({
  payload,
  hasHeader,
}): Promise<SheetQuality> =>
  postJson(
    "/quality",
    { ...payload, hasHeader },
    (kind: BaseRequestKind, cause?: unknown) => new QualityRequestError(kind, cause)
  );
