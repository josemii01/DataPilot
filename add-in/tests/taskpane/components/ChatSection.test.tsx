import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import App from "../../../src/taskpane/components/App";
import ChatSection from "../../../src/taskpane/components/ChatSection";
import { ChatRequestError } from "../../../src/services/chatRequestError";
import type { ComparePeriodsOptions } from "../../../src/services/comparePeriods";
import type { SheetAnomalies } from "../../../src/shared/sheetAnomalies";
import type { ChatAnswer } from "../../../src/shared/chat";
import type { InsightsReport } from "../../../src/shared/sheetInsights";
import type { SheetPayload } from "../../../src/shared/sheetPayload";
import type { SheetPeriodComparison } from "../../../src/shared/sheetPeriods";
import type { SheetProfile } from "../../../src/shared/sheetProfile";
import type { SheetQuality } from "../../../src/shared/sheetQuality";

function makePayload(): SheetPayload {
  return {
    sheetName: "Ventas",
    address: "A1:C4",
    values: [
      ["fecha", "unidades", "facturacion"],
      ["2026-02-01", 6, 100],
      ["2026-03-01", 9, 150],
      ["2026-03-15", 5, 90],
    ],
    formulas: [[], [], [], []],
    text: [
      ["fecha", "unidades", "facturacion"],
      ["2026-02-01", "6", "100"],
      ["2026-03-01", "9", "150"],
      ["2026-03-15", "5", "90"],
    ],
    rowCount: 4,
    columnCount: 3,
  };
}

const payload = makePayload();

const profile: SheetProfile = {
  sheetName: payload.sheetName,
  address: payload.address,
  columns: [],
};

const quality: SheetQuality = {
  sheetName: payload.sheetName,
  address: payload.address,
  summary: {
    "empty-cell": 0,
    "duplicate-row": 0,
    "excel-error": 0,
    "wrong-type": 0,
    "inconsistent-category": 0,
  },
  issues: [],
};

const anomalies: SheetAnomalies = {
  sheetName: payload.sheetName,
  address: payload.address,
  anomalies: [],
};

const comparison: SheetPeriodComparison = {
  sheetName: payload.sheetName,
  address: payload.address,
  dateColumn: "fecha",
  measureColumn: "unidades",
  comparisons: [],
};

const report: InsightsReport = {
  sheetName: payload.sheetName,
  address: payload.address,
  insights: [],
  evidence: [],
  source: "resumen-calculado",
};

const answer: ChatAnswer = {
  question: "¿Cuántas unidades se vendieron?",
  answer: "Se vendieron 20 unidades según el resumen calculado.",
  figures: [],
  source: "resumen-calculado",
};

const suggestedAnswer: ChatAnswer = {
  ...answer,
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

type AppAskQuestion = React.ComponentProps<typeof App>["askQuestion"];
type AppComparePeriods = React.ComponentProps<typeof App>["comparePeriods"];

function renderApp(askQuestion: AppAskQuestion, comparePeriods?: AppComparePeriods) {
  return render(
    <App
      title="DataPilot"
      loadSheet={vi.fn(async () => payload)}
      analyzeSheet={vi.fn(async () => ({
        profile,
        quality,
        anomalies,
        periods: comparison,
        summaryReference: "resumen-ventas",
      }))}
      comparePeriods={comparePeriods ?? vi.fn(async () => comparison)}
      explainInsights={vi.fn(async () => report)}
      askQuestion={askQuestion}
    />
  );
}

afterEach(cleanup);

// La persistencia del chat en sessionStorage sobrevive al cleanup de React:
// sin esta limpieza, el historial de un test anterior se restaura en el
// siguiente y duplica los textos del historial.
beforeEach(() => {
  sessionStorage.clear();
});

describe("ChatSection", () => {
  // RF-03 / escenario 3: con la prop `disabled` activa (encabezado pendiente),
  // el botón de enviar queda deshabilitado y el envío no procesa la pregunta.
  it("deshabilita el botón de enviar cuando la prop disabled es true", () => {
    const onAsk = vi.fn();
    render(
      <ChatSection
        answer={null}
        status="idle"
        question="¿Cuántas unidades se vendieron?"
        disabled
        onQuestionChange={() => undefined}
        onAsk={onAsk}
        onRetry={() => undefined}
      />
    );

    const send = screen.getByRole("button", { name: "Preguntar" });
    expect(send).toBeDisabled();

    const form = send.closest("form");
    if (form === null) {
      throw new Error("Se esperaba un formulario alrededor del botón Preguntar");
    }
    fireEvent.submit(form);
    expect(onAsk).not.toHaveBeenCalled();
  });

  it("habilita el botón de enviar con la prop disabled a false", () => {
    const onAsk = vi.fn();
    render(
      <ChatSection
        answer={null}
        status="idle"
        question="¿Cuántas unidades se vendieron?"
        onQuestionChange={() => undefined}
        onAsk={onAsk}
        onRetry={() => undefined}
      />
    );

    expect(screen.getByRole("button", { name: "Preguntar" })).toBeEnabled();
  });

  it("reenvía la granularidad elegida al reintentar la pregunta", async () => {
    const question = "¿Cuántas unidades se vendieron?";
    // Ronda 4: al cambiar la granularidad, /periods devuelve la referencia
    // nueva y el chat solo se envía con esa referencia vigente.
    const yearComparison: SheetPeriodComparison = {
      ...comparison,
      summaryReference: "resumen-ventas-year",
    };
    const comparePeriods = vi.fn(async () => yearComparison);
    const askQuestion = vi
      .fn<AppAskQuestion>()
      .mockRejectedValueOnce(new ChatRequestError("backend-unreachable"))
      .mockResolvedValueOnce(answer);

    renderApp(askQuestion, comparePeriods);

    const chat = await screen.findByRole("region", { name: "Chat sobre el resumen calculado" });

    fireEvent.change(await screen.findByLabelText("Granularidad"), {
      target: { value: "year" },
    });
    await waitFor(() => expect(screen.getByLabelText("Granularidad")).toHaveValue("year"));
    await waitFor(() => expect(comparePeriods).toHaveBeenCalledTimes(1));
    // Sin la referencia de la configuración nueva el chat sigue bloqueado;
    // solo se habilita cuando /periods la devuelve y hay pregunta escrita.
    fireEvent.change(within(chat).getByLabelText("Pregunta sobre la hoja"), {
      target: { value: question },
    });
    await waitFor(() =>
      expect(within(chat).getByRole("button", { name: "Preguntar" })).toBeEnabled()
    );
    fireEvent.click(within(chat).getByRole("button", { name: "Preguntar" }));

    await waitFor(() => expect(askQuestion).toHaveBeenCalledTimes(1));
    expect(askQuestion).toHaveBeenLastCalledWith(
      payload,
      question,
      {
        granularity: "year",
        intervals: null,
      } satisfies ComparePeriodsOptions,
      true,
      { summaryReference: "resumen-ventas-year" }
    );

    fireEvent.click(await within(chat).findByRole("button", { name: "Reintentar" }));

    await waitFor(() => expect(askQuestion).toHaveBeenCalledTimes(2));
    expect(askQuestion).toHaveBeenLastCalledWith(
      payload,
      question,
      {
        granularity: "year",
        intervals: null,
      } satisfies ComparePeriodsOptions,
      true,
      { summaryReference: "resumen-ventas-year" }
    );
  });

  it("muestra la insignia de respuesta sin cifra determinista", async () => {
    // RF-19 / escenario 19: la fuente resumen-sin-cifra se presenta como
    // respuesta normal, con su insignia, no como error.
    const sinCifra: ChatAnswer = {
      question: "¿De qué color es la hoja?",
      answer: "Sobre Ventas puedo responder con estas cifras: Filas de datos de la hoja (6).",
      figures: [],
      source: "resumen-sin-cifra",
    };
    const askQuestion = vi.fn<AppAskQuestion>().mockResolvedValue(sinCifra);

    renderApp(askQuestion);

    const chat = await screen.findByRole("region", { name: "Chat sobre el resumen calculado" });

    fireEvent.change(within(chat).getByLabelText("Pregunta sobre la hoja"), {
      target: { value: sinCifra.question },
    });
    fireEvent.click(within(chat).getByRole("button", { name: "Preguntar" }));

    await waitFor(() =>
      expect(within(chat).getByText("Respuesta sin cifra determinista")).toBeTruthy()
    );
    expect(within(chat).getByText(sinCifra.answer)).toBeTruthy();
    expect(within(chat).queryByText("Motor local no disponible")).toBeNull();
  });

  it("añade cada respuesta al historial y las anteriores siguen visibles", async () => {
    const askQuestion = vi
      .fn<AppAskQuestion>()
      .mockResolvedValueOnce(answer)
      .mockResolvedValueOnce({
        ...answer,
        question: "¿Cuántas celdas vacías hay?",
        answer: "Hay 0 celdas vacías según el resumen calculado.",
      });

    renderApp(askQuestion);

    const chat = await screen.findByRole("region", { name: "Chat sobre el resumen calculado" });
    const input = within(chat).getByLabelText("Pregunta sobre la hoja");

    fireEvent.change(input, { target: { value: answer.question } });
    fireEvent.click(within(chat).getByRole("button", { name: "Preguntar" }));
    await waitFor(() =>
      expect(within(chat).getByText(answer.answer)).toBeTruthy()
    );

    fireEvent.change(input, { target: { value: "¿Cuántas celdas vacías hay?" } });
    fireEvent.click(within(chat).getByRole("button", { name: "Preguntar" }));
    await waitFor(() =>
      expect(within(chat).getByText("Hay 0 celdas vacías según el resumen calculado.")).toBeTruthy()
    );

    const history = within(chat).getByLabelText("Historial del chat");
    expect(within(history).getByText(answer.question)).toBeTruthy();
    expect(within(history).getByText("¿Cuántas celdas vacías hay?")).toBeTruthy();
    expect(within(history).getByText(answer.answer)).toBeTruthy();
  });

  // RF-06 / escenario 5: la respuesta del chat sobre una hoja recortada
  // muestra el aviso de alcance junto a la cifra.
  it("muestra el aviso de alcance del análisis recortado en la respuesta", async () => {
    const conAviso: ChatAnswer = {
      question: "¿Cuántas celdas vacías hay?",
      answer:
        "Celdas vacías: 0. Fuente: calidad del resumen calculado de Ventas. " +
        "La hoja se leyó recortada por el límite de filas o celdas: las cifras " +
        "corresponden solo a la parte leída.",
      figures: [],
      source: "resumen-calculado",
    };
    const askQuestion = vi.fn<AppAskQuestion>().mockResolvedValue(conAviso);

    renderApp(askQuestion);

    const chat = await screen.findByRole("region", { name: "Chat sobre el resumen calculado" });
    fireEvent.change(within(chat).getByLabelText("Pregunta sobre la hoja"), {
      target: { value: conAviso.question },
    });
    fireEvent.click(within(chat).getByRole("button", { name: "Preguntar" }));

    await waitFor(() => expect(within(chat).getByText(conAviso.answer)).toBeTruthy());
    expect(within(chat).getByText(/corresponden solo a la parte leída/)).toBeTruthy();
    // El aviso va junto a la respuesta, no como un error del motor.
    expect(within(chat).queryByText("Motor local no disponible")).toBeNull();
  });

  it("muestra las sugerencias como acciones aparte y al usarlas conserva el historial", async () => {
    const askQuestion = vi
      .fn<AppAskQuestion>()
      .mockResolvedValueOnce(suggestedAnswer)
      .mockResolvedValueOnce({
        ...answer,
        question: "¿Cuál es el valor de Media de filas?",
        answer: "La media de filas es 3 según el resumen calculado.",
      });

    renderApp(askQuestion);

    const chat = await screen.findByRole("region", { name: "Chat sobre el resumen calculado" });
    fireEvent.change(within(chat).getByLabelText("Pregunta sobre la hoja"), {
      target: { value: answer.question },
    });
    fireEvent.click(within(chat).getByRole("button", { name: "Preguntar" }));
    await waitFor(() => expect(within(chat).getByText(answer.answer)).toBeTruthy());

    // Las sugerencias son acciones separadas de la respuesta.
    const suggestions = within(chat).getByLabelText("Sugerencias del chat");
    fireEvent.click(within(suggestions).getByRole("button", { name: "Media de filas" }));

    await waitFor(() => expect(askQuestion).toHaveBeenCalledTimes(2));
    expect(askQuestion).toHaveBeenLastCalledWith(
      payload,
      "¿Cuál es el valor de Media de filas?",
      expect.anything(),
      true,
      { summaryReference: "resumen-ventas" }
    );
    await waitFor(() =>
      expect(within(chat).getByText("La media de filas es 3 según el resumen calculado.")).toBeTruthy()
    );
    const history = within(chat).getByLabelText("Historial del chat");
    expect(within(history).getByText(answer.question)).toBeTruthy();
    expect(within(history).getByText(answer.answer)).toBeTruthy();
  });

  it("sin titulares no muestra sugerencias y el historial sigue funcionando", async () => {
    const askQuestion = vi.fn<AppAskQuestion>().mockResolvedValue(answer);

    renderApp(askQuestion);

    const chat = await screen.findByRole("region", { name: "Chat sobre el resumen calculado" });
    fireEvent.change(within(chat).getByLabelText("Pregunta sobre la hoja"), {
      target: { value: answer.question },
    });
    fireEvent.click(within(chat).getByRole("button", { name: "Preguntar" }));
    await waitFor(() => expect(within(chat).getByText(answer.answer)).toBeTruthy());

    expect(within(chat).queryByLabelText("Sugerencias del chat")).toBeNull();
    expect(within(chat).getByLabelText("Historial del chat")).toBeTruthy();
  });
});
