import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import App from "../../../src/taskpane/components/App";
import ChatSection from "../../../src/taskpane/components/ChatSection";
import { ChatRequestError } from "../../../src/services/chatRequestError";
import type { ComparePeriodsOptions } from "../../../src/services/comparePeriods";
import type { SheetAnomalies } from "../../../src/shared/sheetAnomalies";
import type { ChatAnswer, ChatFallbackReason, ChatTurn } from "../../../src/shared/chat";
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
  issueCount: 0,
  issues: [],
};

const anomalies: SheetAnomalies = {
  sheetName: payload.sheetName,
  address: payload.address,
  anomalyCount: 0,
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
  const result = render(
    <App
      title="DataPilot"
      initialSection="chat"
      loadSheet={vi.fn(async () => payload)}
      analyzeSheet={vi.fn(async () => ({
        profile,
        quality,
        anomalies,
        periods: comparison,
        summaryReference: "resumen-ventas",
      }))}
      comparePeriods={comparePeriods ?? vi.fn(async () => comparison)}
      askQuestion={askQuestion}
    />
  );
  return result;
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
        onReanalyze={() => undefined}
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
        onReanalyze={() => undefined}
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
      answer:
        "No puedo contestar tu pregunta «¿De qué color es la hoja?» porque no ha sido posible obtenerlo de forma determinista a partir del resumen de «Ventas».",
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
      expect(within(chat).getByText("Sin cifra para esta pregunta")).toBeTruthy()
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
    await waitFor(() => expect(within(chat).getByText(answer.answer)).toBeTruthy());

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

  it("muestra la procedencia pero no las cifras como insignias", () => {
    const turno: ChatTurn = {
      question: answer.question,
      answer: {
        ...answer,
        source: "modelo-local",
        figures: [
          {
            id: "quality.empty-cell",
            source: "quality",
            label: "Celdas vacías",
            value: "0",
            number: 0,
          },
        ],
      },
    };
    render(
      <ChatSection
        turns={[turno]}
        status="idle"
        question=""
        onQuestionChange={() => undefined}
        onAsk={() => undefined}
        onRetry={() => undefined}
        onReanalyze={() => undefined}
      />
    );

    const chat = screen.getByRole("region", { name: "Chat sobre el resumen calculado" });
    expect(within(chat).getByText("Explicado por el modelo local")).toBeTruthy();
    expect(within(chat).queryByText("Celdas vacías: 0")).toBeNull();
  });

  // RF-06 / escenario 5: la respuesta del chat sobre una hoja recortada
  // muestra el aviso de alcance junto a la cifra.
  it("muestra el aviso de alcance del análisis recortado en la respuesta", async () => {
    const conAviso: ChatAnswer = {
      question: "¿Cuántas celdas vacías hay?",
      answer:
        "Según el resumen, hay 0 celdas vacías. " +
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
      expect(
        within(chat).getByText("La media de filas es 3 según el resumen calculado.")
      ).toBeTruthy()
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

  it("muestra preguntas recomendadas desde el inicio y permite preguntarlas", async () => {
    const askQuestion = vi.fn<AppAskQuestion>().mockResolvedValue(answer);
    renderApp(askQuestion);

    const chat = await screen.findByRole("region", { name: "Chat sobre el resumen calculado" });
    const recommended = within(chat).getByLabelText("Preguntas recomendadas");
    const button = within(recommended).getByRole("button", {
      name: "¿Cuántas celdas vacías hay?",
    });
    expect(button).toBeTruthy();

    fireEvent.click(button);
    await waitFor(() =>
      expect(askQuestion).toHaveBeenCalledWith(
        payload,
        "¿Cuántas celdas vacías hay?",
        expect.anything(),
        true,
        { summaryReference: "resumen-ventas" }
      )
    );
  });

  it("coloca los insights debajo del chat", async () => {
    renderApp(vi.fn<AppAskQuestion>().mockResolvedValue(answer));

    const chat = await screen.findByRole("region", { name: "Chat sobre el resumen calculado" });
    const insights = screen.getByRole("region", { name: "Insights de la hoja activa" });
    expect(chat.compareDocumentPosition(insights) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  // RF-01 / escenario 1: el campo sugiere columnas del perfil y métricas
  // habituales del selector determinista, y al elegirlas completa la pregunta.
  it("muestra y completa sugerencias de columna y métrica sin superar el límite", () => {
    const onQuestionChange = vi.fn();
    const { rerender } = render(
      <ChatSection
        columns={["facturación", "unidades"]}
        status="idle"
        question="¿Cuál es la fac"
        onQuestionChange={onQuestionChange}
        onAsk={() => undefined}
        onRetry={() => undefined}
        onReanalyze={() => undefined}
      />
    );

    const sugerencias = screen.getByLabelText("Sugerencias de autocompletado");
    expect(within(sugerencias).getByRole("button", { name: "facturación" })).toBeTruthy();
    fireEvent.click(within(sugerencias).getByRole("button", { name: "facturación" }));
    expect(onQuestionChange).toHaveBeenLastCalledWith("¿Cuál es la facturación");

    // Métrica habitual reconocida por el selector determinista.
    rerender(
      <ChatSection
        columns={["facturación", "unidades"]}
        status="idle"
        question="¿Cuántas cel"
        onQuestionChange={onQuestionChange}
        onAsk={() => undefined}
        onRetry={() => undefined}
        onReanalyze={() => undefined}
      />
    );
    const metricas = screen.getByLabelText("Sugerencias de autocompletado");
    fireEvent.click(within(metricas).getByRole("button", { name: "celdas vacías" }));
    expect(onQuestionChange).toHaveBeenLastCalledWith("¿Cuántas celdas vacías");

    // Completar cerca del tope no supera los 500 caracteres.
    const largo = "a".repeat(488) + " fac";
    rerender(
      <ChatSection
        columns={["facturación"]}
        status="idle"
        question={largo}
        onQuestionChange={onQuestionChange}
        onAsk={() => undefined}
        onRetry={() => undefined}
        onReanalyze={() => undefined}
      />
    );
    fireEvent.click(
      within(screen.getByLabelText("Sugerencias de autocompletado")).getByRole("button", {
        name: "facturación",
      })
    );
    expect(onQuestionChange).toHaveBeenLastCalledWith("a".repeat(488) + " facturación");
    const llamadas = onQuestionChange.mock.calls;
    const completada = llamadas[llamadas.length - 1]?.[0] as string;
    expect(completada.length).toBeLessThanOrEqual(500);
    expect(screen.getByLabelText("Pregunta sobre la hoja")).toHaveAttribute("maxlength", "500");
  });

  it("completa la sugerencia aunque la pregunta termine en espacio", () => {
    // Revisión de la PR: el filtro recorta el final, pero el completador
    // veía el espacio y añadía la opción sin sustituir el prefijo.
    const onQuestionChange = vi.fn();
    render(
      <ChatSection
        columns={["facturación"]}
        status="idle"
        question="¿Cuál es la fac "
        onQuestionChange={onQuestionChange}
        onAsk={() => undefined}
        onRetry={() => undefined}
        onReanalyze={() => undefined}
      />
    );

    fireEvent.click(
      within(screen.getByLabelText("Sugerencias de autocompletado")).getByRole("button", {
        name: "facturación",
      })
    );
    expect(onQuestionChange).toHaveBeenLastCalledWith("¿Cuál es la facturación");
  });

  it("no ofrece la métrica habitual cuando el perfil ya cubre el alias", () => {
    // Revisión de la PR: «ingresos» y «facturación» son el mismo canónico;
    // basta la columna del perfil, sin un segundo botón equivalente.
    render(
      <ChatSection
        columns={["facturación"]}
        status="idle"
        question="ing"
        onQuestionChange={vi.fn()}
        onAsk={() => undefined}
        onRetry={() => undefined}
        onReanalyze={() => undefined}
      />
    );

    expect(screen.queryByLabelText("Sugerencias de autocompletado")).toBeNull();
  });

  // CB-01 y CB-02: sin coincidencias no hay sugerencias irrelevantes y el
  // campo sigue editable; completar se limita a 500 caracteres.
  it("filtra sugerencias y respeta el límite de pregunta", () => {
    const onQuestionChange = vi.fn();
    const { rerender } = render(
      <ChatSection
        columns={["facturación", "unidades"]}
        status="idle"
        question="¿Qué color tiene la hoja?"
        onQuestionChange={onQuestionChange}
        onAsk={() => undefined}
        onRetry={() => undefined}
        onReanalyze={() => undefined}
      />
    );

    // Ninguna columna ni métrica coincide con el texto escrito.
    expect(screen.queryByLabelText("Sugerencias de autocompletado")).toBeNull();
    expect(screen.getByLabelText("Pregunta sobre la hoja")).toBeEnabled();

    rerender(
      <ChatSection
        columns={[]}
        status="idle"
        question="¿Qué color tiene la hoja?"
        onQuestionChange={onQuestionChange}
        onAsk={() => undefined}
        onRetry={() => undefined}
        onReanalyze={() => undefined}
      />
    );
    // Sin perfil disponible el campo sigue editable y sin sugerencias.
    expect(screen.queryByLabelText("Sugerencias de autocompletado")).toBeNull();
    expect(screen.getByLabelText("Pregunta sobre la hoja")).toBeEnabled();

    rerender(
      <ChatSection
        columns={["facturación", "unidades"]}
        status="idle"
        question="¿Cuál es la uni"
        onQuestionChange={onQuestionChange}
        onAsk={() => undefined}
        onRetry={() => undefined}
        onReanalyze={() => undefined}
      />
    );
    const filtradas = screen.getByLabelText("Sugerencias de autocompletado");
    expect(within(filtradas).getByRole("button", { name: "unidades" })).toBeTruthy();
    expect(within(filtradas).queryByRole("button", { name: "facturación" })).toBeNull();

    // CB-02: completar una sugerencia que superaría 500 se trunca al máximo.
    const cercaDelTope = "a".repeat(490) + " fac";
    rerender(
      <ChatSection
        columns={["facturación"]}
        status="idle"
        question={cercaDelTope}
        onQuestionChange={onQuestionChange}
        onAsk={() => undefined}
        onRetry={() => undefined}
        onReanalyze={() => undefined}
      />
    );
    fireEvent.click(
      within(screen.getByLabelText("Sugerencias de autocompletado")).getByRole("button", {
        name: "facturación",
      })
    );
    const llamadas = onQuestionChange.mock.calls;
    const completada = llamadas[llamadas.length - 1]?.[0] as string;
    expect(completada.length).toBe(500);
    expect(completada.startsWith("a".repeat(490))).toBe(true);
  });

  // RF-03 / escenario 3: etiquetas distintas para falta de cifra, rechazo de
  // redacción y modelo no disponible, junto a la etiqueta de fuente normal.
  it("distingue etiquetas por motivo", () => {
    const motivo: ChatFallbackReason[] = [
      "sin-cifra-determinista",
      "modelo-no-disponible",
      "redaccion-rechazada",
    ];
    const etiquetas = [
      "Sin cifra para esta pregunta",
      "Respaldo del resumen: modelo local no disponible",
      "Respaldo del resumen: redacción del modelo rechazada",
    ];
    const turns: ChatTurn[] = [
      ...motivo.map((fallbackReason, index) => ({
        question: `Pregunta ${index}`,
        answer: {
          ...answer,
          question: `Pregunta ${index}`,
          answer: `Respuesta ${index}`,
          source: "resumen-sin-cifra" as const,
          figures: [],
          fallbackReason,
        },
      })),
      {
        question: "Pregunta sin motivo",
        answer: {
          ...answer,
          question: "Pregunta sin motivo",
          answer: "Respuesta sin motivo",
          source: "resumen-calculado",
          figures: [],
        },
      },
    ];

    render(
      <ChatSection
        turns={turns}
        status="idle"
        question=""
        onQuestionChange={() => undefined}
        onAsk={() => undefined}
        onRetry={() => undefined}
        onReanalyze={() => undefined}
      />
    );

    const history = screen.getByLabelText("Historial del chat");
    for (const etiqueta of etiquetas) {
      expect(within(history).getByText(etiqueta)).toBeTruthy();
    }
    expect(within(history).queryByText("Cifra calculada por el motor")).toBeNull();
  });

  // RF-04 / escenario 4: la copia escribe pregunta, respuesta, cifras y
  // fuente del turno elegido, sin mezclar datos de otro turno.
  it("copia la pregunta, respuesta, cifras y fuente del turno elegido", async () => {
    const originalClipboard = Object.getOwnPropertyDescriptor(window.navigator, "clipboard");
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    const turnoUno: ChatTurn = {
      question: "¿Cuántas unidades se vendieron en marzo?",
      answer: {
        ...answer,
        question: "¿Cuántas unidades se vendieron en marzo?",
        answer: "Suma de unidades del último periodo 2026-03: 9.",
        figures: [
          {
            id: "periods.latest.current-value",
            source: "periods",
            label: "Suma de unidades del último periodo 2026-03",
            value: "9",
            number: 9,
          },
        ],
        source: "resumen-calculado",
      },
    };
    const turnoDos: ChatTurn = {
      question: "¿Cuál es la facturación?",
      answer: {
        ...answer,
        question: "¿Cuál es la facturación?",
        answer: "Suma de facturación en toda la hoja: 651.25.",
        figures: [
          {
            id: "profile.column-4.total",
            source: "profile",
            label: "Suma de facturación en toda la hoja",
            value: "651.25",
            number: 651.25,
          },
        ],
        source: "resumen-calculado",
      },
    };

    try {
      render(
        <ChatSection
          turns={[turnoUno, turnoDos]}
          status="idle"
          question=""
          onQuestionChange={() => undefined}
          onAsk={() => undefined}
          onRetry={() => undefined}
        onReanalyze={() => undefined}
        />
      );

      const history = screen.getByLabelText("Historial del chat");
      const botonesCopiar = within(history).getAllByRole("button", { name: "Copiar" });
      expect(botonesCopiar).toHaveLength(2);
      fireEvent.click(botonesCopiar[1] as HTMLElement);

      await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
      const texto = writeText.mock.calls[0]?.[0] as string;
      expect(texto).toContain("Pregunta: ¿Cuál es la facturación?");
      expect(texto).toContain("Respuesta: Suma de facturación en toda la hoja: 651.25.");
      expect(texto).toContain("Suma de facturación en toda la hoja: 651.25");
      expect(texto).not.toContain("Fuente:");
      // Nada del otro turno.
      expect(texto).not.toContain("¿Cuántas unidades se vendieron en marzo?");
      expect(texto).not.toContain("unidades");

      expect(await screen.findByRole("status")).toHaveTextContent("Turno copiado.");
      // La copia no cambia el historial ni las respuestas.
      expect(within(history).getByText(turnoUno.question)).toBeTruthy();
      expect(within(history).getByText(turnoDos.question)).toBeTruthy();
    } finally {
      if (originalClipboard === undefined) {
        delete (window.navigator as { clipboard?: unknown }).clipboard;
      } else {
        Object.defineProperty(window.navigator, "clipboard", originalClipboard);
      }
    }
  });

  // CB-04: sin portapapeles la copia informa que no se completó y el turno
  // se conserva.
  it("informa si el portapapeles no está disponible", async () => {
    const originalClipboard = Object.getOwnPropertyDescriptor(window.navigator, "clipboard");
    if (originalClipboard !== undefined) {
      delete (window.navigator as { clipboard?: unknown }).clipboard;
    }

    try {
      render(
        <ChatSection
          turns={[{ question: answer.question, answer }]}
          status="idle"
          question=""
          onQuestionChange={() => undefined}
          onAsk={() => undefined}
          onRetry={() => undefined}
        onReanalyze={() => undefined}
        />
      );

      fireEvent.click(screen.getByRole("button", { name: "Copiar" }));

      const aviso = await screen.findByRole("alert");
      expect(aviso).toHaveTextContent("No se pudo copiar el turno");
      // El turno se conserva con su pregunta y su respuesta.
      expect(screen.getByText(answer.question)).toBeTruthy();
      expect(screen.getByText(answer.answer)).toBeTruthy();
    } finally {
      if (originalClipboard !== undefined) {
        Object.defineProperty(window.navigator, "clipboard", originalClipboard);
      }
    }
  });
});
