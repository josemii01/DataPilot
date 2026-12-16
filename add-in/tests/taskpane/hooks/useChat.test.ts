import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

function makeAnswerWithSuggestions(question = "¿Cuántas unidades se vendieron?"): ChatAnswer {
  return {
    ...makeAnswer(question),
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

function makeAnswerWithFigure(): ChatAnswer {
  return {
    ...makeAnswer(),
    figures: [
      {
        id: "periods.latest.current-value",
        source: "periods",
        label: "Suma de unidades del último periodo 2026-03",
        value: "9",
        number: 9,
      },
    ],
  };
}

const options: ComparePeriodsOptions = { granularity: "year", intervals: null };

afterEach(cleanup);

// La persistencia en sessionStorage es global al entorno jsdom: sin esta
// limpieza, el historial escrito en un test se restaura en el siguiente.
beforeEach(() => {
  sessionStorage.clear();
});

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
    const { result } = renderHook(() => useChat(vi.fn(async () => makeAnswer())));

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

  it("restaura el historial de la hoja activa al desmontar y montar de nuevo el hook", async () => {
    const { result, unmount } = renderHook(() =>
      useChat(vi.fn(async (_payload, question: string) => makeAnswer(question)))
    );

    await act(async () => {
      await result.current.ask(makePayload(), "¿Cuántas unidades se vendieron?", options);
    });
    unmount();

    const { result: restored } = renderHook(() => useChat(vi.fn<AskQuestionPort>()));
    expect(restored.current.turns).toHaveLength(1);
    expect(restored.current.turns[0]?.question).toBe("¿Cuántas unidades se vendieron?");
    expect(restored.current.turns[0]?.answer.answer).toBe(makeAnswer().answer);
    expect(restored.current.turns[0]?.answer.source).toBe("resumen-calculado");
  });

  it("conserva el motivo del respaldo en los turnos restaurados", async () => {
    // RF-03 / ronda 2: el motivo viaja con el turno guardado y vuelve con él
    // al reabrir el panel; nunca se guardan cifras ni sugerencias.
    const conMotivo: ChatAnswer = {
      ...makeAnswer(),
      source: "resumen-sin-cifra",
      fallbackReason: "modelo-no-disponible",
    };
    const { result, unmount } = renderHook(() => useChat(vi.fn(async () => conMotivo)));

    await act(async () => {
      await result.current.ask(makePayload(), conMotivo.question, options);
    });
    expect(result.current.turns[0]?.answer.fallbackReason).toBe("modelo-no-disponible");
    unmount();

    const keys = Object.keys(sessionStorage);
    const sheetKey = keys.find((key) => key.startsWith("datapilot.chat.turns."));
    expect(sheetKey).toBeDefined();
    const stored = sessionStorage.getItem(sheetKey ?? "");
    expect(stored).toContain("modelo-no-disponible");
    expect(stored).not.toContain("figures");
    expect(stored).not.toContain("suggestions");

    const { result: restored } = renderHook(() => useChat(vi.fn<AskQuestionPort>()));
    expect(restored.current.turns).toHaveLength(1);
    expect(restored.current.turns[0]?.answer.fallbackReason).toBe("modelo-no-disponible");
    expect(restored.current.turns[0]?.answer.source).toBe("resumen-sin-cifra");
  });

  it("restaura el turno aunque el motivo guardado sea desconocido", () => {
    // Revisión de la PR: un fallbackReason futuro no debe borrar el historial.
    sessionStorage.setItem("datapilot.chat.active-sheet", "Ventas");
    sessionStorage.setItem(
      "datapilot.chat.turns.Ventas",
      JSON.stringify([
        {
          question: "¿Cuántas unidades se vendieron?",
          answer: {
            question: "¿Cuántas unidades se vendieron?",
            answer: "Suma de unidades en toda la hoja: 32.",
            source: "resumen-calculado",
            fallbackReason: "cifra-incompleta",
          },
        },
      ])
    );

    const { result } = renderHook(() => useChat(vi.fn<AskQuestionPort>()));

    expect(result.current.turns).toHaveLength(1);
    expect(result.current.turns[0]?.question).toBe("¿Cuántas unidades se vendieron?");
    expect(result.current.turns[0]?.answer.answer).toBe("Suma de unidades en toda la hoja: 32.");
    expect(result.current.turns[0]?.answer.fallbackReason).toBeUndefined();
  });

  it("no persiste cifras, sugerencias ni datos de la hoja: solo pregunta y respuesta con su fuente", async () => {
    const { result, unmount } = renderHook(() =>
      useChat(vi.fn(async (_payload, question: string) => makeAnswerWithSuggestions(question)))
    );

    await act(async () => {
      await result.current.ask(makePayload(), "¿Cuántas unidades se vendieron?", options);
    });
    unmount();

    const keys = Object.keys(sessionStorage);
    expect(keys.every((key) => key.startsWith("datapilot.chat."))).toBe(true);
    const sheetKey = keys.find((key) => key.startsWith("datapilot.chat.turns."));
    expect(sheetKey).toBeDefined();

    const stored: unknown = JSON.parse(sessionStorage.getItem(sheetKey ?? "") ?? "[]");
    expect(Array.isArray(stored)).toBe(true);
    const storedTurns = stored as { question: unknown; answer: Record<string, unknown> }[];
    for (const turn of storedTurns) {
      expect(Object.keys(turn)).toEqual(["question", "answer"]);
      expect(Object.keys(turn.answer).sort()).toEqual(["answer", "question", "source"]);
      expect("suggestions" in turn).toBe(false);
    }
    expect(sessionStorage.getItem(sheetKey ?? "")).not.toContain("2026-02-01");
    expect(sessionStorage.getItem(sheetKey ?? "")).not.toContain("columnCount");

    const { result: restored } = renderHook(() => useChat(vi.fn<AskQuestionPort>()));
    const turn = restored.current.turns[0];
    expect(turn).toBeDefined();
    expect(turn?.answer.figures).toEqual([]);
    expect(turn?.answer).not.toHaveProperty("suggestions");
  });

  it("cambiar de hoja borra el historial de la hoja anterior", async () => {
    const { result } = renderHook(() =>
      useChat(vi.fn(async (_payload, question: string) => makeAnswer(question)))
    );

    await act(async () => {
      await result.current.ask(makePayload(), "¿Cuántas unidades se vendieron?", options);
    });
    expect(result.current.turns).toHaveLength(1);

    await act(async () => {
      await result.current.ask(
        { ...makePayload(), sheetName: "Gastos" },
        "¿Cuántas unidades se gastaron?",
        options
      );
    });

    expect(result.current.turns).toHaveLength(1);
    expect(result.current.turns[0]?.question).toBe("¿Cuántas unidades se gastaron?");
    expect(sessionStorage.getItem("datapilot.chat.turns.Ventas")).toBeNull();
    expect(sessionStorage.getItem("datapilot.chat.active-sheet")).toBe("Gastos");
    expect(sessionStorage.getItem("datapilot.chat.turns.Gastos")).not.toBeNull();
  });

  it("un sessionStorage que lanza excepciones no rompe el hook", async () => {
    vi.stubGlobal("sessionStorage", {
      getItem: () => {
        throw new Error("storage denegado");
      },
      setItem: () => {
        throw new Error("storage denegado");
      },
      removeItem: () => {
        throw new Error("storage denegado");
      },
    });

    try {
      const { result } = renderHook(() =>
        useChat(vi.fn(async (_payload, question: string) => makeAnswer(question)))
      );

      await act(async () => {
        await result.current.ask(makePayload(), "¿Cuántas unidades se vendieron?", options);
      });
      expect(result.current.status).toBe("ready");
      expect(result.current.turns).toHaveLength(1);

      await act(async () => {
        await result.current.ask(makePayload(), "¿Cuántas celdas vacías hay?", options);
      });
      expect(result.current.status).toBe("ready");
      expect(result.current.turns).toHaveLength(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("prefill guarda la evidencia y ask la envía como previousEvidenceId", async () => {
    // RF-02 / escenario 2: la pregunta prellenada no se envía sola; al
    // enviarla, la evidencia elegida viaja como contexto de la pregunta.
    const askQuestion = vi.fn(async () => makeAnswer());
    const { result } = renderHook(() => useChat(askQuestion));

    act(() => {
      result.current.prefill("¿Cuántas celdas vacías hay?", "quality.empty-cell");
    });
    expect(result.current.question).toBe("¿Cuántas celdas vacías hay?");
    expect(askQuestion).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.ask(makePayload(), result.current.question, options, {
        summaryReference: "resumen-ventas",
      });
    });

    expect(askQuestion).toHaveBeenCalledTimes(1);
    expect(askQuestion).toHaveBeenLastCalledWith(
      makePayload(),
      "¿Cuántas celdas vacías hay?",
      options,
      {
        summaryReference: "resumen-ventas",
        previousEvidenceId: "quality.empty-cell",
      }
    );
  });

  it("la cifra respondida se convierte en la evidencia anterior de la siguiente pregunta", async () => {
    // RF-01 / escenario 1: tras responder una cifra, el seguimiento reutiliza
    // esa evidencia sin que el historial vuelva a viajar.
    const answered: ChatAnswer = {
      ...makeAnswer(),
      figures: [
        {
          id: "periods.latest.current-value",
          source: "periods",
          label: "Suma de unidades del último periodo 2026-03",
          value: "9",
          number: 9,
        },
      ],
    };
    const askQuestion = vi.fn(async () => answered);
    const { result } = renderHook(() => useChat(askQuestion));

    await act(async () => {
      await result.current.ask(makePayload(), "¿Cuántas unidades se vendieron en marzo?", options);
    });
    expect(askQuestion).toHaveBeenLastCalledWith(
      makePayload(),
      "¿Cuántas unidades se vendieron en marzo?",
      options
    );

    await act(async () => {
      await result.current.ask(makePayload(), "¿y en febrero?", options);
    });
    expect(askQuestion).toHaveBeenLastCalledWith(makePayload(), "¿y en febrero?", options, {
      previousEvidenceId: "periods.latest.current-value",
    });
  });

  it("escribir de nuevo descarta la evidencia pendiente del prellenado", async () => {
    const askQuestion = vi.fn(async () => makeAnswer());
    const { result } = renderHook(() => useChat(askQuestion));

    act(() => {
      result.current.prefill("¿Cuántas celdas vacías hay?", "quality.empty-cell");
    });
    act(() => {
      result.current.setQuestion("¿y en febrero?");
    });

    await act(async () => {
      await result.current.ask(makePayload(), "¿y en febrero?", options);
    });

    expect(askQuestion).toHaveBeenLastCalledWith(makePayload(), "¿y en febrero?", options);
  });

  it("una hoja leída con recorte marca la petición como truncated", async () => {
    // RF-06 / escenario 5: el indicador de recorte de la hoja viaja con la
    // pregunta para que la respuesta aclare el alcance del análisis.
    const askQuestion = vi.fn(async () => makeAnswer());
    const { result } = renderHook(() => useChat(askQuestion));
    const trimmedPayload = {
      ...makePayload(),
      truncation: { usedRowCount: 1200, maxRows: 500, maxCells: 10_000 },
    };

    await act(async () => {
      await result.current.ask(trimmedPayload, "¿Cuántas celdas vacías hay?", options);
    });

    expect(askQuestion).toHaveBeenLastCalledWith(
      trimmedPayload,
      "¿Cuántas celdas vacías hay?",
      options,
      { truncated: true }
    );
  });

  it("restaura la evidencia anterior al reabrir el panel y la envía en el seguimiento", async () => {
    // El panel se cierra y se reabre en la misma sesión: el identificador de
    // la última evidencia sobrevive y «¿y en febrero?» sigue el hilo anterior.
    const { result, unmount } = renderHook(() =>
      useChat(vi.fn(async () => makeAnswerWithFigure()))
    );

    await act(async () => {
      await result.current.ask(makePayload(), "¿Cuántas unidades se vendieron en marzo?", options);
    });
    unmount();

    const askQuestion = vi.fn(async () => makeAnswer());
    const { result: restored } = renderHook(() => useChat(askQuestion));

    await act(async () => {
      await restored.current.ask(makePayload(), "¿y en febrero?", options);
    });

    expect(askQuestion).toHaveBeenLastCalledWith(makePayload(), "¿y en febrero?", options, {
      previousEvidenceId: "periods.latest.current-value",
    });
  });

  it("la lectura inicial del panel no borra el contexto restaurado", async () => {
    // Al reabrir el panel, la lectura inicial llama a clear() antes de
    // mostrar la hoja: sin preguntas en esta instancia no borra ni el
    // historial ni su última evidencia.
    const { result, unmount } = renderHook(() =>
      useChat(vi.fn(async () => makeAnswerWithFigure()))
    );

    await act(async () => {
      await result.current.ask(makePayload(), "¿Cuántas unidades se vendieron en marzo?", options);
    });
    unmount();

    const askQuestion = vi.fn(async (_payload: unknown, question: string) => makeAnswer(question));
    const { result: restored } = renderHook(() => useChat(askQuestion));
    act(() => {
      restored.current.clear();
    });

    await act(async () => {
      await restored.current.ask(makePayload(), "¿y en febrero?", options);
    });

    expect(restored.current.turns).toHaveLength(2);
    expect(restored.current.turns[1]?.question).toBe("¿y en febrero?");
    expect(askQuestion).toHaveBeenLastCalledWith(makePayload(), "¿y en febrero?", options, {
      previousEvidenceId: "periods.latest.current-value",
    });
  });

  it("la sesión guarda las cifras del resumen y el identificador, sin la rejilla", async () => {
    // RNF-01/RNF-03: se persisten las cifras del resumen (no filas del libro)
    // y el identificador de evidencia para el seguimiento.
    const { result, unmount } = renderHook(() =>
      useChat(vi.fn(async () => makeAnswerWithFigure()))
    );

    await act(async () => {
      await result.current.ask(makePayload(), "¿Cuántas unidades se vendieron en marzo?", options);
    });
    unmount();

    const keys = Object.keys(sessionStorage);
    expect(keys.every((key) => key.startsWith("datapilot.chat."))).toBe(true);
    const evidenceKey = keys.find((key) => key.startsWith("datapilot.chat.evidence."));
    expect(evidenceKey).toBe("datapilot.chat.evidence.Ventas");
    expect(sessionStorage.getItem(evidenceKey ?? "")).toBe("periods.latest.current-value");

    const rawTurns = sessionStorage.getItem("datapilot.chat.turns.Ventas") ?? "";
    expect(rawTurns).not.toContain("2026-02-01");
    expect(rawTurns).not.toContain("columnCount");
    expect(rawTurns).toContain("periods.latest.current-value");
    expect(rawTurns).not.toContain("values");
  });

  it("syncSheet muestra el historial de la hoja activa al reabrir el panel", async () => {
    const askQuestion = vi.fn(async () => makeAnswer());
    const { result, unmount } = renderHook(() => useChat(askQuestion));

    await act(async () => {
      await result.current.ask(makePayload(), "¿Cuántas unidades se vendieron?");
    });
    unmount();

    const secondPayload = { ...makePayload(), sheetName: "Compras" };
    const { result: reopened } = renderHook(() => useChat(askQuestion));

    act(() => {
      reopened.current.syncSheet("Compras");
    });

    expect(reopened.current.turns).toHaveLength(0);

    act(() => {
      reopened.current.syncSheet("Ventas");
    });

    expect(reopened.current.turns).toHaveLength(1);
    expect(reopened.current.turns[0]?.question).toBe("¿Cuántas unidades se vendieron?");
  });

  it("resetStatus limpia el estado sin borrar el historial", async () => {
    const askQuestion = vi.fn(async () => makeAnswer());
    const { result } = renderHook(() => useChat(askQuestion));

    await act(async () => {
      await result.current.ask(makePayload(), "¿Cuántas unidades se vendieron?", options);
    });
    expect(result.current.status).toBe("ready");
    expect(result.current.turns).toHaveLength(1);

    act(() => {
      result.current.resetStatus();
    });

    expect(result.current.status).toBe("idle");
    expect(result.current.answer).toBeNull();
    expect(result.current.turns).toHaveLength(1);
  });
});
