export type InsightsRequestErrorKind =
  | "backend-unreachable"
  | "invalid-request"
  | "stale-summary";

export class InsightsRequestError extends Error {
  readonly kind: InsightsRequestErrorKind;
  readonly cause?: unknown;

  constructor(kind: InsightsRequestErrorKind, cause?: unknown) {
    super(kind);
    this.name = "InsightsRequestError";
    this.kind = kind;
    this.cause = cause;
  }
}
