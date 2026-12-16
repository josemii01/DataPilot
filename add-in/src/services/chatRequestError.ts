export type ChatRequestErrorKind =
  | "backend-unreachable"
  | "invalid-request"
  | "stale-summary";

export class ChatRequestError extends Error {
  readonly kind: ChatRequestErrorKind;
  readonly cause?: unknown;

  constructor(kind: ChatRequestErrorKind, cause?: unknown) {
    super(kind);
    this.name = "ChatRequestError";
    this.kind = kind;
    this.cause = cause;
  }
}
