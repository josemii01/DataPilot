import type { AnalyzeSheet } from "../services/analyzeSheet";
import { AnalyzeRequestError } from "../services/analyzeRequestError";
import type { AnalyzeRequest, AnalyzeResponse } from "../shared/sheetAnalyze";
import { BACKEND_URL, type BaseRequestKind, postJson } from "./postJson";

export const ANALYZE_ENDPOINT = `${BACKEND_URL}/analyze`;

export const httpAnalyze: AnalyzeSheet = async ({
  payload,
  hasHeader,
}): Promise<AnalyzeResponse> => {
  const request: AnalyzeRequest = { ...payload, hasHeader };
  return postJson<AnalyzeResponse>(
    "/analyze",
    request,
    (kind: BaseRequestKind, cause?: unknown) => new AnalyzeRequestError(kind, cause)
  );
};
