export type AnomaliesRequestErrorKind = "backend-unreachable" | "invalid-request";

export class AnomaliesRequestError extends Error {
  readonly kind: AnomaliesRequestErrorKind;
  readonly cause?: unknown;

  constructor(kind: AnomaliesRequestErrorKind, cause?: unknown) {
    super(kind);
    this.name = "AnomaliesRequestError";
    this.kind = kind;
    this.cause = cause;
  }
}
