import type { FindActiveSheet } from "../services/findActiveSheet";
import { SheetReadError } from "../services/sheetReadError";
import type { SheetCellValue, SheetPayload } from "../shared/sheetPayload";

/* global Excel */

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

export const officeJsFindActiveSheet: FindActiveSheet = async (): Promise<SheetPayload> => {
  try {
    return await Excel.run(async (context) => {
      const sheet = context.workbook.worksheets.getActiveWorksheet();
      const usedRange = sheet.getUsedRangeOrNullObject(true);
      sheet.load("name");
      usedRange.load(["values", "text", "formulas", "address", "rowCount", "columnCount"]);
      await context.sync();

      if (usedRange.isNullObject) {
        throw new SheetReadError("empty-sheet");
      }

      return {
        sheetName: sheet.name,
        address: usedRange.address,
        values: asValueGrid(usedRange.values),
        formulas: asStringGrid(usedRange.formulas),
        text: asStringGrid(usedRange.text),
        rowCount: usedRange.rowCount,
        columnCount: usedRange.columnCount,
      };
    });
  } catch (error) {
    if (error instanceof SheetReadError) {
      throw error;
    }
    throw new SheetReadError("invalid-range", error);
  }
};
