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
  it("compone el payload de siete campos con la pregunta", () => {
    const payload = makePayload();
    const request = buildChatRequest(payload, "¿Cuántas celdas vacías hay?");

    expect(Object.keys(request).sort()).toEqual([
      "address",
      "columnCount",
      "formulas",
      "hasHeader",
      "question",
      "rowCount",
      "sheetName",
      "text",
      "values",
    ]);
    expect(request.question).toBe("¿Cuántas celdas vacías hay?");
    expect(request.sheetName).toBe(payload.sheetName);
    expect(request.values).toBe(payload.values);
  });

  it("añade la granularidad cuando se da", () => {
    const request = buildChatRequest(makePayload(), "¿Cuál es el total?", "quarter");

    expect(request.granularity).toBe("quarter");
    expect(Object.keys(request)).toContain("question");
  });

  it("añade los intervalos cuando se dan", () => {
    const request = buildChatRequest(makePayload(), "¿Cuál es el total?", undefined, {
      currentStart: "2026-01-01",
      currentEnd: "2026-03-31",
      previousStart: "2025-10-01",
      previousEnd: "2025-12-31",
    });

    expect(request.intervals).toEqual({
      currentStart: "2026-01-01",
      currentEnd: "2026-03-31",
      previousStart: "2025-10-01",
      previousEnd: "2025-12-31",
    });
    expect(request.question).toBe("¿Cuál es el total?");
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

    const result = await askQuestion(port, makePayload(), answer.question);

    expect(port).toHaveBeenCalledTimes(1);
    expect(requests[0].question).toBe(answer.question);
    expect(result).toBe(answer);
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

    const result = await askQuestion(port, makePayload(), answer.question);

    expect(result).toBe(answer);
    expect(result.source).toBe("resumen-sin-cifra");
  });

  it("envía la granularidad elegida al puerto", async () => {
    const requests: ChatRequest[] = [];
    const port: AskQuestion = vi.fn(async (request) => {
      requests.push(request);
      return makeAnswer();
    });

    await askQuestion(port, makePayload(), "¿Cuál es el total?", "year");

    expect(requests[0].granularity).toBe("year");
  });

  it.each(invalidResponses)("lanza backend-unreachable con %s", async (_label, mutate) => {
    const answer = makeAnswer();
    mutate(answer);
    const port: AskQuestion = vi.fn(async () => answer);

    const error = await captureChatError(askQuestion(port, makePayload(), "¿Cuántas celdas?"));

    expect(error.kind).toBe("backend-unreachable");
    expect(error.name).toBe("ChatRequestError");
  });

  it("traduce el fallo del puerto conservando la causa", async () => {
    const cause = new Error("Ollama caído");
    const port: AskQuestion = vi.fn(async () => {
      throw cause;
    });

    const error = await captureChatError(askQuestion(port, makePayload(), "¿Cuántas celdas?"));

    expect(error.kind).toBe("backend-unreachable");
    expect(error.cause).toBe(cause);
  });

  it("propaga el ChatRequestError del puerto sin reenvolverlo", async () => {
    const original = new ChatRequestError("backend-unreachable", new Error("origen"));
    const port: AskQuestion = vi.fn(async () => {
      throw original;
    });

    await expect(askQuestion(port, makePayload(), "¿Cuántas celdas?")).rejects.toBe(original);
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
