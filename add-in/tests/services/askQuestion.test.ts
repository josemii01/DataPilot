import { describe, expect, it, vi } from "vitest";
import type { ChatAnswer, ChatRequest } from "../../src/shared/chat";
import type { SheetPayload } from "../../src/shared/sheetPayload";
import { askQuestion, buildChatRequest, type AskQuestion } from "../../src/services/askQuestion";
import { ChatRequestError } from "../../src/services/chatRequestError";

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

function makeAnswer(): ChatAnswer {
  return {
    question: "¿Cuántas celdas vacías hay?",
    answer: "Celdas vacías: 0. Fuente: calidad del resumen calculado de Ventas.",
    source: "resumen-calculado",
    figures: [
      {
        id: "quality.empty-cell",
        source: "quality",
        label: "Celdas vacías",
        value: "0",
        number: 0,
      },
    ],
  };
}

type AnswerMutation = [string, (answer: ChatAnswer) => void];

const invalidResponses: AnswerMutation[] = [
  [
    "answer que no es texto",
    (answer) => {
      answer.answer = 42 as unknown as string;
    },
  ],
  [
    "figures que no es matriz",
    (answer) => {
      answer.figures = "sin matriz" as unknown as ChatAnswer["figures"];
    },
  ],
  [
    "figura con source fuera del catálogo",
    (answer) => {
      answer.figures[0].source = "otro" as unknown as "quality";
    },
  ],
  [
    "figura sin value",
    (answer) => {
      delete (answer.figures[0] as Partial<ChatAnswer["figures"][number]>).value;
    },
  ],
  [
    "source fuera del catálogo",
    (answer) => {
      answer.source = "gpt" as unknown as ChatAnswer["source"];
    },
  ],
];

async function captureChatError(promise: Promise<unknown>): Promise<ChatRequestError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ChatRequestError);
    return error as ChatRequestError;
  }
  throw new Error("Se esperaba un ChatRequestError y la petición terminó bien");
}

describe("buildChatRequest", () => {
  it("compone la petición con la referencia vigente y la pregunta", () => {
    // RF-03 / ronda 4: la petición exige la referencia del resumen cacheado;
    // el payload de la hoja no participa en la construcción.
    const request = buildChatRequest(null, "¿Cuántas celdas vacías hay?", undefined, undefined, true, {
      summaryReference: "resumen-ventas",
    });

    expect(Object.keys(request).sort()).toEqual(["question", "summaryReference"]);
    expect(request.summaryReference).toBe("resumen-ventas");
    expect(request.question).toBe("¿Cuántas celdas vacías hay?");
  });

  it("recorta la referencia como el backend la exige no vacía", () => {
    const request = buildChatRequest(null, "¿Cuántas celdas vacías hay?", undefined, undefined, true, {
      summaryReference: "  resumen-ventas  ",
    });

    expect(request.summaryReference).toBe("resumen-ventas");
  });

  it("nunca transporta la rejilla ni la granularidad", () => {
    // RNF-02: la configuración viaja en la referencia que devolvieron
    // /analyze o /periods; granularidad, intervalos y rejilla no van al chat.
    const payload = makePayload();
    const request = buildChatRequest(
      payload,
      "¿Cuál es el total?",
      "quarter",
      {
        currentStart: "2026-01-01",
        currentEnd: "2026-03-31",
        previousStart: "2025-10-01",
        previousEnd: "2025-12-31",
      },
      true,
      { summaryReference: "resumen-ventas" }
    );

    expect(Object.keys(request as unknown as Record<string, unknown>).sort()).toEqual([
      "question",
      "summaryReference",
    ]);
  });

  it("transporta previousEvidenceId y truncated con la referencia", () => {
    const request = buildChatRequest(
      null,
      "¿y en febrero?",
      undefined,
      undefined,
      true,
      {
        summaryReference: "resumen-ventas",
        previousEvidenceId: " periods.latest.current-value ",
        truncated: true,
      }
    );

    expect(request.summaryReference).toBe("resumen-ventas");
    expect(request.previousEvidenceId).toBe("periods.latest.current-value");
    expect(request.truncated).toBe(true);
  });

  it("un previousEvidenceId vacío no se envía", () => {
    const request = buildChatRequest(
      null,
      "¿Cuántas celdas vacías hay?",
      undefined,
      undefined,
      true,
      { summaryReference: "resumen-ventas", previousEvidenceId: "   " }
    );

    expect(request.previousEvidenceId).toBeUndefined();
    expect(request.summaryReference).toBe("resumen-ventas");
  });

  it("sin referencia vigente lanza el error del contrato y no compone la petición con la rejilla", () => {
    expect(() =>
      buildChatRequest(makePayload(), "¿Cuántas celdas vacías hay?")
    ).toThrow("Falta summaryReference");
  });

  it("una referencia vacía o con espacios tampoco sirve", () => {
    expect(() =>
      buildChatRequest(makePayload(), "¿Cuántas celdas vacías hay?", undefined, undefined, true, {
        summaryReference: "   ",
      })
    ).toThrow("Falta summaryReference");
  });
});

describe("askQuestion", () => {
  it("envía la pregunta al puerto y devuelve la respuesta", async () => {
    const answer = makeAnswer();
    const requests: ChatRequest[] = [];
    const port: AskQuestion = vi.fn(async (request) => {
      requests.push(request);
      return answer;
    });

    const result = await askQuestion(port, null, answer.question, undefined, undefined, true, {
      summaryReference: "resumen-ventas",
    });

    expect(port).toHaveBeenCalledTimes(1);
    expect(requests[0].question).toBe(answer.question);
    expect(requests[0].summaryReference).toBe("resumen-ventas");
    expect(result).toBe(answer);
  });

  it("sin referencia vigente no llama al puerto y lanza invalid-request", async () => {
    // RNF-02 / CB-02: mientras el panel no tiene referencia para la
    // configuración activa, la pregunta no viaja al motor.
    const port: AskQuestion = vi.fn(async () => makeAnswer());

    const error = await captureChatError(askQuestion(port, makePayload(), "¿Cuántas celdas?"));

    expect(error.kind).toBe("invalid-request");
    expect(port).not.toHaveBeenCalled();
  });

  it("acepta la fuente resumen-sin-cifra sin rechazarla", async () => {
    // RF-19 / escenario 19: el respaldo sin cifra determinista es una respuesta
    // válida del chat, no un error de motor.
    const answer: ChatAnswer = {
      question: "¿De qué color es la hoja?",
      answer: "Sobre Ventas puedo responder con estas cifras: Filas de datos (6).",
      figures: [],
      source: "resumen-sin-cifra",
    };
    const port: AskQuestion = vi.fn(async () => answer);

    const result = await askQuestion(port, null, answer.question, undefined, undefined, true, {
      summaryReference: "resumen-ventas",
    });

    expect(result).toBe(answer);
    expect(result.source).toBe("resumen-sin-cifra");
  });

  it("no transporta la granularidad elegida: la lleva la referencia", async () => {
    const requests: ChatRequest[] = [];
    const port: AskQuestion = vi.fn(async (request) => {
      requests.push(request);
      return makeAnswer();
    });

    await askQuestion(port, null, "¿Cuál es el total?", "year", null, true, {
      summaryReference: "resumen-ventas",
    });

    expect(Object.keys(requests[0] as unknown as Record<string, unknown>).sort()).toEqual([
      "question",
      "summaryReference",
    ]);
  });

  it("envía el contexto de conversación al puerto", async () => {
    // Ronda 3: referencia, evidencia anterior y recorte viajan con la
    // pregunta; la rejilla no viaja de nuevo.
    const requests: ChatRequest[] = [];
    const port: AskQuestion = vi.fn(async (request) => {
      requests.push(request);
      return makeAnswer();
    });

    await askQuestion(port, null, "¿y en febrero?", undefined, undefined, true, {
      summaryReference: "resumen-ventas",
      previousEvidenceId: "periods.latest.current-value",
      truncated: true,
    });

    expect(requests[0].summaryReference).toBe("resumen-ventas");
    expect(requests[0].previousEvidenceId).toBe("periods.latest.current-value");
    expect(requests[0].truncated).toBe(true);
  });

  it.each(invalidResponses)("lanza backend-unreachable con %s", async (_label, mutate) => {
    const answer = makeAnswer();
    mutate(answer);
    const port: AskQuestion = vi.fn(async () => answer);

    const error = await captureChatError(
      askQuestion(port, null, "¿Cuántas celdas?", undefined, undefined, true, {
        summaryReference: "resumen-ventas",
      })
    );

    expect(error.kind).toBe("backend-unreachable");
    expect(error.name).toBe("ChatRequestError");
  });

  it("traduce el fallo del puerto conservando la causa", async () => {
    const cause = new Error("Ollama caído");
    const port: AskQuestion = vi.fn(async () => {
      throw cause;
    });

    const error = await captureChatError(
      askQuestion(port, null, "¿Cuántas celdas?", undefined, undefined, true, {
        summaryReference: "resumen-ventas",
      })
    );

    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBe(cause);
  });

  it("propaga el ChatRequestError del puerto sin reenvolverlo", async () => {
    const original = new ChatRequestError("backend-unreachable", new Error("origen"));
    const port: AskQuestion = vi.fn(async () => {
      throw original;
    });

    await expect(
      askQuestion(port, null, "¿Cuántas celdas?", undefined, undefined, true, {
        summaryReference: "resumen-ventas",
      })
    ).rejects.toBe(original);
  });
});

describe("ChatRequestError", () => {
  it("lleva el nombre, el kind y la causa", () => {
    const cause = new Error("sin motor");
    const error = new ChatRequestError("backend-unreachable", cause);

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("ChatRequestError");
    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBe(cause);
    expect(error.message).toBe("backend-unreachable");
  });
});
