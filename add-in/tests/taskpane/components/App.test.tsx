import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import App from "../../../src/taskpane/components/App";
import type { SheetAnomalies } from "../../../src/shared/sheetAnomalies";
import type { ChatAnswer } from "../../../src/shared/chat";
import type { InsightsReport } from "../../../src/shared/sheetInsights";
import type { SheetPayload } from "../../../src/shared/sheetPayload";
import type { SheetPeriodComparison } from "../../../src/shared/sheetPeriods";
import type { SheetProfile } from "../../../src/shared/sheetProfile";
import type { SheetQuality } from "../../../src/shared/sheetQuality";
import { AnalyzeRequestError } from "../../../src/services/analyzeRequestError";
import { ChatRequestError } from "../../../src/services/chatRequestError";
import * as explainInsightsService from "../../../src/services/explainInsights";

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
  issueCount: 0,
  issues: [],
};

const anomalies: SheetAnomalies = {
  sheetName: "Ventas",
  address: "A1:C4",
  anomalyCount: 0,
  anomalies: [],
};

function qualityWithIssues(issueCount: number): SheetQuality {
  return {
    sheetName: "Ventas",
    address: "A1:C4",
    summary: {
      "empty-cell": issueCount,
      "duplicate-row": 0,
      "excel-error": 0,
      "wrong-type": 0,
      "inconsistent-category": 0,
    },
    issueCount,
    issues: Array.from({ length: Math.min(issueCount, 100) }, (_, issueIndex) => ({
      type: "empty-cell",
      column: "unidades",
      row: issueIndex + 2,
      reason: `La celda B${issueIndex + 2} está vacía.`,
    })),
  };
}

const comparison: SheetPeriodComparison = {
  sheetName: "Ventas",
  address: "A1:C4",
  dateColumn: "fecha",
  measureColumn: "unidades",
  comparisons: [],
};

const summaryReference = "resumen-ventas";

// Comparación con filas, como la que /analyze devuelve para la hoja de
// ventas: sirve para comprobar que el panel pinta los periodos recibidos.
const periodsFromAnalyze: SheetPeriodComparison = {
  sheetName: "Ventas",
  address: "A1:C4",
  dateColumn: "fecha",
  measureColumn: "unidades",
  comparisons: [
    {
      kind: "latest",
      current: { period: "2026-03", value: 14, rows: 2 },
      previous: { period: "2026-02", value: 6, rows: 1 },
      absoluteChange: 8,
      percentageChange: 133.33,
    },
  ],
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

// Lo que /analyze devuelve al panel: los cuatro análisis y la referencia del
// resumen cacheado que el chat debe usar mientras esa hoja siga vigente.
function analyzeResult(reference: string) {
  return { profile, quality, anomalies, periods: comparison, summaryReference: reference };
}

interface AppOverrides {
  payload?: SheetPayload;
  analyzeSheet?: AppProps["analyzeSheet"];
  comparePeriods?: AppProps["comparePeriods"];
  section?: string;
}

function renderApp(overrides: AppOverrides = {}) {
  const analyzeSheet =
    overrides.analyzeSheet ??
    vi.fn(async () => ({
      profile,
      quality,
      anomalies,
      periods: periodsFromAnalyze,
      summaryReference,
    }));
  const comparePeriods = overrides.comparePeriods ?? vi.fn(async () => comparison);
  render(
    <App
      title="DataPilot"
      initialSection={overrides.section}
      loadSheet={vi.fn(async () => overrides.payload ?? makeAmbiguousPayload())}
      analyzeSheet={analyzeSheet}
      comparePeriods={comparePeriods}
      askQuestion={vi.fn(async () => answer)}
    />
  );
  return { analyzeSheet, comparePeriods };
}

afterEach(cleanup);

const periodsOptions = { granularity: "month", intervals: null } as const;

describe("App", () => {
  // RF-03 / escenario 3: con el encabezado ambiguo y sin responder, el botón
  // de enviar del chat está deshabilitado; al responder, se habilita.
  it("mantiene el chat deshabilitado hasta resolver el encabezado", async () => {
    renderApp({ section: "chat" });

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
    renderApp({ payload: makeCertainPayload() , section: "chat" });

    const chat = await screen.findByRole("region", { name: "Chat sobre el resumen calculado" });
    fireEvent.change(within(chat).getByLabelText("Pregunta sobre la hoja"), {
      target: { value: answer.question },
    });
    await waitFor(() =>
      expect(within(chat).getByRole("button", { name: "Preguntar" })).toBeEnabled()
    );
  });

  // CB-02 / ronda 4: con encabezado cierto pero /analyze sin responder, no
  // hay referencia vigente para la configuración activa y la pregunta no
  // viaja al motor; en cuanto /analyze la devuelve, el chat se habilita y se
  // envía con esa referencia.
  it("no envía el chat mientras no hay referencia vigente", async () => {
    let releaseAnalyze: (result: ReturnType<typeof analyzeResult>) => void = () => undefined;
    const pendingAnalyze = new Promise<ReturnType<typeof analyzeResult>>((resolve) => {
      releaseAnalyze = resolve;
    });
    const analyzeSheet = vi.fn(async () => pendingAnalyze);
    const askQuestion = vi.fn(async () => answer);
    render(
      <App
        initialSection="chat"
        title="DataPilot"
        loadSheet={vi.fn(async () => makeCertainPayload())}
        analyzeSheet={analyzeSheet}
        comparePeriods={vi.fn(async () => comparison)}
        askQuestion={askQuestion}
      />
    );

    const chat = await screen.findByRole("region", { name: "Chat sobre el resumen calculado" });
    fireEvent.change(within(chat).getByLabelText("Pregunta sobre la hoja"), {
      target: { value: answer.question },
    });
    const sendButton = () => within(chat).getByRole("button", { name: "Preguntar" });
    expect(sendButton()).toBeDisabled();
    fireEvent.submit(sendButton().closest("form") as HTMLFormElement);
    expect(askQuestion).not.toHaveBeenCalled();

    releaseAnalyze(analyzeResult("resumen-ventas"));
    await waitFor(() => expect(sendButton()).toBeEnabled());
    fireEvent.click(sendButton());
    await waitFor(() => expect(askQuestion).toHaveBeenCalledTimes(1));
    expect(askQuestion).toHaveBeenLastCalledWith(
      makeCertainPayload(),
      answer.question,
      periodsOptions,
      true,
      { summaryReference: "resumen-ventas" }
    );
  });

  // CB-02 / ronda 4: cambiar la huella (otra hoja tras «Reanalizar») invalida
  // la referencia anterior; mientras el análisis nuevo no responde el chat
  // queda bloqueado y al responder usa la referencia nueva, no la vieja.
  it("invalida la referencia al cambiar la huella y usa la del análisis nuevo", async () => {
    const secondSheet: SheetPayload = { ...makeCertainPayload(), sheetName: "Compras" };
    let sheetReads = 0;
    let releaseAnalyze: (result: ReturnType<typeof analyzeResult>) => void = () => undefined;
    const pendingAnalyze = new Promise<ReturnType<typeof analyzeResult>>((resolve) => {
      releaseAnalyze = resolve;
    });
    const analyzeSheet = vi
      .fn()
      .mockImplementationOnce(async () => analyzeResult("resumen-ventas"))
      .mockImplementationOnce(async () => pendingAnalyze);
    const askQuestion = vi.fn(async () => answer);
    render(
      <App
        initialSection="chat"
        title="DataPilot"
        loadSheet={vi.fn(async () => {
          sheetReads += 1;
          return sheetReads === 1 ? makeCertainPayload() : secondSheet;
        })}
        analyzeSheet={analyzeSheet}
        comparePeriods={vi.fn(async () => comparison)}
        askQuestion={askQuestion}
      />
    );

    const chat = await screen.findByRole("region", { name: "Chat sobre el resumen calculado" });
    const sendButton = () => within(chat).getByRole("button", { name: "Preguntar" });
    fireEvent.change(within(chat).getByLabelText("Pregunta sobre la hoja"), {
      target: { value: answer.question },
    });
    await waitFor(() => expect(sendButton()).toBeEnabled());
    fireEvent.click(sendButton());
    await waitFor(() => expect(askQuestion).toHaveBeenCalledTimes(1));
    expect(askQuestion).toHaveBeenLastCalledWith(
      makeCertainPayload(),
      answer.question,
      periodsOptions,
      true,
      { summaryReference: "resumen-ventas" }
    );

    // La huella cambia: la referencia anterior queda invalidada y el chat se
    // bloquea hasta que el análisis de la hoja nueva devuelve la suya.
    fireEvent.click(await screen.findByRole("button", { name: "Reanalizar" }));
    // La región del chat se desmonta y se vuelve a montar con la hoja nueva:
    // hay que volver a consultarla en vez de usar el nodo anterior.
    const chatAfter = await screen.findByRole("region", { name: "Chat sobre el resumen calculado" });
    const sendAfter = () => within(chatAfter).getByRole("button", { name: "Preguntar" });
    await waitFor(() => expect(sendAfter()).toBeDisabled());
    fireEvent.submit(sendAfter().closest("form") as HTMLFormElement);
    expect(askQuestion).toHaveBeenCalledTimes(1);

    releaseAnalyze(analyzeResult("resumen-compras"));
    await waitFor(() => expect(sendAfter()).toBeEnabled());
    fireEvent.click(sendAfter());
    await waitFor(() => expect(askQuestion).toHaveBeenCalledTimes(2));
    expect(askQuestion).toHaveBeenLastCalledWith(
      secondSheet,
      answer.question,
      periodsOptions,
      true,
      { summaryReference: "resumen-compras" }
    );
  });

  // RF-01 / RF-02 / escenario 2: el botón de explicar queda deshabilitado
  // hasta que el encabezado queda resuelto, y el informe generado con un
  // `hasHeader` se limpia en cuanto la respuesta de encabezado cambia.
  it("bloquea el botón de insights hasta resolver el encabezado y limpia el informe al cambiar headerAnswer", async () => {
    const explainInsights = vi
      .spyOn(explainInsightsService, "explainInsights")
      .mockResolvedValue(report);
    renderApp({ section: "chat" });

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
    expect(explainInsights).toHaveBeenLastCalledWith(
      expect.anything(),
      summaryReference
    );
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
    explainInsights.mockRestore();
  });

  // RF-01 / escenario 1 en la integración completa: con encabezado ambiguo no
  // se pide /periods antes de responder; al confirmarlo, /analyze devuelve los
  // periodos y se pintan sin llamar a /periods.
  it("no pide periodos con el encabezado pendiente y pinta los del análisis al confirmarlo", async () => {
    const payload = makeAmbiguousPayload();
    const analyzeSheet = vi.fn(async () => ({
      profile,
      quality,
      anomalies,
      periods: periodsFromAnalyze,
      summaryReference,
    }));
    const comparePeriods = vi.fn(async () => comparison);
    renderApp({ payload, analyzeSheet, comparePeriods , section: "periodos" });

    const periodsSection = await screen.findByRole("region", {
      name: "Comparación de periodos de la hoja activa",
    });
    expect(comparePeriods).not.toHaveBeenCalled();
    expect(analyzeSheet).not.toHaveBeenCalled();
    expect(within(periodsSection).queryByText("2026-03")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Sí, es encabezado" }));

    await waitFor(() => expect(analyzeSheet).toHaveBeenCalledTimes(1));
    expect(analyzeSheet).toHaveBeenLastCalledWith({ payload, hasHeader: true });
    await waitFor(() => expect(within(periodsSection).getByText("2026-03")).toBeTruthy());
    expect(comparePeriods).not.toHaveBeenCalled();
  });

  // RF-01 / escenario 1 en el panel: con encabezado cierto, el análisis
  // agrupado se pide una sola vez con la rejilla y el `hasHeader` resuelto.
  it("pide perfil, calidad y anomalías con una sola llamada de análisis", async () => {
    const analyzeSheet = vi.fn(async () => ({
      profile,
      quality,
      anomalies,
      periods: comparison,
      summaryReference,
    }));
    renderApp({ payload: makeCertainPayload(), analyzeSheet , section: "perfil" });

    await screen.findByRole("region", { name: "Perfil de la hoja activa" });

    expect(analyzeSheet).toHaveBeenCalledTimes(1);
    expect(analyzeSheet).toHaveBeenCalledWith({
      payload: makeCertainPayload(),
      hasHeader: true,
    });
    expect(screen.queryAllByText("Motor local no disponible")).toHaveLength(0);
  });

  // CB-01: si el análisis agrupado falla, el panel muestra «Motor local no
  // disponible» con reintentar, y reintentar vuelve a pedir el análisis.
  it("ofrece reintentar el análisis cuando el motor no responde", async () => {
    const analyzeSheet = vi.fn(async () => {
      throw new Error("timeout");
    });
    renderApp({ payload: makeCertainPayload(), analyzeSheet });

    await waitFor(() =>
      expect(screen.queryAllByText("Motor local no disponible").length).toBeGreaterThan(0)
    );

    fireEvent.click(screen.getAllByRole("button", { name: "Reintentar" })[0]!);

    await waitFor(() => expect(analyzeSheet).toHaveBeenCalledTimes(2));
  });

  // Regresión (revisión PR 35, punto 1): un HTTP 422 de /analyze llega como
  // `AnalyzeRequestError("invalid-request")`; perfil, calidad y anomalías
  // muestran «Petición no válida» sin el aviso de motor caído ni reintento.
  it("muestra «Petición no válida» sin reintento cuando /analyze rechaza con invalid-request", async () => {
    const analyzeSheet = vi.fn(async () => {
      throw new AnalyzeRequestError("invalid-request");
    });
    renderApp({ payload: makeCertainPayload(), analyzeSheet });

    await waitFor(() =>
      expect(screen.queryAllByText("Petición no válida")).toHaveLength(3)
    );

    expect(screen.queryAllByText("Motor local no disponible")).toHaveLength(0);
    expect(screen.queryAllByRole("button", { name: "Reintentar" })).toHaveLength(0);
  });

  // Regresión (revisión PR 35, punto 1): un error de motor caído sigue
  // mostrando «Motor local no disponible» con su botón de reintento.
  it("mantiene «Motor local no disponible» y el reintento con backend-unreachable", async () => {
    const analyzeSheet = vi.fn(async () => {
      throw new AnalyzeRequestError("backend-unreachable");
    });
    renderApp({ payload: makeCertainPayload(), analyzeSheet });

    await waitFor(() =>
      expect(screen.queryAllByText("Motor local no disponible")).toHaveLength(3)
    );
    expect(screen.queryAllByText("Petición no válida")).toHaveLength(0);

    fireEvent.click(screen.getAllByRole("button", { name: "Reintentar" })[0]!);

    await waitFor(() => expect(analyzeSheet).toHaveBeenCalledTimes(2));
  });

  // RF-02 / escenario 3: con más de 100 incidencias de calidad, la tabla
  // muestra las primeras 100 y un texto «y N más».
  it("muestra como mucho 100 incidencias de calidad y añade «y N más»", async () => {
    renderApp({
      section: "calidad",
      payload: makeCertainPayload(),
      analyzeSheet: vi.fn(async () => ({
        profile,
        quality: qualityWithIssues(105),
        anomalies,
        periods: comparison,
        summaryReference,
      })),
    });

    const qualitySection = await screen.findByRole("region", {
      name: "Diagnóstico de calidad de la hoja",
    });
    await waitFor(() => expect(within(qualitySection).getAllByRole("row")).toHaveLength(101));
    expect(within(qualitySection).getByText("y 5 más")).toBeTruthy();
  });

  it("alinea la tabla de calidad en cinco celdas por incidencia al reanalizar", async () => {
    const analyzeSheet = vi.fn(async () => ({
      profile,
      quality: qualityWithIssues(3),
      anomalies,
      periods: comparison,
      summaryReference,
    }));
    renderApp({ payload: makeCertainPayload(), analyzeSheet , section: "calidad" });

    const qualitySection = await screen.findByRole("region", {
      name: "Diagnóstico de calidad de la hoja",
    });
    const rows = within(qualitySection).getAllByRole("row");
    await waitFor(() => expect(rows).toHaveLength(4));
    for (const row of rows) {
      expect(row.children).toHaveLength(5);
    }

    fireEvent.click(screen.getByRole("button", { name: "Reanalizar" }));
    await waitFor(() => expect(analyzeSheet).toHaveBeenCalledTimes(2));
    const rowsAfter = within(qualitySection).getAllByRole("row");
    for (const row of rowsAfter) {
      expect(row.children).toHaveLength(5);
    }
  });

  // CB-02: con exactamente 100 incidencias, se muestran todas sin «y N más».
  it("muestra 100 incidencias de calidad sin el texto «y N más»", async () => {
    renderApp({
      section: "calidad",
      payload: makeCertainPayload(),
      analyzeSheet: vi.fn(async () => ({
        profile,
        quality: qualityWithIssues(100),
        anomalies,
        periods: comparison,
        summaryReference,
      })),
    });

    const qualitySection = await screen.findByRole("region", {
      name: "Diagnóstico de calidad de la hoja",
    });
    await waitFor(() => expect(within(qualitySection).getAllByRole("row")).toHaveLength(101));
    expect(within(qualitySection).queryByText(/^y \d+ más$/)).toBeNull();
  });

  // Ronda 5 / RF-01: los periodos llegan de /analyze y el panel los usa sin
  // invocar POST /periods al montar.
  it("usa los periodos de /analyze y no pide /periods al montar", async () => {
    const analyzeSheet = vi.fn(async () => ({
      profile,
      quality,
      anomalies,
      periods: periodsFromAnalyze,
      summaryReference,
    }));
    const comparePeriods = vi.fn(async () => comparison);
    renderApp({ payload: makeCertainPayload(), analyzeSheet, comparePeriods , section: "periodos" });

    await waitFor(() => expect(analyzeSheet).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("tab", { name: "Periodos" })).toBeEnabled();

    const periodsSection = await screen.findByRole("region", {
      name: "Comparación de periodos de la hoja activa",
    });
    await waitFor(() =>
      expect(within(periodsSection).getByText("2026-03")).toBeTruthy()
    );
    expect(comparePeriods).not.toHaveBeenCalled();
  });

  // Regresión: el cambio manual de granularidad pide /periods; si el motor no
  // responde, el aviso aparece en la sección pero los periodos iniciales del
  // análisis siguen pintados.
  it("pide /periods al cambiar la granularidad y mantiene los del análisis si falla", async () => {
    const analyzeSheet = vi.fn(async () => ({
      profile,
      quality,
      anomalies,
      periods: periodsFromAnalyze,
      summaryReference,
    }));
    const comparePeriods = vi.fn(async () => {
      throw new Error("timeout");
    });
    renderApp({ payload: makeCertainPayload(), analyzeSheet, comparePeriods , section: "periodos" });

    const periodsSection = await screen.findByRole("region", {
      name: "Comparación de periodos de la hoja activa",
    });
    await waitFor(() => expect(within(periodsSection).getByText("2026-03")).toBeTruthy());
    expect(comparePeriods).not.toHaveBeenCalled();

    fireEvent.change(within(periodsSection).getByLabelText("Granularidad"), {
      target: { value: "year" },
    });

    await waitFor(() => expect(comparePeriods).toHaveBeenCalledTimes(1));
    expect(comparePeriods).toHaveBeenLastCalledWith({
      payload: makeCertainPayload(),
      hasHeader: true,
      options: { granularity: "year", intervals: null },
    });
    await waitFor(() =>
      expect(within(periodsSection).getByText("Motor local no disponible")).toBeTruthy()
    );
    expect(within(periodsSection).getByText("2026-03")).toBeTruthy();
  });

  // RF-02 / escenario 2: «Preguntar sobre esto» en una incidencia de calidad
  // prellena el campo del chat y no envía nada hasta que la persona pregunta.
  it("prellena el chat desde una incidencia de calidad sin enviarla", async () => {
    const askQuestion = vi.fn(async () => answer);
    render(
      <App
        initialSection="calidad"
        title="DataPilot"
        loadSheet={vi.fn(async () => makeCertainPayload())}
        analyzeSheet={vi.fn(async () => ({
          profile,
          quality: qualityWithIssues(2),
          anomalies,
          periods: comparison,
          summaryReference,
        }))}
        comparePeriods={vi.fn(async () => comparison)}
        askQuestion={askQuestion}
      />
    );

    const qualitySection = await screen.findByRole("region", {
      name: "Diagnóstico de calidad de la hoja",
    });
    fireEvent.click(
      within(qualitySection).getAllByRole("button", { name: "Preguntar sobre esto" })[0]!
    );
    fireEvent.click(screen.getByRole("tab", { name: "Chat" }));

    const chat = screen.getByRole("region", { name: "Chat sobre el resumen calculado" });
    const input = within(chat).getByLabelText("Pregunta sobre la hoja") as HTMLInputElement;
    expect(input.value).toBe("¿Cuántas celdas vacías hay?");
    expect(askQuestion).not.toHaveBeenCalled();

    fireEvent.click(within(chat).getByRole("button", { name: "Preguntar" }));
    await waitFor(() => expect(askQuestion).toHaveBeenCalledTimes(1));
    expect(askQuestion).toHaveBeenLastCalledWith(
      makeCertainPayload(),
      "¿Cuántas celdas vacías hay?",
      periodsOptions,
      true,
      { summaryReference, previousEvidenceId: "quality.empty-cell" }
    );
  });

  // RF-02 / escenario 2: el prellenado también llega desde la fila de la
  // comparación de periodos.
  it("prellena el chat desde la comparación de periodos sin enviarla", async () => {
    const askQuestion = vi.fn(async () => answer);
    render(
      <App
        initialSection="periodos"
        title="DataPilot"
        loadSheet={vi.fn(async () => makeCertainPayload())}
        analyzeSheet={vi.fn(async () => ({
          profile,
          quality,
          anomalies,
          periods: periodsFromAnalyze,
          summaryReference,
        }))}
        comparePeriods={vi.fn(async () => comparison)}
        askQuestion={askQuestion}
      />
    );

    const periodsSection = await screen.findByRole("region", {
      name: "Comparación de periodos de la hoja activa",
    });
    await waitFor(() => expect(within(periodsSection).getByText("2026-03")).toBeTruthy());
    fireEvent.click(
      within(periodsSection).getByRole("button", { name: "Preguntar sobre esto" })
    );
    fireEvent.click(screen.getByRole("tab", { name: "Chat" }));

    const chat = screen.getByRole("region", { name: "Chat sobre el resumen calculado" });
    const input = within(chat).getByLabelText("Pregunta sobre la hoja") as HTMLInputElement;
    expect(input.value).toBe("¿Cuál es la variación porcentual del último periodo?");
    expect(askQuestion).not.toHaveBeenCalled();
  });

  it("reanalizar descarta la referencia caducada de los periodos manuales", async () => {
    sessionStorage.clear();
    const analyzeSheet = vi
      .fn()
      .mockResolvedValueOnce(analyzeResult("antigua"))
      .mockResolvedValueOnce(analyzeResult("nueva"));
    const comparePeriods = vi.fn(async () => ({ ...comparison, summaryReference: "antigua" }));
    const askQuestion = vi
      .fn()
      .mockRejectedValueOnce(new ChatRequestError("stale-summary"))
      .mockResolvedValue(answer);
    render(
      <App
        initialSection="periodos"
        title="DataPilot"
        loadSheet={vi.fn(async () => makeCertainPayload())}
        analyzeSheet={analyzeSheet}
        comparePeriods={comparePeriods}
        askQuestion={askQuestion}
      />
    );

    const periodsSection = await screen.findByRole("region", {
      name: "Comparación de periodos de la hoja activa",
    });
    fireEvent.change(within(periodsSection).getByLabelText("Granularidad"), {
      target: { value: "year" },
    });
    await waitFor(() => expect(comparePeriods).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("tab", { name: "Chat" }));

    const chat = await screen.findByRole("region", { name: "Chat sobre el resumen calculado" });
    fireEvent.change(within(chat).getByLabelText("Pregunta sobre la hoja"), {
      target: { value: answer.question },
    });
    fireEvent.click(within(chat).getByRole("button", { name: "Preguntar" }));
    await waitFor(() => expect(within(chat).getByText("Resumen caducado")).toBeTruthy());

    fireEvent.click(within(chat).getByRole("button", { name: "Analizar de nuevo" }));
    await waitFor(() => expect(analyzeSheet).toHaveBeenCalledTimes(2));
    expect(comparePeriods).toHaveBeenCalledTimes(1);
    expect(within(chat).queryByText("Resumen caducado")).toBeNull();

    const chatAfter = await screen.findByRole("region", { name: "Chat sobre el resumen calculado" });
    fireEvent.change(within(chatAfter).getByLabelText("Pregunta sobre la hoja"), {
      target: { value: answer.question },
    });
    fireEvent.click(within(chatAfter).getByRole("button", { name: "Preguntar" }));
    await waitFor(() => expect(askQuestion).toHaveBeenCalledTimes(2));
    expect(askQuestion).toHaveBeenLastCalledWith(
      makeCertainPayload(),
      answer.question,
      periodsOptions,
      true,
      { summaryReference: "nueva" }
    );
  });
});
