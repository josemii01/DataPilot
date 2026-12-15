/* global self, window, MessageEvent */

/** Respuesta del worker: el texto JSON o el motivo del fallo. */
export type SheetJsonReply = { json: string } | { error: string };

/** Convierte el cuerpo recibido en texto JSON. */
export function serializeSheetJson(body: unknown): string {
  const json = JSON.stringify(body);
  if (json === undefined) {
    throw new Error("El cuerpo no se puede serializar como JSON");
  }
  return json;
}

function isDedicatedWorker(): boolean {
  return typeof self !== "undefined" && typeof window === "undefined";
}

// El worker recibe el cuerpo clonado y devuelve su texto JSON. Así el
// `JSON.stringify` de una rejilla grande no bloquea el hilo del panel.
if (isDedicatedWorker()) {
  self.addEventListener("message", (event: MessageEvent) => {
    let reply: SheetJsonReply;
    try {
      reply = { json: serializeSheetJson(event.data) };
    } catch (error) {
      reply = { error: error instanceof Error ? error.message : String(error) };
    }
    (self as unknown as { postMessage: (message: unknown) => void }).postMessage(reply);
  });
}
