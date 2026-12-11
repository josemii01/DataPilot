export type SheetCellValue = string | number | boolean | null;

export type SheetPayload = {
  sheetName: string;
  address: string;
  values: SheetCellValue[][];
  formulas: string[][];
  text: string[][];
  rowCount: number;
  columnCount: number;
};
