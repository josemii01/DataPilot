import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { ChatAnswer } from "../../../src/shared/chat";
import type { SheetPayload } from "../../../src/shared/sheetPayload";
import type { ComparePeriodsOptions } from "../../../src/services/comparePeriods";
import { useChat, type AskQuestionPort } from "../../../src/taskpane/hooks/useChat";

function makePayload(): SheetPayload {
  return {
    sheetName: "Ventas",
    address: "A1:C4",
    values: [
      ["fecha", "unidades"],
      ["2026-02-01", 6],
      ["2026-03-01", 9],
    ],
    formulas: [[], [], []],
    text: [
      ["fecha", "unidades"],
      ["2026-02-01", "6"],
      ["2026-03-01", "9"],
    ],
    rowCount: 3,
    columnCount: 2,
  };
}

function makeAnswer(question = "¿Cuántas unidades se vendieron?"): ChatAnswer {
  return {
    question,
    answer: "Se vendieron 15 unidades según el resumen calculado.",
    figures: [],
    source: "resumen-calculado",
  };
}

function makeAnswerWithSuggestions(): ChatAnswer {
  return {
    ...makeAnswer(),
    suggestions: [
      {
        id: "profile.rows.mean",
        source: "profile",
        label: "Media de filas",
        value: "3",
        number: 3,
      },
    ],
  };
}

const options: ComparePeriodsOptions = { granularity: "year", intervals: null };

afterEach(cleanup);

describe("useChat", () => {
  it("devuelve un objeto con identidad estable entre renders sin cambios de estado", () => {
    const askQuestion = vi.fn();
    const { result, rerender } = renderHook(() => useChat(askQuestion));

    const first = result.current;
    rerender();
    rerender();

    expect(result.current).toBe(first);
  });

  it("conserva el texto de la pregunta tras ask y clear", async () => {
    const { result } = renderHook(() =>
      useChat(vi.fn(async () => makeAnswer()))
    );

    act(() => {
      result.current.setQuestion("¿Cuántas unidades se vendieron?");
    });
    await act(async () => {
      await result.current.ask(makePayload(), result.current.question, options);
    });
    expect(result.current.status).toBe("ready");
    expect(result.current.question).toBe("¿Cuántas unidades se vendieron?");

    act(() => {
      result.current.clear();
    });

    // RF-04: clear limpia la respuesta, no el texto escrito.
    expect(result.current.answer).toBeNull();
    expect(result.current.status).toBe("idle");
    expect(result.current.question).toBe("¿Cuántas unidades se vendieron?");
  });

  it("retry repite la última pregunta con las opciones que recibe", async () => {
    const askQuestion = vi.fn<AskQuestionPort>();
    askQuestion.mockRejectedValueOnce(new Error("motor caído"));
    askQuestion.mockResolvedValueOnce(makeAnswer());
    const { result } = renderHook(() => useChat(askQuestion));

    await act(async () => {
      await result.current.ask(makePayload(), "¿Cuántas unidades se vendieron?", options);
    });
    expect(result.current.status).toBe("backend-unreachable");

    await act(async () => {
      result.current.retry(makePayload(), options);
    });

    expect(askQuestion).toHaveBeenCalledTimes(2);
    expect(askQuestion).toHaveBeenLastCalledWith(
      expect.anything(),
      "¿Cuántas unidades se vendieron?",
      options
    );
    expect(result.current.status).toBe("ready");
  });

  it("añade cada respuesta al historial sin borrar los turnos anteriores", async () => {
    const { result } = renderHook(() =>
      useChat(vi.fn(async (_payload, question: string) => makeAnswer(question)))
    );

    await act(async () => {
      await result.current.ask(makePayload(), "¿Cuántas unidades se vendieron?", options);
    });
    await act(async () => {
      await result.current.ask(makePayload(), "¿Cuántas celdas vacías hay?", options);
    });

    expect(result.current.turns).toHaveLength(2);
    expect(result.current.turns[0]?.question).toBe("¿Cuántas unidades se vendieron?");
    expect(result.current.turns[1]?.question).toBe("¿Cuántas celdas vacías hay?");
    expect(result.current.status).toBe("ready");
  });

  it("un fallo de una nueva petición no borra el historial", async () => {
    const askQuestion = vi.fn<AskQuestionPort>();
    askQuestion.mockResolvedValueOnce(makeAnswer());
    askQuestion.mockRejectedValueOnce(new Error("motor caído"));
    const { result } = renderHook(() => useChat(askQuestion));

    await act(async () => {
      await result.current.ask(makePayload(), "¿Cuántas unidades se vendieron?", options);
    });
    await act(async () => {
      await result.current.ask(makePayload(), "¿Cuántas celdas vacías hay?", options);
    });

    expect(result.current.status).toBe("backend-unreachable");
    expect(result.current.turns).toHaveLength(1);
    expect(result.current.turns[0]?.question).toBe("¿Cuántas unidades se vendieron?");
  });
});
