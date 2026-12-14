export type PeriodsRequestErrorKind = "backend-unreachable" | "invalid-request";

export class PeriodsRequestError extends Error {
  readonly kind: PeriodsRequestErrorKind;
  readonly cause?: unknown;

  constructor(kind: PeriodsRequestErrorKind, cause?: unknown) {
    super(kind);
    this.name = "PeriodsRequestError";
    this.kind = kind;
    this.cause = cause;
  }
}
