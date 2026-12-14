export type ProfileRequestErrorKind = "backend-unreachable" | "invalid-request";

export class ProfileRequestError extends Error {
  readonly kind: ProfileRequestErrorKind;
  readonly cause?: unknown;

  constructor(kind: ProfileRequestErrorKind, cause?: unknown) {
    super(kind);
    this.name = "ProfileRequestError";
    this.kind = kind;
    this.cause = cause;
  }
}
