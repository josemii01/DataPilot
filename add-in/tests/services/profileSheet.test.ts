import { describe, expect, it, vi } from "vitest";
import type { SheetPayload } from "../../src/shared/sheetPayload";
import type { SheetProfile } from "../../src/shared/sheetProfile";
import { ProfileRequestError } from "../../src/services/profileRequestError";
import { profileSheet } from "../../src/services/profileSheet";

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

function makeProfile(): SheetProfile {
  return {
    sheetName: "Ventas",
    address: "A1:E4",
    columns: [
      {
        name: "fecha",
        type: "temporal",
        uniqueCount: 3,
        uniqueSample: ["2026-01-03", "2026-01-10", "2026-01-17"],
        statistics: { minDate: "2026-01-03", maxDate: "2026-01-17" },
      },
      {
        name: "producto",
        type: "categorical",
        uniqueCount: 2,
        uniqueSample: ["Teclado", "Ratón"],
        statistics: {
          counts: [
            { value: "Teclado", count: 2 },
            { value: "Ratón", count: 1 },
          ],
        },
      },
      {
        name: "unidades",
        type: "numeric",
        uniqueCount: 3,
        uniqueSample: [3, 10, 4],
        statistics: { mean: 5.5, median: 4, min: 3, max: 10, std: 3.5 },
      },
    ],
  };
}

type ProfileMutation = [string, (profile: SheetProfile) => void];

const invalidProfiles: ProfileMutation[] = [
  [
    "sheetName que no es texto",
    (profile) => {
      profile.sheetName = 42 as unknown as string;
    },
  ],
  [
    "address ausente",
    (profile) => {
      delete (profile as Partial<SheetProfile>).address;
    },
  ],
  [
    "columns que no es una matriz",
    (profile) => {
      profile.columns = "sin matriz" as unknown as SheetProfile["columns"];
    },
  ],
  [
    "nombre de columna que no es texto",
    (profile) => {
      profile.columns[0].name = 7 as unknown as string;
    },
  ],
  [
    "tipo fuera del contrato",
    (profile) => {
      (profile.columns[0] as { type: string }).type = "decimal";
    },
  ],
  [
    "uniqueCount negativo",
    (profile) => {
      profile.columns[0].uniqueCount = -1;
    },
  ],
  [
    "uniqueCount fraccionario",
    (profile) => {
      profile.columns[0].uniqueCount = 2.5;
    },
  ],
  [
    "uniqueSample que no es una matriz",
    (profile) => {
      profile.columns[0].uniqueSample = null as unknown as string[];
    },
  ],
  [
    "uniqueSample con booleano",
    (profile) => {
      profile.columns[0].uniqueSample = [true] as unknown as string[];
    },
  ],
  [
    "estadísticas numéricas sin mediana",
    (profile) => {
      const numeric = profile.columns[2] as { statistics: Record<string, unknown> };
      delete numeric.statistics.median;
    },
  ],
  [
    "desviación que no es número ni nula",
    (profile) => {
      const numeric = profile.columns[2] as { statistics: Record<string, unknown> };
      numeric.statistics.std = "alta";
    },
  ],
  [
    "recuento categórico con count negativo",
    (profile) => {
      const categorical = profile.columns[1] as {
        statistics: { counts: Array<{ count: number }> };
      };
      categorical.statistics.counts[0].count = -2;
    },
  ],
  [
    "recuento categórico sin value de texto",
    (profile) => {
      const categorical = profile.columns[1] as {
        statistics: { counts: Array<Record<string, unknown>> };
      };
      delete categorical.statistics.counts[0].value;
    },
  ],
  [
    "fecha mínima que no es texto ni nula",
    (profile) => {
      const temporal = profile.columns[0] as { statistics: Record<string, unknown> };
      temporal.statistics.minDate = 46000;
    },
  ],
  [
    "estadísticas que no corresponden al tipo",
    (profile) => {
      const categorical = profile.columns[1] as { statistics: unknown };
      categorical.statistics = { mean: 1, median: 1, min: 1, max: 1, std: null };
    },
  ],
  [
    "columna sin statistics",
    (profile) => {
      delete (profile.columns[0] as Partial<SheetProfile["columns"][number]>).statistics;
    },
  ],
];

async function captureProfileError(promise: Promise<unknown>): Promise<ProfileRequestError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ProfileRequestError);
    return error as ProfileRequestError;
  }
  throw new Error("Se esperaba un ProfileRequestError y el perfil terminó bien");
}

describe("profileSheet", () => {
  it("devuelve el perfil cuando la respuesta tiene la forma", async () => {
    const payload = makePayload();
    const profile = makeProfile();
    const port = vi.fn(async () => profile);

    const result = await profileSheet(port, { payload, hasHeader: true });

    expect(port).toHaveBeenCalledTimes(1);
    expect(port).toHaveBeenCalledWith({ payload, hasHeader: true });
    expect(result).toBe(profile);
    expect(result.columns).toHaveLength(3);
    expect(Object.keys(result).sort()).toEqual(["address", "columns", "sheetName"]);
  });

  it("acepta las tres columnas del contrato: temporal, categórica y numérica", async () => {
    const profile = makeProfile();
    const port = vi.fn(async () => profile);

    const result = await profileSheet(port, { payload: makePayload(), hasHeader: true });

    expect(result.columns.map((column) => column.type)).toEqual([
      "temporal",
      "categorical",
      "numeric",
    ]);
    expect(result.columns[0].statistics).toEqual({
      minDate: "2026-01-03",
      maxDate: "2026-01-17",
    });
    expect(result.columns[1].statistics).toEqual({
      counts: [
        { value: "Teclado", count: 2 },
        { value: "Ratón", count: 1 },
      ],
    });
    expect(result.columns[2].statistics).toEqual({
      mean: 5.5,
      median: 4,
      min: 3,
      max: 10,
      std: 3.5,
    });
  });

  it.each(invalidProfiles)("lanza backend-unreachable con %s", async (_label, mutate) => {
    const profile = makeProfile();
    mutate(profile);
    const port = vi.fn(async () => profile);

    const error = await captureProfileError(
      profileSheet(port, { payload: makePayload(), hasHeader: true })
    );

    expect(error.kind).toBe("backend-unreachable");
    expect(error.name).toBe("ProfileRequestError");
    expect(error.cause).toBeUndefined();
  });

  it("traduce el fallo del puerto como backend-unreachable conservando la causa", async () => {
    const cause = new Error("red caída");
    const port = vi.fn(async () => {
      throw cause;
    });

    const error = await captureProfileError(
      profileSheet(port, { payload: makePayload(), hasHeader: true })
    );

    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBe(cause);
  });

  it("propaga el ProfileRequestError del puerto sin reenvolverlo", async () => {
    const original = new ProfileRequestError("backend-unreachable", new Error("origen"));
    const port = vi.fn(async () => {
      throw original;
    });

    await expect(profileSheet(port, { payload: makePayload(), hasHeader: true })).rejects.toBe(
      original
    );
  });
});
