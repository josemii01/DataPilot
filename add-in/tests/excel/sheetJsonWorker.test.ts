import { afterEach, describe, expect, it, vi } from "vitest";
import type { SheetPayload } from "../../src/shared/sheetPayload";
import { httpAnalyze } from "../../src/excel/httpAnalyze";
import { serializeSheetJson } from "../../src/excel/sheetJsonWorker";

/* global Response */

function makePayload(): SheetPayload {
  return {
    sheetName: "Ventas",
    address: "A1:C2",
    values: [
      ["fecha", "producto", "unidades"],
      ["2026-01-03", "Teclado", 3],
    ],
    formulas: [
      ["", "", ""],
      ["", "", ""],
    ],
    text: [
      ["fecha", "producto", "unidades"],
      ["2026-01-03", "Teclado", "3"],
    ],
    rowCount: 2,
    columnCount: 3,
  };
}

function jsonResponse(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: vi.fn(async () => body),
  } as unknown as Response;
}

describe("sheetJsonWorker", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // RF-07 / escenario 10: el worker serializa el cuerpo con JSON.stringify.
  it("serializa el cuerpo como JSON.stringify", () => {
    const payload = makePayload();

    expect(serializeSheetJson(payload)).toBe(JSON.stringify(payload));
  });

  it("usan el texto que devuelve el worker como cuerpo de la petición", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse({}));
    vi.stubGlobal("fetch", fetchMock);
    const receivedBodies: unknown[] = [];

    class WorkerThatSerializes {
      onmessage: ((event: { data: unknown }) => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(public readonly url: URL) {}
      postMessage(body: unknown): void {
        receivedBodies.push(body);
        queueMicrotask(() => {
          this.onmessage?.({ data: { json: '{"from":"worker"}' } });
        });
      }
      terminate(): void {}
    }

    vi.stubGlobal("Worker", WorkerThatSerializes);

    await httpAnalyze({ payload: makePayload(), hasHeader: true });

    expect(receivedBodies).toEqual([{ ...makePayload(), hasHeader: true }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe('{"from":"worker"}');
  });

  // CB-05: sin worker disponible, la petición sale igual con el cuerpo
  // serializado en el hilo del panel.
  it("cae al hilo del panel cuando el worker no está disponible", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse({}));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("Worker", undefined);

    await httpAnalyze({ payload: makePayload(), hasHeader: true });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({ ...makePayload(), hasHeader: true })
    );
  });

  it("cae al hilo del panel cuando el worker falla", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse({}));
    vi.stubGlobal("fetch", fetchMock);

    class FailingWorker {
      onmessage: ((event: { data: unknown }) => void) | null = null;
      onerror: (() => void) | null = null;
      postMessage(_body: unknown): void {
        this.onerror?.();
      }
      terminate(): void {}
    }

    vi.stubGlobal("Worker", FailingWorker);

    await httpAnalyze({ payload: makePayload(), hasHeader: true });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({ ...makePayload(), hasHeader: true })
    );
  });

  it("cae al hilo del panel cuando el worker responde con un error", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse({}));
    vi.stubGlobal("fetch", fetchMock);

    class WorkerWithErrorResponse {
      onmessage: ((event: { data: unknown }) => void) | null = null;
      onerror: (() => void) | null = null;
      postMessage(_body: unknown): void {
        queueMicrotask(() => {
          this.onmessage?.({ data: { error: "El cuerpo no se puede serializar como JSON" } });
        });
      }
      terminate(): void {}
    }

    vi.stubGlobal("Worker", WorkerWithErrorResponse);

    await httpAnalyze({ payload: makePayload(), hasHeader: true });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({ ...makePayload(), hasHeader: true })
    );
  });

  it("cae al hilo del panel cuando el worker no se puede crear", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse({}));
    vi.stubGlobal("fetch", fetchMock);

    class UnavailableWorker {
      constructor() {
        throw new Error("no se pudo crear el worker");
      }
    }

    vi.stubGlobal("Worker", UnavailableWorker);

    await httpAnalyze({ payload: makePayload(), hasHeader: true });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({ ...makePayload(), hasHeader: true })
    );
  });
});
