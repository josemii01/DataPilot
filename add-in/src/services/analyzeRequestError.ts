export type AnalyzeRequestErrorKind = "backend-unreachable" | "invalid-request";

export class AnalyzeRequestError extends Error {
  readonly kind: AnalyzeRequestErrorKind;
  readonly cause?: unknown;

  constructor(kind: AnalyzeRequestErrorKind, cause?: unknown) {
    super(kind);
    this.name = "AnalyzeRequestError";
    this.kind = kind;
    this.cause = cause;
  }
}
