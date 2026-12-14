export type SheetCellValue = string | number | boolean | null;

/** Recorte de la lectura: filas del rango usado que no llegan al motor. */
export type SheetTruncation = {
  usedRowCount: number;
  maxRows: number;
  maxCells: number;
};

export type SheetPayload = {
  sheetName: string;
  address: string;
  values: SheetCellValue[][];
  formulas: string[][];
  text: string[][];
  rowCount: number;
  columnCount: number;
  truncation?: SheetTruncation;
};

/** Payload sin la rejilla de fórmulas: solo el diagnóstico de calidad la usa. */
export function withoutFormulas<T extends SheetPayload>(payload: T): Omit<T, "formulas"> {
  const body: Record<string, unknown> = { ...payload };
  delete body.formulas;
  return body as Omit<T, "formulas">;
}
