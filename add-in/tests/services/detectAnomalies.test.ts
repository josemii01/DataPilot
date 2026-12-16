import { describe, expect, it, vi } from "vitest";
import type { SheetPayload } from "../../src/shared/sheetPayload";
import type {
  Anomaly,
  AnomalyThresholdOverrides,
  DetectAnomaliesRequest,
  SheetAnomalies,
} from "../../src/shared/sheetAnomalies";
import { AnomaliesRequestError } from "../../src/services/anomaliesRequestError";
import { detectAnomalies } from "../../src/services/detectAnomalies";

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

function makeAnomalies(): SheetAnomalies {
  return {
    sheetName: "Ventas",
    address: "A1:C13",
    anomalyCount: 1,
    anomalies: [
      {
        column: "unidades",
        columnIndex: 2,
        row: 13,
        value: 500,
        method: "iqr",
        deviation: 490,
        reason: "El valor 500 se aleja 490 de la mediana 10.",
      },
      {
        column: "unidades",
        columnIndex: 2,
        row: 13,
        value: 500,
        method: "moving-average",
        deviation: 490,
        reason: "El valor 500 se aleja 490 de la media móvil 10 de la ventana de 3 valores.",
      },
    ],
  };
}

type AnomalyMutation = [string, (anomalies: SheetAnomalies) => void];

const invalidResponses: AnomalyMutation[] = [
  [
    "sheetName que no es texto",
    (anomalies) => {
      anomalies.sheetName = 42 as unknown as string;
    },
  ],
  [
    "address ausente",
    (anomalies) => {
      delete (anomalies as Partial<SheetAnomalies>).address;
    },
  ],
  [
    "anomalies que no es matriz",
    (anomalies) => {
      anomalies.anomalies = "sin matriz" as unknown as Anomaly[];
    },
  ],
  [
    "anomalía que no es objeto",
    (anomalies) => {
      anomalies.anomalies[0] = "iqr" as unknown as Anomaly;
    },
  ],
  [
    "method fuera del catálogo",
    (anomalies) => {
      (anomalies.anomalies[0] as { method: string }).method = "median";
    },
  ],
  [
    "row que no es entero",
    (anomalies) => {
      anomalies.anomalies[0].row = 1.5;
    },
  ],
  [
    "row por debajo de uno",
    (anomalies) => {
      anomalies.anomalies[0].row = 0;
    },
  ],
  [
    "value que no es número",
    (anomalies) => {
      anomalies.anomalies[0].value = "500" as unknown as number;
    },
  ],
  [
    "deviation que no es número",
    (anomalies) => {
      anomalies.anomalies[0].deviation = "490" as unknown as number;
    },
  ],
  [
    "column que no es texto",
    (anomalies) => {
      anomalies.anomalies[0].column = 4 as unknown as string;
    },
  ],
  [
    "columnIndex que no es entero",
    (anomalies) => {
      anomalies.anomalies[0].columnIndex = 1.5;
    },
  ],
  [
    "columnIndex por debajo de cero",
    (anomalies) => {
      anomalies.anomalies[0].columnIndex = -1;
    },
  ],
  [
    "reason ausente",
    (anomalies) => {
      delete (anomalies.anomalies[0] as Partial<Anomaly>).reason;
    },
  ],
];

async function captureAnomaliesError(promise: Promise<unknown>): Promise<AnomaliesRequestError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AnomaliesRequestError);
    return error as AnomaliesRequestError;
  }
  throw new Error("Se esperaba un AnomaliesRequestError y la detección terminó bien");
}

describe("detectAnomalies", () => {
  it("compone el request con los siete campos del payload y hasHeader", async () => {
    const payload = makePayload();
    const anomalies = makeAnomalies();
    const requests: DetectAnomaliesRequest[] = [];
    const port = vi.fn(async (request: DetectAnomaliesRequest) => {
      requests.push(request);
      return anomalies;
    });

    const result = await detectAnomalies(port, { payload, hasHeader: true });

    expect(port).toHaveBeenCalledTimes(1);
    expect(requests[0]).toEqual({ ...payload, hasHeader: true });
    expect(Object.keys(requests[0]).sort()).toEqual([
      "address",
      "columnCount",
      "formulas",
      "hasHeader",
      "rowCount",
      "sheetName",
      "text",
      "values",
    ]);
    expect(result).toBe(anomalies);
  });

  it("pasa en el request solo los umbrales dados", async () => {
    const overrides: AnomalyThresholdOverrides = { zScoreThreshold: 5 };
    const requests: DetectAnomaliesRequest[] = [];
    const port = vi.fn(async (request: DetectAnomaliesRequest) => {
      requests.push(request);
      return makeAnomalies();
    });

    await detectAnomalies(port, { payload: makePayload(), hasHeader: true, overrides });

    expect(Object.keys(requests[0]).sort()).toEqual([
      "address",
      "columnCount",
      "formulas",
      "hasHeader",
      "rowCount",
      "sheetName",
      "text",
      "values",
      "zScoreThreshold",
    ]);
    expect(requests[0].zScoreThreshold).toBe(5);
  });

  it("devuelve la respuesta cuando tiene la forma del contrato", async () => {
    const anomalies = makeAnomalies();
    const port = vi.fn(async () => anomalies);

    const result = await detectAnomalies(port, { payload: makePayload(), hasHeader: true });

    expect(result).toBe(anomalies);
    expect(Object.keys(result).sort()).toEqual([
      "address",
      "anomalies",
      "anomalyCount",
      "sheetName",
    ]);
    for (const anomaly of result.anomalies) {
      expect(Object.keys(anomaly).sort()).toEqual([
        "column",
        "columnIndex",
        "deviation",
        "method",
        "reason",
        "row",
        "value",
      ]);
    }
  });

  it("acepta una respuesta sin hallazgos", async () => {
    const empty: SheetAnomalies = {
      sheetName: "Ventas",
      address: "A1:E4",
      anomalyCount: 0,
      anomalies: [],
    };
    const port = vi.fn(async () => empty);

    await expect(detectAnomalies(port, { payload: makePayload(), hasHeader: true })).resolves.toBe(
      empty
    );
  });

  it.each(invalidResponses)("lanza backend-unreachable con %s", async (_label, mutate) => {
    const anomalies = makeAnomalies();
    mutate(anomalies);
    const port = vi.fn(async () => anomalies);

    const error = await captureAnomaliesError(
      detectAnomalies(port, { payload: makePayload(), hasHeader: true })
    );

    expect(error.kind).toBe("backend-unreachable");
    expect(error.name).toBe("AnomaliesRequestError");
    expect(error.cause).toBeUndefined();
  });

  it("traduce el fallo del puerto como backend-unreachable conservando la causa", async () => {
    const cause = new Error("red caída");
    const port = vi.fn(async () => {
      throw cause;
    });

    const error = await captureAnomaliesError(
      detectAnomalies(port, { payload: makePayload(), hasHeader: true })
    );

    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBe(cause);
  });

  it("propaga el AnomaliesRequestError del puerto sin reenvolverlo", async () => {
    const original = new AnomaliesRequestError("backend-unreachable", new Error("origen"));
    const port = vi.fn(async () => {
      throw original;
    });

    await expect(detectAnomalies(port, { payload: makePayload(), hasHeader: true })).rejects.toBe(
      original
    );
  });
});

describe("AnomaliesRequestError", () => {
  it("lleva el nombre, el kind y la causa", () => {
    const cause = new Error("sin motor");
    const error = new AnomaliesRequestError("backend-unreachable", cause);

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("AnomaliesRequestError");
    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBe(cause);
    expect(error.message).toBe("backend-unreachable");
  });

  it("se lanza sin causa", () => {
    const error = new AnomaliesRequestError("backend-unreachable");

    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBeUndefined();
  });
});
