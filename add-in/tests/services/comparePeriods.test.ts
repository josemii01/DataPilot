import { describe, expect, it, vi } from "vitest";
import type { SheetPayload } from "../../src/shared/sheetPayload";
import type {
  ComparePeriodsRequest,
  PeriodComparison,
  PeriodIntervals,
  PeriodValue,
  SheetPeriodComparison,
} from "../../src/shared/sheetPeriods";
import { comparePeriods } from "../../src/services/comparePeriods";
import { PeriodsRequestError } from "../../src/services/periodsRequestError";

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

function makeIntervals(): PeriodIntervals {
  return {
    currentStart: "2026-01-01",
    currentEnd: "2026-01-31",
    previousStart: "2026-02-01",
    previousEnd: "2026-02-28",
  };
}

function makeComparison(): SheetPeriodComparison {
  return {
    sheetName: "Ventas",
    address: "A1:E7",
    dateColumn: "fecha",
    measureColumn: "unidades",
    comparisons: [
      {
        kind: "latest",
        current: { period: "2026-03", value: 9, rows: 1 },
        previous: { period: "2026-02", value: 6, rows: 2 },
        absoluteChange: 3,
        percentageChange: 50,
      },
      {
        kind: "intervals",
        current: { period: "2026-01-01..2026-01-31", value: 17, rows: 3 },
        previous: { period: "2026-02-01..2026-02-28", value: 6, rows: 2 },
        absoluteChange: 11,
        percentageChange: 183.33,
      },
    ],
    summaryReference: "resumen-ventas-mes",
  };
}

type ComparisonMutation = [string, (comparison: SheetPeriodComparison) => void];

const invalidComparisons: ComparisonMutation[] = [
  [
    "sheetName que no es texto",
    (comparison) => {
      comparison.sheetName = 42 as unknown as string;
    },
  ],
  [
    "address ausente",
    (comparison) => {
      delete (comparison as Partial<SheetPeriodComparison>).address;
    },
  ],
  [
    "dateColumn que no es texto ni nulo",
    (comparison) => {
      comparison.dateColumn = 42 as unknown as string;
    },
  ],
  [
    "measureColumn ausente",
    (comparison) => {
      delete (comparison as Partial<SheetPeriodComparison>).measureColumn;
    },
  ],
  [
    "comparisons que no es matriz",
    (comparison) => {
      comparison.comparisons = "sin matriz" as unknown as PeriodComparison[];
    },
  ],
  [
    "comparación que no es objeto",
    (comparison) => {
      comparison.comparisons[0] = "latest" as unknown as PeriodComparison;
    },
  ],
  [
    "kind fuera del catálogo",
    (comparison) => {
      (comparison.comparisons[0] as { kind: string }).kind = "weekly";
    },
  ],
  [
    "current ausente",
    (comparison) => {
      delete (comparison.comparisons[0] as Partial<PeriodComparison>).current;
    },
  ],
  [
    "current.period ausente",
    (comparison) => {
      delete (comparison.comparisons[0].current as Partial<PeriodValue>).period;
    },
  ],
  [
    "current.value que no es número ni nulo",
    (comparison) => {
      comparison.comparisons[0].current.value = "9" as unknown as number;
    },
  ],
  [
    "current.rows negativo",
    (comparison) => {
      comparison.comparisons[0].current.rows = -1;
    },
  ],
  [
    "current.rows fraccionario",
    (comparison) => {
      comparison.comparisons[0].current.rows = 1.5;
    },
  ],
  [
    "previous.rows que no es número",
    (comparison) => {
      comparison.comparisons[0].previous.rows = "2" as unknown as number;
    },
  ],
  [
    "absoluteChange ausente",
    (comparison) => {
      delete (comparison.comparisons[0] as Partial<PeriodComparison>).absoluteChange;
    },
  ],
  [
    "percentageChange que no es número ni nulo",
    (comparison) => {
      comparison.comparisons[0].percentageChange = "50" as unknown as number;
    },
  ],
];

async function capturePeriodsError(promise: Promise<unknown>): Promise<PeriodsRequestError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(PeriodsRequestError);
    return error as PeriodsRequestError;
  }
  throw new Error("Se esperaba un PeriodsRequestError y la comparación terminó bien");
}

describe("comparePeriods", () => {
  it("compone el request con la granularidad y los intervalos nulos por defecto", async () => {
    const payload = makePayload();
    const comparison = makeComparison();
    const requests: ComparePeriodsRequest[] = [];
    const port = vi.fn(async (request: ComparePeriodsRequest) => {
      requests.push(request);
      return comparison;
    });

    const result = await comparePeriods(port, {
      payload,
      hasHeader: true,
      options: { granularity: "month" },
    });

    expect(port).toHaveBeenCalledTimes(1);
    expect(requests[0]).toEqual({
      ...payload,
      hasHeader: true,
      granularity: "month",
      intervals: null,
    });
    expect(Object.keys(requests[0]).sort()).toEqual([
      "address",
      "columnCount",
      "formulas",
      "granularity",
      "hasHeader",
      "intervals",
      "rowCount",
      "sheetName",
      "text",
      "values",
    ]);
    expect(result).toBe(comparison);
  });

  it("pasa los intervalos elegidos en el request", async () => {
    const intervals = makeIntervals();
    const comparison = makeComparison();
    const requests: ComparePeriodsRequest[] = [];
    const port = vi.fn(async (request: ComparePeriodsRequest) => {
      requests.push(request);
      return comparison;
    });

    await comparePeriods(port, {
      payload: makePayload(),
      hasHeader: true,
      options: { granularity: "quarter", intervals },
    });

    expect(requests[0].granularity).toBe("quarter");
    expect(requests[0].intervals).toEqual(intervals);
  });

  it("devuelve la respuesta cuando tiene la forma del contrato", async () => {
    const comparison = makeComparison();
    const port = vi.fn(async () => comparison);

    const result = await comparePeriods(port, {
      payload: makePayload(),
      hasHeader: true,
      options: { granularity: "month" },
    });

    expect(result).toBe(comparison);
    expect(Object.keys(result).sort()).toEqual([
      "address",
      "comparisons",
      "dateColumn",
      "measureColumn",
      "sheetName",
      "summaryReference",
    ]);
    // RF-03 / ronda 4: la referencia devuelta por /periods queda disponible
    // para el chat con la configuración pedida.
    expect(result.summaryReference).toBe("resumen-ventas-mes");
    expect(result.comparisons.map((item) => item.kind)).toEqual(["latest", "intervals"]);
    for (const item of result.comparisons) {
      expect(Object.keys(item).sort()).toEqual([
        "absoluteChange",
        "current",
        "kind",
        "percentageChange",
        "previous",
      ]);
      expect(Object.keys(item.current).sort()).toEqual(["period", "rows", "value"]);
      expect(Object.keys(item.previous).sort()).toEqual(["period", "rows", "value"]);
    }
  });

  it("acepta las columnas y las cifras a nulo", async () => {
    const comparison = makeComparison();
    comparison.dateColumn = null;
    comparison.measureColumn = null;
    const [first] = comparison.comparisons;
    first.current.value = null;
    first.absoluteChange = null;
    first.percentageChange = null;
    const port = vi.fn(async () => comparison);

    await expect(
      comparePeriods(port, {
        payload: makePayload(),
        hasHeader: true,
        options: { granularity: "month" },
      })
    ).resolves.toBe(comparison);
  });

  it("acepta comparaciones vacías con las columnas a nulo", async () => {
    const comparison = makeComparison();
    comparison.comparisons = [];
    comparison.dateColumn = null;
    comparison.measureColumn = null;
    const port = vi.fn(async () => comparison);

    await expect(
      comparePeriods(port, {
        payload: makePayload(),
        hasHeader: true,
        options: { granularity: "year" },
      })
    ).resolves.toBe(comparison);
  });

  it("rechaza una respuesta sin la referencia del resumen", async () => {
    // Ronda 4: /periods debe devolver summaryReference para que el chat use
    // la configuración pedida; sin ella el resultado no es válido.
    const comparison = makeComparison();
    delete (comparison as Partial<SheetPeriodComparison>).summaryReference;
    const port = vi.fn(async () => comparison);

    const error = await capturePeriodsError(
      comparePeriods(port, {
        payload: makePayload(),
        hasHeader: true,
        options: { granularity: "month" },
      })
    );

    expect(error.kind).toBe("backend-unreachable");
  });

  it("rechaza una referencia solo con espacios", async () => {
    const comparison = makeComparison();
    comparison.summaryReference = "   ";
    const port = vi.fn(async () => comparison);

    const error = await capturePeriodsError(
      comparePeriods(port, {
        payload: makePayload(),
        hasHeader: true,
        options: { granularity: "month" },
      })
    );

    expect(error.kind).toBe("backend-unreachable");
  });

  it.each(invalidComparisons)("lanza backend-unreachable con %s", async (_label, mutate) => {
    const comparison = makeComparison();
    mutate(comparison);
    const port = vi.fn(async () => comparison);

    const error = await capturePeriodsError(
      comparePeriods(port, {
        payload: makePayload(),
        hasHeader: true,
        options: { granularity: "month" },
      })
    );

    expect(error.kind).toBe("backend-unreachable");
    expect(error.name).toBe("PeriodsRequestError");
    expect(error.cause).toBeUndefined();
  });

  it("traduce el fallo del puerto como backend-unreachable conservando la causa", async () => {
    const cause = new Error("red caída");
    const port = vi.fn(async () => {
      throw cause;
    });

    const error = await capturePeriodsError(
      comparePeriods(port, {
        payload: makePayload(),
        hasHeader: true,
        options: { granularity: "month" },
      })
    );

    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBe(cause);
  });

  it("propaga el PeriodsRequestError del puerto sin reenvolverlo", async () => {
    const original = new PeriodsRequestError("backend-unreachable", new Error("origen"));
    const port = vi.fn(async () => {
      throw original;
    });

    await expect(
      comparePeriods(port, {
        payload: makePayload(),
        hasHeader: true,
        options: { granularity: "month" },
      })
    ).rejects.toBe(original);
  });
});

describe("PeriodsRequestError", () => {
  it("lleva el nombre, el kind y la causa", () => {
    const cause = new Error("sin motor");
    const error = new PeriodsRequestError("backend-unreachable", cause);

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("PeriodsRequestError");
    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBe(cause);
    expect(error.message).toBe("backend-unreachable");
  });

  it("se lanza sin causa", () => {
    const error = new PeriodsRequestError("backend-unreachable");

    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBeUndefined();
  });
});
