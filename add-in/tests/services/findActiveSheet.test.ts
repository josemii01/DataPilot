import { describe, expect, it, vi } from "vitest";
import type { SheetPayload } from "../../src/shared/sheetPayload";
import { findActiveSheet } from "../../src/services/findActiveSheet";
import { SheetReadError } from "../../src/services/sheetReadError";

function makePayload(overrides: Partial<SheetPayload> = {}): SheetPayload {
  return {
    sheetName: "Datos",
    address: "'Datos'!A1:B3",
    values: [
      ["Nombre", "Edad"],
      ["Ana", 30],
      ["Luis", 25],
    ],
    formulas: [
      ["", ""],
      ["", ""],
      ["", ""],
    ],
    text: [
      ["Nombre", "Edad"],
      ["Ana", "30"],
      ["Luis", "25"],
    ],
    rowCount: 3,
    columnCount: 2,
    ...overrides,
  };
}

async function captureReadError(promise: Promise<unknown>): Promise<SheetReadError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(SheetReadError);
    return error as SheetReadError;
  }
  throw new Error("Se esperaba un SheetReadError y la lectura terminó bien");
}

const invalidPayloads: Array<[string, (payload: SheetPayload) => void]> = [
  [
    "rowCount en cero",
    (payload) => {
      payload.rowCount = 0;
    },
  ],
  [
    "columnCount en cero",
    (payload) => {
      payload.columnCount = 0;
    },
  ],
  [
    "rowCount fraccionario",
    (payload) => {
      payload.rowCount = 2.5;
    },
  ],
  [
    "rowCount ausente",
    (payload) => {
      delete (payload as Partial<SheetPayload>).rowCount;
    },
  ],
  [
    "values con menos filas",
    (payload) => {
      payload.values.pop();
    },
  ],
  [
    "values con filas más cortas",
    (payload) => {
      payload.values[0].pop();
    },
  ],
  [
    "formulas que no casan con los recuentos",
    (payload) => {
      payload.formulas.pop();
    },
  ],
  [
    "text que no casan con los recuentos",
    (payload) => {
      payload.text[1].pop();
    },
  ],
  [
    "sheetName que no es texto",
    (payload) => {
      payload.sheetName = 42 as unknown as string;
    },
  ],
  [
    "address que no es texto",
    (payload) => {
      payload.address = 7 as unknown as string;
    },
  ],
  [
    "values que no es una matriz",
    (payload) => {
      payload.values = "sin matriz" as unknown as SheetPayload["values"];
    },
  ],
];

describe("findActiveSheet", () => {
  it("entrega el payload del puerto con los siete campos del contrato", async () => {
    const payload = makePayload();
    const port = vi.fn(async () => payload);

    const result = await findActiveSheet(port);

    expect(port).toHaveBeenCalledTimes(1);
    expect(result).toBe(payload);
    expect(Object.keys(result).sort()).toEqual([
      "address",
      "columnCount",
      "formulas",
      "rowCount",
      "sheetName",
      "text",
      "values",
    ]);
  });

  it.each(invalidPayloads)("lanza invalid-range con %s", async (_label, mutate) => {
    const payload = makePayload();
    mutate(payload);
    const port = vi.fn(async () => payload);

    const error = await captureReadError(findActiveSheet(port));

    expect(error.kind).toBe("invalid-range");
  });

  it("propaga el fallo del puerto sin traducirlo", async () => {
    const failure = new Error("sin conexión con Office.js");
    const port = vi.fn(async () => {
      throw failure;
    });

    await expect(findActiveSheet(port)).rejects.toBe(failure);
  });
});
