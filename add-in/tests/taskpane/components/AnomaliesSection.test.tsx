import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import AnomaliesSection from "../../../src/taskpane/components/AnomaliesSection";
import type { SheetPayload } from "../../../src/shared/sheetPayload";
import type { SheetAnomalies } from "../../../src/shared/sheetAnomalies";

function makePayload(): SheetPayload {
  return {
    sheetName: "Ventas",
    address: "A1:C4",
    values: [
      ["fecha", "unidades", "total"],
      ["2026-01-03", 3, 46.5],
      ["2026-01-10", 10, 200],
      ["2026-01-17", 4, 60],
    ],
    formulas: [
      ["", "", ""],
      ["", "", ""],
      ["", "", ""],
      ["", "", ""],
    ],
    text: [
      ["fecha", "unidades", "total"],
      ["2026-01-03", "3", "46.5"],
      ["2026-01-10", "10", "200"],
      ["2026-01-17", "4", "60"],
    ],
    rowCount: 4,
    columnCount: 3,
  };
}

function makeAnomalies(anomalyCount: number): SheetAnomalies {
  return {
    sheetName: "Ventas",
    address: "A1:C4",
    anomalyCount,
    anomalies: Array.from({ length: anomalyCount }, (_, anomalyIndex) => ({
      column: "unidades",
      columnIndex: 1,
      row: anomalyIndex + 2,
      value: 500 + anomalyIndex,
      method: "iqr",
      deviation: 490,
      reason: `El valor ${500 + anomalyIndex} se aleja 490 de la mediana 10.`,
    })),
  };
}

function renderAnomalies(anomalies: SheetAnomalies | null) {
  return render(
    <AnomaliesSection
      payload={makePayload()}
      anomalies={anomalies}
      status="ready"
      onRetry={vi.fn()}
    />
  );
}

describe("AnomaliesSection", () => {
  afterEach(cleanup);

  // RF-02 / escenario 4: con más de 100 hallazgos, la tabla muestra los
  // primeros 100 y añade un texto «y N más».
  it("muestra como mucho 100 anomalías y añade «y N más»", async () => {
    renderAnomalies(makeAnomalies(300));

    const section = await screen.findByRole("region", {
      name: "Anomalías potenciales de la hoja activa",
    });
    await waitFor(() => expect(within(section).getAllByRole("row")).toHaveLength(101));
    expect(within(section).getByText("y 200 más")).toBeTruthy();
  });

  it("usa el total del backend para «y N más» cuando la lista viene recortada", async () => {
    const truncated = makeAnomalies(105);
    truncated.anomalies = truncated.anomalies.slice(0, 100);
    renderAnomalies(truncated);

    const section = await screen.findByRole("region", {
      name: "Anomalías potenciales de la hoja activa",
    });
    await waitFor(() => expect(within(section).getAllByRole("row")).toHaveLength(101));
    expect(within(section).getByText("y 5 más")).toBeTruthy();
  });

// CB-02: con exactamente 100 hallazgos se muestran todos sin «y N más».
  it("muestra 100 anomalías sin el texto «y N más»", async () => {
    renderAnomalies(makeAnomalies(100));

    const section = await screen.findByRole("region", {
      name: "Anomalías potenciales de la hoja activa",
    });
    await waitFor(() => expect(within(section).getAllByRole("row")).toHaveLength(101));
    expect(within(section).queryByText(/^y \d+ más$/)).toBeNull();
  });

  it("avisa cuando la hoja no tiene anomalías potenciales", () => {
    renderAnomalies({ sheetName: "Ventas", address: "A1:C4", anomalyCount: 0, anomalies: [] });

    expect(screen.getByText("La hoja no tiene anomalías potenciales.")).toBeTruthy();
  });

  // RF-02 / escenario 2: «Preguntar sobre esto» prellena la pregunta del chat
  // con la evidencia del método y la columna de la anomalía; no envía nada
  // por sí misma.
  it("ofrece preguntar sobre una anomalía con su pregunta y su evidencia", async () => {
    const onAskAbout = vi.fn();
    render(
      <AnomaliesSection
        payload={makePayload()}
        anomalies={makeAnomalies(1)}
        status="ready"
        onRetry={vi.fn()}
        onAskAbout={onAskAbout}
      />
    );

    const section = await screen.findByRole("region", {
      name: "Anomalías potenciales de la hoja activa",
    });
    fireEvent.click(within(section).getByRole("button", { name: "Preguntar sobre esto" }));

    expect(onAskAbout).toHaveBeenCalledTimes(1);
    expect(onAskAbout).toHaveBeenCalledWith(
      "¿Cuántas anomalías por IQR hay en la columna unidades?",
      "anomalies.method.iqr.column-1"
    );
  });

  // La evidencia sigue a la columna de la anomalía: con la anomalía en otra
  // columna, la pregunta nombra esa columna y la evidencia es la de ese índice.
  it("usa la evidencia de la columna de la anomalía, no la del método", async () => {
    const onAskAbout = vi.fn();
    const anomalies = makeAnomalies(1);
    anomalies.anomalies[0] = { ...anomalies.anomalies[0], column: "total", columnIndex: 2 };
    render(
      <AnomaliesSection
        payload={makePayload()}
        anomalies={anomalies}
        status="ready"
        onRetry={vi.fn()}
        onAskAbout={onAskAbout}
      />
    );

    const section = await screen.findByRole("region", {
      name: "Anomalías potenciales de la hoja activa",
    });
    fireEvent.click(within(section).getByRole("button", { name: "Preguntar sobre esto" }));

    expect(onAskAbout).toHaveBeenCalledWith(
      "¿Cuántas anomalías por IQR hay en la columna total?",
      "anomalies.method.iqr.column-2"
    );
  });

  it("con una anomalía sin columna nombra el método sin columna", async () => {
    const onAskAbout = vi.fn();
    render(
      <AnomaliesSection
        payload={makePayload()}
        anomalies={{
          sheetName: "Ventas",
          address: "A1:C4",
          anomalyCount: 1,
          anomalies: [
            {
              column: "",
              columnIndex: 0,
              row: 2,
              value: 500,
              method: "moving-average",
              deviation: 490,
              reason: "El valor 500 se aleja de la media móvil.",
            },
          ],
        }}
        status="ready"
        onRetry={vi.fn()}
        onAskAbout={onAskAbout}
      />
    );

    const section = await screen.findByRole("region", {
      name: "Anomalías potenciales de la hoja activa",
    });
    fireEvent.click(within(section).getByRole("button", { name: "Preguntar sobre esto" }));

    expect(onAskAbout).toHaveBeenCalledWith(
      "¿Cuántas anomalías por Media móvil hay?",
      "anomalies.method.moving-average"
    );
  });

  // Regresión (revisión PR 35, punto 1): con el estado `invalid-request`
  // (HTTP 422 de /analyze) la sección muestra «Petición no válida», no el
  // aviso de motor caído ni el botón de reintento.
  it("muestra «Petición no válida» sin reintento con el estado invalid-request", async () => {
    render(
      <AnomaliesSection
        payload={makePayload()}
        anomalies={null}
        status="invalid-request"
        onRetry={vi.fn()}
      />
    );

    const section = await screen.findByRole("region", {
      name: "Anomalías potenciales de la hoja activa",
    });
    expect(within(section).getByText("Petición no válida")).toBeTruthy();
    expect(within(section).queryByText("Motor local no disponible")).toBeNull();
    expect(within(section).queryByRole("button", { name: "Reintentar" })).toBeNull();
  });
});
