import type { FindActiveSheet } from "../services/findActiveSheet";
import { SheetReadError } from "../services/sheetReadError";
import type { SheetCellValue, SheetPayload } from "../shared/sheetPayload";

/* global Excel */

/** Tope de filas que el panel lee y envía al motor. */
export const MAX_SHEET_ROWS = 50_000;

/** Tope de celdas que el panel lee y envía al motor. */
export const MAX_SHEET_CELLS = 500_000;

function asStringGrid(grid: unknown): string[][] {
  if (!Array.isArray(grid)) {
    return [];
  }
  return grid.map((row) =>
    Array.isArray(row) ? row.map((cell) => (cell == null ? "" : String(cell))) : []
  );
}

function asValueGrid(grid: unknown): SheetCellValue[][] {
  if (!Array.isArray(grid)) {
    return [];
  }
  return grid.map((row) =>
    Array.isArray(row)
      ? row.map((cell): SheetCellValue => {
          if (cell == null) {
            return null;
          }
          if (typeof cell === "string" || typeof cell === "number" || typeof cell === "boolean") {
            return cell;
          }
          return String(cell);
        })
      : []
  );
}

/** Filas que caben en el tope sin pasar de filas ni de celdas. */
function rowsWithinLimit(rowCount: number, columnCount: number): number {
  if (rowCount <= MAX_SHEET_ROWS && rowCount * columnCount <= MAX_SHEET_CELLS) {
    return rowCount;
  }
  const rowsByCells = Math.floor(MAX_SHEET_CELLS / columnCount);
  return Math.max(1, Math.min(MAX_SHEET_ROWS, rowsByCells));
}

export const officeJsFindActiveSheet: FindActiveSheet = async (): Promise<SheetPayload> => {
  try {
    return await Excel.run(async (context) => {
      const sheet = context.workbook.worksheets.getActiveWorksheet();
      const usedRange = sheet.getUsedRangeOrNullObject(true);
      sheet.load("name");
      usedRange.load(["address", "rowCount", "columnCount"]);
      await context.sync();

      if (usedRange.isNullObject) {
        throw new SheetReadError("empty-sheet");
      }

      const usedRowCount = usedRange.rowCount;
      const columnCount = usedRange.columnCount;
      const keptRowCount = rowsWithinLimit(usedRowCount, columnCount);
      // Una hoja enorme no se carga entera: se lee la cabecera de la tabla y
      // el panel avisa de que el análisis usa solo esa parte.
      const truncated = keptRowCount < usedRowCount;
      const source = truncated
        ? usedRange.getAbsoluteResizedRange(keptRowCount, columnCount)
        : usedRange;
      source.load(
        truncated ? ["address", "values", "text", "formulas"] : ["values", "text", "formulas"]
      );
      await context.sync();

      const payload: SheetPayload = {
        sheetName: sheet.name,
        address: truncated ? source.address : usedRange.address,
        values: asValueGrid(source.values),
        formulas: asStringGrid(source.formulas),
        text: asStringGrid(source.text),
        rowCount: keptRowCount,
        columnCount,
      };
      if (truncated) {
        payload.truncation = {
          usedRowCount,
          maxRows: MAX_SHEET_ROWS,
          maxCells: MAX_SHEET_CELLS,
        };
      }
      return payload;
    });
  } catch (error) {
    if (error instanceof SheetReadError) {
      throw error;
    }
    throw new SheetReadError("invalid-range", error);
  }
};
