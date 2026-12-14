import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import App from "../../../src/taskpane/components/App";
import type { ComparePeriodsInput } from "../../../src/services/comparePeriods";
import type { SheetAnomalies } from "../../../src/shared/sheetAnomalies";
import type { ChatAnswer } from "../../../src/shared/chat";
import type { InsightsReport } from "../../../src/shared/sheetInsights";
import type { SheetPayload } from "../../../src/shared/sheetPayload";
import type { SheetPeriodComparison } from "../../../src/shared/sheetPeriods";
import type { SheetProfile } from "../../../src/shared/sheetProfile";
import type { SheetQuality } from "../../../src/shared/sheetQuality";

type AppProps = React.ComponentProps<typeof App>;

// La primera fila tiene una celda sin texto: el encabezado queda ambiguo y el
// panel pregunta antes de analizar.
function makeAmbiguousPayload(): SheetPayload {
  return {
    sheetName: "Ventas",
    address: "A1:C4",
    values: [
      [null, "unidades", "facturacion"],
      ["2026-02-01", 6, 100],
      ["2026-03-01", 9, 150],
      ["2026-03-15", 5, 90],
    ],
    formulas: [[], [], [], []],
    text: [
      ["", "unidades", "facturacion"],
      ["2026-02-01", "6", "100"],
      ["2026-03-01", "9", "150"],
      ["2026-03-15", "5", "90"],
    ],
    rowCount: 4,
    columnCount: 3,
  };
}

// Primera fila toda de texto y una sola forma por columna: encabezado cierto.
function makeCertainPayload(): SheetPayload {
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

const profile: SheetProfile = {
  sheetName: "Ventas",
  address: "A1:C4",
  columns: [],
};

const quality: SheetQuality = {
  sheetName: "Ventas",
  address: "A1:C4",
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
  sheetName: "Ventas",
  address: "A1:C4",
  anomalies: [],
};

const comparison: SheetPeriodComparison = {
  sheetName: "Ventas",
  address: "A1:C4",
  dateColumn: "fecha",
  measureColumn: "unidades",
  comparisons: [],
};

const report: InsightsReport = {
  sheetName: "Ventas",
  address: "A1:C4",
  insights: [
    {
      text: "Las unidades suben respecto al periodo anterior.",
      evidenceIds: [],
    },
  ],
  evidence: [],
  source: "resumen-calculado",
};

const answer: ChatAnswer = {
  question: "¿Cuántas unidades se vendieron?",
  answer: "Se vendieron 20 unidades según el resumen calculado.",
  figures: [],
  source: "resumen-calculado",
};

interface AppOverrides {
  payload?: SheetPayload;
  explainInsights?: AppProps["explainInsights"];
  comparePeriods?: AppProps["comparePeriods"];
}

function renderApp(overrides: AppOverrides = {}) {
  const explainInsights = overrides.explainInsights ?? vi.fn(async () => report);
  const comparePeriods = overrides.comparePeriods ?? vi.fn(async () => comparison);
  render(
    <App
      title="DataPilot"
      loadSheet={vi.fn(async () => overrides.payload ?? makeAmbiguousPayload())}
      profileSheet={vi.fn(async () => profile)}
      diagnoseQuality={vi.fn(async () => quality)}
      detectAnomalies={vi.fn(async () => anomalies)}
      comparePeriods={comparePeriods}
      explainInsights={explainInsights}
      askQuestion={vi.fn(async () => answer)}
    />
  );
  return { explainInsights, comparePeriods };
}

afterEach(cleanup);

const periodsOptions = { granularity: "month", intervals: null } as const;

describe("App", () => {
  // RF-03 / escenario 3: con el encabezado ambiguo y sin responder, el botón
  // de enviar del chat está deshabilitado; al responder, se habilita.
  it("mantiene el chat deshabilitado hasta resolver el encabezado", async () => {
    renderApp();

    const chat = await screen.findByRole("region", { name: "Chat sobre el resumen calculado" });
    fireEvent.change(within(chat).getByLabelText("Pregunta sobre la hoja"), {
      target: { value: answer.question },
    });
    expect(within(chat).getByRole("button", { name: "Preguntar" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Sí, es encabezado" }));

    await waitFor(() =>
      expect(within(chat).getByRole("button", { name: "Preguntar" })).toBeEnabled()
    );
  });

  // CB-01: con encabezado cierto no hay pregunta pendiente y el chat funciona.
  it("no bloquea el chat con encabezado cierto", async () => {
    renderApp({ payload: makeCertainPayload() });

    const chat = await screen.findByRole("region", { name: "Chat sobre el resumen calculado" });
    fireEvent.change(within(chat).getByLabelText("Pregunta sobre la hoja"), {
      target: { value: answer.question },
    });
    await waitFor(() =>
      expect(within(chat).getByRole("button", { name: "Preguntar" })).toBeEnabled()
    );
  });

  // RF-01 / RF-02 / escenario 2: el botón de explicar queda deshabilitado
  // hasta que el encabezado queda resuelto, y el informe generado con un
  // `hasHeader` se limpia en cuanto la respuesta de encabezado cambia.
  it("bloquea el botón de insights hasta resolver el encabezado y limpia el informe al cambiar headerAnswer", async () => {
    const explainInsights = vi.fn(async () => report);
    renderApp({ explainInsights });

    const explainButton = () =>
      within(screen.getByRole("region", { name: "Insights de la hoja activa" })).getByRole(
        "button",
        { name: "Explicar resultados" }
      );

    // Con el encabezado ambiguo y sin responder, el botón está deshabilitado.
    await screen.findByRole("region", { name: "Insights de la hoja activa" });
    expect(explainButton()).toBeDisabled();

    // Al responder «No, es dato», el encabezado queda resuelto y el botón se
    // habilita; la explicación se pide con `hasHeader=false`.
    fireEvent.click(screen.getByRole("button", { name: "No, es dato" }));
    await waitFor(() => expect(explainButton()).toBeEnabled());

    fireEvent.click(explainButton());
    await waitFor(() => expect(explainInsights).toHaveBeenCalledTimes(1));
    expect(explainInsights).toHaveBeenLastCalledWith(makeAmbiguousPayload(), periodsOptions, false);
    expect(await screen.findByText(report.insights[0]!.text)).toBeTruthy();

    // Reanalizar devuelve el encabezado a pendiente: el botón se bloquea otra
    // vez y el informe calculado con la respuesta anterior desaparece.
    fireEvent.click(await screen.findByRole("button", { name: "Reanalizar" }));
    await waitFor(() => expect(screen.queryByText(report.insights[0]!.text)).toBeNull());
    await waitFor(() =>
      expect(
        within(screen.getByRole("region", { name: "Insights de la hoja activa" })).getByRole(
          "button",
          { name: "Explicar resultados" }
        )
      ).toBeDisabled()
    );

    // Tras responder «Sí, es encabezado», la explicación nueva se pide con el
    // encabezado resuelto.
    fireEvent.click(await screen.findByRole("button", { name: "Sí, es encabezado" }));
    await waitFor(() => expect(explainButton()).toBeEnabled());
    fireEvent.click(explainButton());
    await waitFor(() => expect(explainInsights).toHaveBeenCalledTimes(2));
    expect(explainInsights).toHaveBeenLastCalledWith(makeAmbiguousPayload(), periodsOptions, true);
  });

  // RF-01 / escenario 1 en la integración completa: la comparación ya pintada
  // con `hasHeader=false` se recalcula al confirmar «Sí, es encabezado».
  it("relanza la comparación de periodos con el encabezado confirmado", async () => {
    const payload = makeAmbiguousPayload();
    const comparePeriods = vi.fn(async () => comparison);
    renderApp({ payload, comparePeriods });

    await screen.findByRole("region", { name: "Comparación de periodos de la hoja activa" });
    await waitFor(() => expect(comparePeriods).toHaveBeenCalledTimes(1));
    const firstRequest: ComparePeriodsInput = {
      payload,
      hasHeader: false,
      options: { granularity: "month", intervals: null },
    };
    expect(comparePeriods).toHaveBeenLastCalledWith(firstRequest);

    fireEvent.click(screen.getByRole("button", { name: "Sí, es encabezado" }));

    await waitFor(() => expect(comparePeriods).toHaveBeenCalledTimes(2));
    const secondRequest: ComparePeriodsInput = {
      payload,
      hasHeader: true,
      options: { granularity: "month", intervals: null },
    };
    expect(comparePeriods).toHaveBeenLastCalledWith(secondRequest);
  });
});
