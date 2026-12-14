import { describe, expect, it } from "vitest";
import type { SheetPayload } from "../../src/shared/sheetPayload";
import { findSheetTable, SHEET_TABLE_MAX_COLUMNS, SHEET_TABLE_MAX_ROWS } from "../../src/services/findSheetTable";

function makeTextGrid(rowCount: number, columnCount: number): string[][] {
  return Array.from({ length: rowCount }, (_, row) =>
    Array.from({ length: columnCount }, (_, column) => `c${row + 1}-${column + 1}`)
  );
}

function makePayload(text: string[][]): SheetPayload {
  return {
    sheetName: "Datos",
    address: "'Datos'!A1",
    values: text.map((row) => row.map(() => null)),
    formulas: text.map((row) => row.map(() => "")),
    text,
    rowCount: text.length,
    columnCount: text[0]?.length ?? 0,
  };
}

describe("findSheetTable", () => {
  it("recorta a 50 filas y 20 columnas con recuentos", () => {
    expect(SHEET_TABLE_MAX_ROWS).toBe(50);
    expect(SHEET_TABLE_MAX_COLUMNS).toBe(20);

    const payload = makePayload(makeTextGrid(60, 25));
    const table = findSheetTable(payload);

    expect(table.shownRowCount).toBe(50);
    expect(table.shownColumnCount).toBe(20);
    expect(table.rows).toHaveLength(50);
    expect(table.rows.every((row) => row.length === 20)).toBe(true);
    expect(table.rows[49][19]).toBe("c50-20");
    expect(payload.text).toHaveLength(60);
    expect(payload.rowCount).toBe(60);
  });

  it("muestra la tabla completa dentro de los límites", () => {
    const text = makeTextGrid(3, 4);
    const table = findSheetTable(makePayload(text));

    expect(table.rows).toEqual(text);
    expect(table.shownRowCount).toBe(3);
    expect(table.shownColumnCount).toBe(4);
  });
});
