import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import InsightsSection from "../../../src/taskpane/components/InsightsSection";
import type { SheetPayload } from "../../../src/shared/sheetPayload";
import type { InsightsReport } from "../../../src/shared/sheetInsights";

type InsightsStatus = React.ComponentProps<typeof InsightsSection>["status"];

const payload: SheetPayload = {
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

const report: InsightsReport = {
  sheetName: payload.sheetName,
  address: payload.address,
  insights: [
    {
      text: "Las unidades suben respecto al periodo anterior.",
      evidenceIds: [],
    },
  ],
  evidence: [],
  source: "resumen-calculado",
};

function renderInsights(status: InsightsStatus, disabled?: boolean, reportValue = report) {
  const onExplain = vi.fn();
  render(
    <InsightsSection
      payload={payload}
      report={reportValue}
      status={status}
      disabled={disabled}
      onExplain={onExplain}
      onRetry={() => undefined}
      onReanalyze={() => undefined}
    />
  );
  return onExplain;
}

afterEach(cleanup);

describe("InsightsSection", () => {
  // RF-01 / escenario 1: con la prop `disabled` activa (encabezado pendiente),
  // el botón de explicar queda deshabilitado y el clic no pide el informe.
  it("deshabilita el botón de explicar cuando la prop disabled es true", () => {
    const onExplain = renderInsights("idle", true);

    const explain = screen.getByRole("button", { name: "Explicar resultados" });
    expect(explain).toBeDisabled();
    fireEvent.click(explain);
    expect(onExplain).not.toHaveBeenCalled();
  });

  // RF-01 / escenario 2: durante la petición el botón queda deshabilitado
  // hasta que el informe termina.
  it("deshabilita el botón de explicar mientras el estado es requesting", () => {
    const onExplain = renderInsights("requesting");

    const explain = screen.getByRole("button", { name: "Explicar resultados" });
    expect(explain).toBeDisabled();
    fireEvent.click(explain);
    expect(onExplain).not.toHaveBeenCalled();
  });

  // CB-01: sin la prop `disabled` y fuera de petición, el botón se puede
  // pulsar y pide el informe.
  it("habilita el botón de explicar sin la prop disabled y con el estado idle", () => {
    const onExplain = renderInsights("idle");

    const explain = screen.getByRole("button", { name: "Explicar resultados" });
    expect(explain).toBeEnabled();
    fireEvent.click(explain);
    expect(onExplain).toHaveBeenCalledTimes(1);
  });

  it("ofrece reanalizar cuando el resumen está caducado", () => {
    const onReanalyze = vi.fn();
    render(
      <InsightsSection
        payload={payload}
        report={null}
        status="stale-summary"
        onExplain={() => undefined}
        onRetry={() => undefined}
        onReanalyze={onReanalyze}
      />
    );

    expect(screen.getByText("Resumen caducado")).toBeTruthy();
    expect(screen.queryByText("Motor local no disponible")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Analizar de nuevo" }));
    expect(onReanalyze).toHaveBeenCalledTimes(1);
  });
});
