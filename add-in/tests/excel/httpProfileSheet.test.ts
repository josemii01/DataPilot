import { afterEach, describe, expect, it, vi } from "vitest";
import { ProfileRequestError } from "../../src/services/profileRequestError";
import type { SheetPayload } from "../../src/shared/sheetPayload";
import type { SheetProfile } from "../../src/shared/sheetProfile";
import { httpProfileSheet, PROFILE_ENDPOINT } from "../../src/excel/httpProfileSheet";
import { withoutFormulas } from "../../src/shared/sheetPayload";

/* global Response */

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

function jsonResponse(profile: SheetProfile): Response {
  return {
    ok: true,
    status: 200,
    json: vi.fn(async () => profile),
  } as unknown as Response;
}

async function captureProfileError(promise: Promise<unknown>): Promise<ProfileRequestError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ProfileRequestError);
    return error as ProfileRequestError;
  }
  throw new Error("Se esperaba un ProfileRequestError y la petición terminó bien");
}

describe("httpProfileSheet", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("envía el payload de siete campos al endpoint por HTTPS", async () => {
    const payload = makePayload();
    const profile = makeProfile();
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse(profile));
    vi.stubGlobal("fetch", fetchMock);

    const result = await httpProfileSheet({ payload, hasHeader: true });

    expect(PROFILE_ENDPOINT).toBe("https://localhost:8000/profile");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      PROFILE_ENDPOINT,
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // RF-13: solo /quality envía formulas; /profile las omite.
        body: JSON.stringify({ ...withoutFormulas(payload), hasHeader: true }),
      })
    );
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).not.toHaveProperty("formulas");
    expect(Object.keys(payload).sort()).toEqual([
      "address",
      "columnCount",
      "formulas",
      "rowCount",
      "sheetName",
      "text",
      "values",
    ]);
    expect(result).toEqual(profile);
  });

  it("lanza backend-unreachable cuando la respuesta no es 2xx", async () => {
    const body = { json: vi.fn() };
    const response = { ok: false, status: 500, json: body.json } as unknown as Response;
    const fetchMock = vi.fn(async () => response);
    vi.stubGlobal("fetch", fetchMock);

    const error = await captureProfileError(
      httpProfileSheet({ payload: makePayload(), hasHeader: true })
    );

    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBeUndefined();
    expect(body.json).not.toHaveBeenCalled();
  });

  it("traduce el fallo de red como backend-unreachable conservando la causa", async () => {
    const cause = new Error("fetch failed: connect ECONNREFUSED");
    const fetchMock = vi.fn(async () => {
      throw cause;
    });
    vi.stubGlobal("fetch", fetchMock);

    const error = await captureProfileError(
      httpProfileSheet({ payload: makePayload(), hasHeader: true })
    );

    expect(error.kind).toBe("backend-unreachable");
    expect(error.name).toBe("ProfileRequestError");
    expect(error.cause).toBe(cause);
  });

  it("lanza backend-unreachable cuando el cuerpo no se puede leer", async () => {
    const cause = new SyntaxError("Unexpected token < in JSON");
    const response = {
      ok: true,
      status: 200,
      json: vi.fn(async () => {
        throw cause;
      }),
    } as unknown as Response;
    const fetchMock = vi.fn(async () => response);
    vi.stubGlobal("fetch", fetchMock);

    const error = await captureProfileError(
      httpProfileSheet({ payload: makePayload(), hasHeader: true })
    );

    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBe(cause);
  });
});
