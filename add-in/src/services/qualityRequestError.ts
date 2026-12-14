export type QualityRequestErrorKind = "backend-unreachable" | "invalid-request";

export class QualityRequestError extends Error {
  readonly kind: QualityRequestErrorKind;
  readonly cause?: unknown;

  constructor(kind: QualityRequestErrorKind, cause?: unknown) {
    super(kind);
    this.name = "QualityRequestError";
    this.kind = kind;
    this.cause = cause;
  }
}
