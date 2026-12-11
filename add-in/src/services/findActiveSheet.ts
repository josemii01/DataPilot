import type { SheetPayload } from "../shared/sheetPayload";
import { SheetReadError } from "./sheetReadError";

export type FindActiveSheet = () => Promise<SheetPayload>;

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1;
}

function hasGridShape(grid: unknown, rowCount: number, columnCount: number): boolean {
  return (
    Array.isArray(grid) &&
    grid.length === rowCount &&
    grid.every((row) => Array.isArray(row) && row.length === columnCount)
  );
}

function isReadablePayload(payload: SheetPayload): boolean {
  const { sheetName, address, values, formulas, text, rowCount, columnCount } = payload;
  return (
    typeof sheetName === "string" &&
    typeof address === "string" &&
    isPositiveInteger(rowCount) &&
    isPositiveInteger(columnCount) &&
    hasGridShape(values, rowCount, columnCount) &&
    hasGridShape(formulas, rowCount, columnCount) &&
    hasGridShape(text, rowCount, columnCount)
  );
}

export async function findActiveSheet(port: FindActiveSheet): Promise<SheetPayload> {
  const payload = await port();
  if (!isReadablePayload(payload)) {
    throw new SheetReadError("invalid-range");
  }
  return payload;
}
