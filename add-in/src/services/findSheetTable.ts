import type { SheetPayload } from "../shared/sheetPayload";

export const SHEET_TABLE_MAX_ROWS = 50;
export const SHEET_TABLE_MAX_COLUMNS = 20;

export type SheetTable = {
  rows: string[][];
  shownRowCount: number;
  shownColumnCount: number;
};

export function findSheetTable(payload: SheetPayload): SheetTable {
  const rows = payload.text
    .slice(0, SHEET_TABLE_MAX_ROWS)
    .map((row) => row.slice(0, SHEET_TABLE_MAX_COLUMNS));

  return {
    rows,
    shownRowCount: Math.min(payload.rowCount, SHEET_TABLE_MAX_ROWS),
    shownColumnCount: Math.min(payload.columnCount, SHEET_TABLE_MAX_COLUMNS),
  };
}
