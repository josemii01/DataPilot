export type SheetReadErrorKind = "empty-sheet" | "invalid-range";

export class SheetReadError extends Error {
  readonly kind: SheetReadErrorKind;
  readonly cause?: unknown;

  constructor(kind: SheetReadErrorKind, cause?: unknown) {
    super(kind);
    this.name = "SheetReadError";
    this.kind = kind;
    this.cause = cause;
  }
}
