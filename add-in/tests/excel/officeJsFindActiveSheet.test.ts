import { afterEach, describe, expect, it, vi } from "vitest";
import { SheetReadError } from "../../src/services/sheetReadError";
import { officeJsFindActiveSheet } from "../../src/excel/officeJsFindActiveSheet";

type FakeExcelOptions = {
  isNull?: boolean;
  syncError?: Error;
};

function makeFakeExcel(options: FakeExcelOptions = {}) {
  const usedRange = {
    load: vi.fn(),
    isNullObject: options.isNull ?? false,
    address: "'Datos'!A1:B3",
    values: [
      ["Nombre", "Edad"],
      ["Ana", 30],
      [null, true],
    ],
    text: [
      ["Nombre", "Edad"],
      ["Ana", "30"],
      ["", "true"],
    ],
    formulas: [
      ["", ""],
      ["", ""],
      ["", ""],
    ],
    rowCount: 3,
    columnCount: 2,
  };

  const sheet = {
    name: "Datos",
    load: vi.fn(),
    getUsedRangeOrNullObject: vi.fn(() => usedRange),
  };

  const context = {
    workbook: {
      worksheets: {
        getActiveWorksheet: vi.fn(() => sheet),
      },
    },
    sync: vi.fn(() => (options.syncError ? Promise.reject(options.syncError) : Promise.resolve())),
  };

  const excel = {
    run: vi.fn((callback: (ctx: typeof context) => Promise<unknown>) => callback(context)),
  };

  return { excel, sheet, usedRange, context };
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

describe("officeJsFindActiveSheet", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("lee solo celdas visibles y devuelve los siete campos del contrato", async () => {
    const fake = makeFakeExcel();
    vi.stubGlobal("Excel", fake.excel);

    const payload = await officeJsFindActiveSheet();

    expect(fake.sheet.getUsedRangeOrNullObject).toHaveBeenCalledWith(true);
    expect(fake.sheet.load).toHaveBeenCalledWith("name");
    expect(fake.usedRange.load).toHaveBeenCalledWith([
      "values",
      "text",
      "formulas",
      "address",
      "rowCount",
      "columnCount",
    ]);
    expect(fake.context.sync).toHaveBeenCalledTimes(1);
    expect(payload).toEqual({
      sheetName: "Datos",
      address: "'Datos'!A1:B3",
      values: [
        ["Nombre", "Edad"],
        ["Ana", 30],
        [null, true],
      ],
      formulas: [
        ["", ""],
        ["", ""],
        ["", ""],
      ],
      text: [
        ["Nombre", "Edad"],
        ["Ana", "30"],
        ["", "true"],
      ],
      rowCount: 3,
      columnCount: 2,
    });
  });

  it("lanza empty-sheet cuando el rango usado es nulo", async () => {
    const fake = makeFakeExcel({ isNull: true });
    vi.stubGlobal("Excel", fake.excel);

    const error = await captureReadError(officeJsFindActiveSheet());

    expect(error.kind).toBe("empty-sheet");
  });

  it("lanza invalid-range con la causa cuando la lectura falla", async () => {
    const cause = new Error("falló context.sync");
    const fake = makeFakeExcel({ syncError: cause });
    vi.stubGlobal("Excel", fake.excel);

    const error = await captureReadError(officeJsFindActiveSheet());

    expect(error.kind).toBe("invalid-range");
    expect(error.cause).toBe(cause);
  });
});
