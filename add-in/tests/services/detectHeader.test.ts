import { describe, expect, it } from "vitest";
import type { SheetCellValue, SheetPayload } from "../../src/shared/sheetPayload";
import { detectHeader } from "../../src/services/detectHeader";

function makePayload(values: SheetCellValue[][]): SheetPayload {
  return {
    sheetName: "Datos",
    address: "'Datos'!A1",
    values,
    formulas: values.map((row) => row.map(() => "")),
    text: values.map((row) => row.map((cell) => (cell == null ? "" : String(cell)))),
    rowCount: values.length,
    columnCount: values[0]?.length ?? 0,
  };
}

const firstRowCells: Array<[string, SheetCellValue]> = [
  ["celda vacía", ""],
  ["celda en blanco", "   "],
  ["celda nula", null],
  ["celda de otro tipo", 42],
];

describe("detectHeader", () => {
  it("marca encabezado cierto con primera fila de textos y columnas de un único tipo", () => {
    const payload = makePayload([
      ["Nombre", "Edad", "Activo"],
      ["Ana", 30, true],
      ["Luis", 25, false],
    ]);

    expect(detectHeader(payload)).toBe("certain");
  });

  it.each(firstRowCells)("devuelve ambiguo con %s en la primera fila", (_label, cell) => {
    const payload = makePayload([
      ["Nombre", cell],
      ["Ana", 25],
    ]);

    expect(detectHeader(payload)).toBe("ambiguous");
  });

  it("devuelve ambiguo cuando la primera fila no pasa la regla", () => {
    const payload = makePayload([
      ["Nombre", 30],
      ["Ana", 25],
    ]);

    expect(detectHeader(payload)).toBe("ambiguous");
  });

  it("devuelve ambiguo con tipos mezclados en una columna", () => {
    const payload = makePayload([
      ["Nombre", "Edad"],
      ["Ana", 30],
      ["Luis", "veinticinco"],
    ]);
    const booleanMix = makePayload([["Activo"], [true], [1]]);

    expect(detectHeader(payload)).toBe("ambiguous");
    expect(detectHeader(booleanMix)).toBe("ambiguous");
  });

  it("una columna sin valores no nulos cumple la regla de tipo único", () => {
    const payload = makePayload([
      ["Nombre", "Notas"],
      ["Ana", null],
      ["Luis", null],
    ]);

    expect(detectHeader(payload)).toBe("certain");
  });

  it("una sola fila no tiene encabezado", () => {
    const onlyTexts = makePayload([["Nombre", "Edad"]]);
    const onlyNumbers = makePayload([[30, 25]]);

    expect(detectHeader(onlyTexts)).toBe("none");
    expect(detectHeader(onlyNumbers)).toBe("none");
  });
});
