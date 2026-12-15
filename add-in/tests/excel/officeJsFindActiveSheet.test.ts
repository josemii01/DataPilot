import { afterEach, describe, expect, it, vi } from "vitest";
import { SheetReadError } from "../../src/services/sheetReadError";
import {
  MAX_SHEET_CELLS,
  MAX_SHEET_ROWS,
  officeJsFindActiveSheet,
} from "../../src/excel/officeJsFindActiveSheet";
import type { SheetCellValue, SheetPayload } from "../../src/shared/sheetPayload";

type FakeExcelOptions = {
  isNull?: boolean;
  syncError?: Error;
  rowCount?: number;
  columnCount?: number;
  resizedAddress?: string;
};

function makeFakeExcel(options: FakeExcelOptions = {}) {
  const values: SheetCellValue[][] = [
    ["Nombre", "Edad"],
    ["Ana", 30],
    [null, true],
  ];
  const usedRange: {
    load: ReturnType<typeof vi.fn>;
    isNullObject: boolean;
    address: string;
    values: SheetCellValue[][];
    text: string[][];
    formulas: string[][];
    rowCount: number;
    columnCount: number;
    getAbsoluteResizedRange?: (rows: number, columns: number) => unknown;
  } = {
    load: vi.fn(),
    isNullObject: options.isNull ?? false,
    address: "'Datos'!A1:B3",
    values,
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
    rowCount: options.rowCount ?? 3,
    columnCount: options.columnCount ?? 2,
  };

  const source = {
    load: vi.fn(),
    address: options.resizedAddress ?? "'Datos'!A1:B3",
    values,
    text: usedRange.text,
    formulas: usedRange.formulas,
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

  return { excel, sheet, usedRange, source, context };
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

  it("lee la dirección de una pieza y la rejilla de otra, y devuelve los siete campos", async () => {
    const fake = makeFakeExcel();
    vi.stubGlobal("Excel", fake.excel);

    const payload = await officeJsFindActiveSheet();

    expect(fake.sheet.getUsedRangeOrNullObject).toHaveBeenCalledWith(true);
    expect(fake.sheet.load).toHaveBeenCalledWith("name");
    // Primera lectura: solo dirección y dimensiones para decidir el recorte.
    expect(fake.usedRange.load).toHaveBeenNthCalledWith(1, ["address", "rowCount", "columnCount"]);
    expect(fake.usedRange.getAbsoluteResizedRange).toBeUndefined();
    // Segunda lectura: la rejilla completa, sin recorte porque la hoja cabe.
    expect(fake.usedRange.load).toHaveBeenNthCalledWith(2, ["values", "text", "formulas"]);
    expect(fake.context.sync).toHaveBeenCalledTimes(2);
    const expected: SheetPayload = {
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
    };
    expect(payload).toEqual(expected);
    expect(payload.truncation).toBeUndefined();
  });

  it("recorta una hoja por encima del tope de filas y avisa con la dimensión usada", async () => {
    const fake = makeFakeExcel({
      rowCount: MAX_SHEET_ROWS + 1,
      columnCount: 1,
      resizedAddress: "'Datos'!A1:A50000",
    });
    vi.stubGlobal("Excel", fake.excel);
    const resized = vi.fn(() => fake.source);
    fake.usedRange.getAbsoluteResizedRange = resized;

    const payload = await officeJsFindActiveSheet();

    expect(resized).toHaveBeenCalledWith(MAX_SHEET_ROWS, 1);
    expect(fake.source.load).toHaveBeenCalledWith(["address", "values", "text", "formulas"]);
    expect(payload.address).toBe("'Datos'!A1:A50000");
    expect(payload.rowCount).toBe(MAX_SHEET_ROWS);
    expect(payload.truncation).toEqual({
      usedRowCount: MAX_SHEET_ROWS + 1,
      maxRows: MAX_SHEET_ROWS,
      maxCells: MAX_SHEET_CELLS,
    });
  });

  it("recorta por celdas cuando pocas columnas grandes superan el tope de celdas", async () => {
    const fake = makeFakeExcel({
      rowCount: MAX_SHEET_ROWS,
      columnCount: 100,
      resizedAddress: "'Datos'!A1:CV5000",
    });
    vi.stubGlobal("Excel", fake.excel);
    const resized = vi.fn(() => fake.source);
    fake.usedRange.getAbsoluteResizedRange = resized;

    const payload = await officeJsFindActiveSheet();

    // 500.000 celdas / 100 columnas = 5.000 filas conservadas.
    expect(resized).toHaveBeenCalledWith(5_000, 100);
    // La dirección describe el rango leído, no el usedRange completo.
    expect(payload.address).toBe("'Datos'!A1:CV5000");
    expect(payload.rowCount).toBe(5_000);
    expect(payload.truncation).toEqual({
      usedRowCount: MAX_SHEET_ROWS,
      maxRows: MAX_SHEET_ROWS,
      maxCells: MAX_SHEET_CELLS,
    });
  });

  it("no avisa de recorte con una hoja justo en el tope de filas", async () => {
    const fake = makeFakeExcel({ rowCount: MAX_SHEET_ROWS, columnCount: 1 });
    vi.stubGlobal("Excel", fake.excel);
    const resized = vi.fn(() => fake.source);
    fake.usedRange.getAbsoluteResizedRange = resized;

    const payload = await officeJsFindActiveSheet();

    expect(resized).not.toHaveBeenCalled();
    expect(payload.rowCount).toBe(MAX_SHEET_ROWS);
    expect(payload.truncation).toBeUndefined();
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
