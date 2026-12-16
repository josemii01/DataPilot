import { describe, expect, it, vi } from "vitest";
import type { SheetPayload } from "../../src/shared/sheetPayload";
import type { QualityIssue, QualitySummary, SheetQuality } from "../../src/shared/sheetQuality";
import { diagnoseQuality } from "../../src/services/diagnoseQuality";
import { QualityRequestError } from "../../src/services/qualityRequestError";

function makePayload(): SheetPayload {
  return {
    sheetName: "Ventas",
    address: "A1:E4",
    values: [
      ["fecha", "producto", "unidades"],
      ["2026-01-03", "Teclado", 3],
      ["2026-01-10", "Ratón", 10],
      ["2026-01-17", "Teclado", 4],
    ],
    formulas: [
      ["", "", ""],
      ["", "", ""],
      ["", "", ""],
      ["", "", ""],
    ],
    text: [
      ["fecha", "producto", "unidades"],
      ["2026-01-03", "Teclado", "3"],
      ["2026-01-10", "Ratón", "10"],
      ["2026-01-17", "Teclado", "4"],
    ],
    rowCount: 4,
    columnCount: 3,
  };
}

function makeQuality(): SheetQuality {
  return {
    sheetName: "Ventas",
    address: "A1:E4",
    summary: {
      "empty-cell": 2,
      "duplicate-row": 1,
      "excel-error": 1,
      "wrong-type": 0,
      "inconsistent-category": 0,
    },
    issueCount: 2,
    issues: [
      {
        type: "empty-cell",
        column: "unidades",
        row: 3,
        reason: "Celda vacía en la columna unidades",
      },
      {
        type: "duplicate-row",
        column: "",
        row: 4,
        reason: "La fila 4 repite la fila 2",
      },
    ],
  };
}

type QualityMutation = [string, (quality: SheetQuality) => void];

const invalidQualities: QualityMutation[] = [
  [
    "sheetName que no es texto",
    (quality) => {
      quality.sheetName = 42 as unknown as string;
    },
  ],
  [
    "address ausente",
    (quality) => {
      delete (quality as Partial<SheetQuality>).address;
    },
  ],
  [
    "summary ausente",
    (quality) => {
      delete (quality as Partial<SheetQuality>).summary;
    },
  ],
  [
    "summary sin la clave wrong-type",
    (quality) => {
      delete (quality.summary as Partial<QualitySummary>)["wrong-type"];
    },
  ],
  [
    "recuento negativo",
    (quality) => {
      quality.summary["empty-cell"] = -1;
    },
  ],
  [
    "recuento fraccionario",
    (quality) => {
      quality.summary["duplicate-row"] = 0.5;
    },
  ],
  [
    "recuento que no es número",
    (quality) => {
      quality.summary["excel-error"] = "2" as unknown as number;
    },
  ],
  [
    "issues que no es matriz",
    (quality) => {
      quality.issues = "sin matriz" as unknown as SheetQuality["issues"];
    },
  ],
  [
    "incidencia que no es objeto",
    (quality) => {
      quality.issues[0] = "empty-cell" as unknown as QualityIssue;
    },
  ],
  [
    "type fuera del contrato",
    (quality) => {
      (quality.issues[0] as { type: string }).type = "sin-tipo";
    },
  ],
  [
    "column que no es texto",
    (quality) => {
      quality.issues[0].column = 42 as unknown as string;
    },
  ],
  [
    "reason ausente",
    (quality) => {
      delete (quality.issues[0] as Partial<QualityIssue>).reason;
    },
  ],
  [
    "row negativo",
    (quality) => {
      quality.issues[1].row = -1;
    },
  ],
  [
    "row cero",
    (quality) => {
      quality.issues[1].row = 0;
    },
  ],
  [
    "row fraccionario",
    (quality) => {
      quality.issues[1].row = 2.5;
    },
  ],
  [
    "row que no es número",
    (quality) => {
      quality.issues[1].row = "4" as unknown as number;
    },
  ],
  [
    "row ausente",
    (quality) => {
      delete (quality.issues[1] as Partial<QualityIssue>).row;
    },
  ],
];

async function captureQualityError(promise: Promise<unknown>): Promise<QualityRequestError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(QualityRequestError);
    return error as QualityRequestError;
  }
  throw new Error("Se esperaba un QualityRequestError y el diagnóstico terminó bien");
}

describe("diagnoseQuality", () => {
  it("devuelve el diagnóstico cuando la respuesta tiene la forma", async () => {
    const payload = makePayload();
    const quality = makeQuality();
    const port = vi.fn(async () => quality);

    const result = await diagnoseQuality(port, { payload, hasHeader: true });

    expect(port).toHaveBeenCalledTimes(1);
    expect(port).toHaveBeenCalledWith({ payload, hasHeader: true });
    expect(result).toBe(quality);
    expect(Object.keys(result).sort()).toEqual([
      "address",
      "issueCount",
      "issues",
      "sheetName",
      "summary",
    ]);
    expect(Object.keys(result.summary).sort()).toEqual([
      "duplicate-row",
      "empty-cell",
      "excel-error",
      "inconsistent-category",
      "wrong-type",
    ]);
    expect(result.summary).toEqual({
      "empty-cell": 2,
      "duplicate-row": 1,
      "excel-error": 1,
      "wrong-type": 0,
      "inconsistent-category": 0,
    });
    for (const issue of result.issues) {
      expect(Object.keys(issue).sort()).toEqual(["column", "reason", "row", "type"]);
    }
  });

  it("acepta la columna vacía de la fila duplicada", async () => {
    const quality = makeQuality();
    const port = vi.fn(async () => quality);

    const result = await diagnoseQuality(port, { payload: makePayload(), hasHeader: true });

    const duplicate = result.issues.find((issue) => issue.type === "duplicate-row");
    expect(duplicate).toBeDefined();
    expect(duplicate?.column).toBe("");
    expect(duplicate?.row).toBe(4);
    expect(duplicate?.reason).toContain("fila 2");
  });

  it.each(invalidQualities)("lanza backend-unreachable con %s", async (_label, mutate) => {
    const quality = makeQuality();
    mutate(quality);
    const port = vi.fn(async () => quality);

    const error = await captureQualityError(
      diagnoseQuality(port, { payload: makePayload(), hasHeader: true })
    );

    expect(error.kind).toBe("backend-unreachable");
    expect(error.name).toBe("QualityRequestError");
    expect(error.cause).toBeUndefined();
  });

  it("traduce el fallo del puerto como backend-unreachable conservando la causa", async () => {
    const cause = new Error("red caída");
    const port = vi.fn(async () => {
      throw cause;
    });

    const error = await captureQualityError(
      diagnoseQuality(port, { payload: makePayload(), hasHeader: true })
    );

    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBe(cause);
  });

  it("propaga el QualityRequestError del puerto sin reenvolverlo", async () => {
    const original = new QualityRequestError("backend-unreachable", new Error("origen"));
    const port = vi.fn(async () => {
      throw original;
    });

    await expect(diagnoseQuality(port, { payload: makePayload(), hasHeader: true })).rejects.toBe(
      original
    );
  });
});

describe("QualityRequestError", () => {
  it("lleva el nombre, el kind y la causa", () => {
    const cause = new Error("sin motor");
    const error = new QualityRequestError("backend-unreachable", cause);

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("QualityRequestError");
    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBe(cause);
  });

  it("se lanza sin causa", () => {
    const error = new QualityRequestError("backend-unreachable");

    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBeUndefined();
  });
});
