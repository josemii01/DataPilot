import { describe, expect, it } from "vitest";
import { SheetReadError } from "../../src/services/sheetReadError";

describe("SheetReadError", () => {
  it("expone los códigos empty-sheet e invalid-range", () => {
    const empty = new SheetReadError("empty-sheet");
    const invalid = new SheetReadError("invalid-range");

    expect(empty.kind).toBe("empty-sheet");
    expect(invalid.kind).toBe("invalid-range");
    expect(empty.name).toBe("SheetReadError");
    expect(empty).toBeInstanceOf(Error);
    expect(empty.message).toBe("empty-sheet");
  });

  it("conserva la causa cuando se traduce un fallo", () => {
    const cause = new Error("falló la lectura");
    const error = new SheetReadError("invalid-range", cause);

    expect(error.cause).toBe(cause);
  });

  it("no lleva causa si no se pasa ninguna", () => {
    expect(new SheetReadError("empty-sheet").cause).toBeUndefined();
  });
});
