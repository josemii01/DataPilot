/* global fetch, Response, AbortController, setTimeout, clearTimeout, Worker, URL, MessageEvent */

export const BACKEND_URL = "https://localhost:8000";

// Plazo del panel: 30 s más que el plazo por defecto del motor (60 s).
const REQUEST_TIMEOUT_MS = 90_000;

export type BaseRequestKind = "backend-unreachable" | "invalid-request";
export type RequestKind = BaseRequestKind | "stale-summary";

export type ErrorFactory = (kind: BaseRequestKind, cause?: unknown) => Error;
export type ExtendedErrorFactory = (kind: RequestKind, cause?: unknown) => Error;

type SheetJsonReply = { json: string } | { error: string };

function serializeOnMainThread(body: unknown): string {
  const json = JSON.stringify(body);
  if (json === undefined) {
    throw new Error("El cuerpo no se puede serializar como JSON");
  }
  return json;
}

function serializeInWorker(body: unknown): Promise<string> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./sheetJsonWorker.ts", import.meta.url));
    worker.onmessage = (event: MessageEvent<SheetJsonReply>) => {
      worker.terminate();
      const reply = event.data;
      if (reply && typeof reply === "object" && "json" in reply && typeof reply.json === "string") {
        resolve(reply.json);
      } else {
        reject(new Error("El worker no devolvió el cuerpo serializado"));
      }
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error("El worker de serialización falló"));
    };
    // El cuerpo viaja por clon estructurado, no compartido.
    worker.postMessage(body);
  });
}

// La serialización va al worker; si no existe o falla, se hace en el hilo del
// panel sin perder la petición.
async function serializeBody(body: unknown): Promise<string> {
  if (typeof Worker === "undefined") {
    return serializeOnMainThread(body);
  }
  try {
    return await serializeInWorker(body);
  } catch {
    return serializeOnMainThread(body);
  }
}

export type ClientErrorMapper = (status: number) => RequestKind | undefined;

function throwRequestError(
  makeError: ErrorFactory | ExtendedErrorFactory,
  kind: RequestKind,
  cause?: unknown
): never {
  throw (makeError as ExtendedErrorFactory)(kind, cause);
}

export async function postJson<T>(
  path: string,
  body: unknown,
  makeError: ErrorFactory | ExtendedErrorFactory,
  mapClientError?: ClientErrorMapper
): Promise<T> {
  let bodyText: string;
  try {
    bodyText = await serializeBody(body);
  } catch (error) {
    throwRequestError(makeError, "backend-unreachable", error);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(`${BACKEND_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: bodyText,
      signal: controller.signal,
    });
  } catch (error) {
    throwRequestError(makeError, "backend-unreachable", error);
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    if (response.status >= 400 && response.status < 500) {
      const mapped = mapClientError?.(response.status);
      throwRequestError(makeError, mapped ?? "invalid-request");
    }
    throwRequestError(makeError, "backend-unreachable");
  }

  try {
    return (await response.json()) as T;
  } catch (error) {
    throwRequestError(makeError, "backend-unreachable", error);
  }
}
