import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import App from "../../../src/taskpane/components/App";
import ChatSection from "../../../src/taskpane/components/ChatSection";
import type { AskQuestionPort } from "../../../src/taskpane/hooks/useChat";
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

function renderApp(askQuestion: AskQuestionPort) {
  return render(
    <App
      title="DataPilot"
      loadSheet={vi.fn(async () => payload)}
      profileSheet={vi.fn(async () => profile)}
      diagnoseQuality={vi.fn(async () => quality)}
      detectAnomalies={vi.fn(async () => anomalies)}
      comparePeriods={vi.fn(async () => comparison)}
      explainInsights={vi.fn(async () => report)}
      askQuestion={askQuestion}
    />
  );
}

afterEach(cleanup);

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
    const askQuestion = vi
      .fn<AskQuestionPort>()
      .mockRejectedValueOnce(new ChatRequestError("backend-unreachable"))
      .mockResolvedValueOnce(answer);

    renderApp(askQuestion);

    const chat = await screen.findByRole("region", { name: "Chat sobre el resumen calculado" });

    fireEvent.change(await screen.findByLabelText("Granularidad"), {
      target: { value: "year" },
    });
    await waitFor(() => expect(screen.getByLabelText("Granularidad")).toHaveValue("year"));

    fireEvent.change(within(chat).getByLabelText("Pregunta sobre la hoja"), {
      target: { value: question },
    });
    fireEvent.click(within(chat).getByRole("button", { name: "Preguntar" }));

    await waitFor(() => expect(askQuestion).toHaveBeenCalledTimes(1));
    expect(askQuestion).toHaveBeenLastCalledWith(
      payload,
      question,
      {
        granularity: "year",
        intervals: null,
      } satisfies ComparePeriodsOptions,
      true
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
      true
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
    const askQuestion = vi.fn<AskQuestionPort>().mockResolvedValue(sinCifra);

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
});
