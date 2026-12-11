import type { SheetCellValue, SheetPayload } from "../shared/sheetPayload";

export type HeaderState = "certain" | "ambiguous" | "none";

function isNonEmptyText(value: SheetCellValue | undefined): boolean {
  return typeof value === "string" && value.trim() !== "";
}

function hasSingleTypeBelowHeader(
  values: SheetCellValue[][],
  column: number,
  rowCount: number
): boolean {
  const types = new Set<string>();
  for (let row = 1; row < rowCount; row += 1) {
    const value = values[row]?.[column];
    if (value === null || value === undefined) {
      continue;
    }
    types.add(typeof value);
    if (types.size > 1) {
      return false;
    }
  }
  return true;
}

export function detectHeader(payload: SheetPayload): HeaderState {
  if (payload.rowCount <= 1) {
    return "none";
  }

  const firstRow = payload.values[0] ?? [];
  for (let column = 0; column < payload.columnCount; column += 1) {
    if (!isNonEmptyText(firstRow[column])) {
      return "ambiguous";
    }
  }

  for (let column = 0; column < payload.columnCount; column += 1) {
    if (!hasSingleTypeBelowHeader(payload.values, column, payload.rowCount)) {
      return "ambiguous";
    }
  }

  return "certain";
}
