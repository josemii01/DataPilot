import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import PeriodsSection from "../../../src/taskpane/components/PeriodsSection";
import type { ComparePeriodsOptions } from "../../../src/services/comparePeriods";
import type { SheetPayload } from "../../../src/shared/sheetPayload";
import type { SheetPeriodComparison } from "../../../src/shared/sheetPeriods";

function makePayload(sheetName = "Ventas"): SheetPayload {
  return {
    sheetName,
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

const initialComparison: SheetPeriodComparison = {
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

interface RepeatingParentProps {
  payload: SheetPayload;
  onCompare: (options: ComparePeriodsOptions) => void;
}

// El padre crea un `onCompare` nuevo en cada render, como hacía App antes del
// arreglo: la prueba detecta si la sección vuelve a comparar sin cambiar de
// granularidad.
const RepeatingParent: React.FC<RepeatingParentProps> = (props: RepeatingParentProps) => {
  const { payload, onCompare } = props;
  const [tick, setTick] = React.useState(0);

  return (
    <div>
      <button type="button" onClick={() => setTick((value) => value + 1)}>
        Re-render
      </button>
      <span>{tick}</span>
      <PeriodsSection
        payload={payload}
        comparison={null}
        status="idle"
        initialPeriods={null}
        onCompare={(options) => onCompare(options)}
        onRetry={() => undefined}
      />
    </div>
  );
};

afterEach(cleanup);

describe("PeriodsSection", () => {
  it("compara una vez al montarse y no repite la petición en cada render del padre", () => {
    const onCompare = vi.fn();
    render(<RepeatingParent payload={makePayload()} onCompare={onCompare} />);

    expect(onCompare).toHaveBeenCalledTimes(1);
    expect(onCompare).toHaveBeenCalledWith({ granularity: "month", intervals: null });

    const reRender = screen.getByRole("button", { name: "Re-render" });
    fireEvent.click(reRender);
    fireEvent.click(reRender);
    fireEvent.click(reRender);

    expect(onCompare).toHaveBeenCalledTimes(1);
  });

  it("compara una vez por granularidad elegida", () => {
    const onCompare = vi.fn();
    render(<RepeatingParent payload={makePayload()} onCompare={onCompare} />);

    fireEvent.change(screen.getByLabelText("Granularidad"), { target: { value: "year" } });

    expect(onCompare).toHaveBeenCalledTimes(2);
    expect(onCompare).toHaveBeenLastCalledWith({ granularity: "year", intervals: null });
  });

  it("vuelve a la granularidad del análisis cuando cambia resetKey", () => {
    const onCompare = vi.fn();
    const payload = makePayload();
    const renderWithKey = (resetKey: number) => (
      <PeriodsSection
        payload={payload}
        comparison={null}
        status="idle"
        initialPeriods={initialComparison}
        resetKey={resetKey}
        onCompare={onCompare}
        onRetry={() => undefined}
      />
    );
    const { rerender } = render(renderWithKey(0));

    fireEvent.change(screen.getByLabelText("Granularidad"), { target: { value: "year" } });
    expect(onCompare).toHaveBeenCalledWith({ granularity: "year", intervals: null });
    onCompare.mockClear();

    rerender(renderWithKey(1));

    expect(screen.getByLabelText("Granularidad")).toHaveValue("month");
    expect(onCompare).not.toHaveBeenCalled();
  });

  // RF-01 / escenario 1: al confirmar «Sí, es encabezado», App pasa otro
  // valor de `hasHeader` y la comparación se relanza con el valor nuevo.
  it("relanza la comparación cuando cambia hasHeader", () => {
    const onCompare = vi.fn();
    const payload = makePayload();
    const { rerender } = render(
      <PeriodsSection
        payload={payload}
        hasHeader={false}
        comparison={null}
        status="idle"
        initialPeriods={null}
        onCompare={onCompare}
        onRetry={() => undefined}
      />
    );

    expect(onCompare).toHaveBeenCalledTimes(1);
    expect(onCompare).toHaveBeenLastCalledWith({ granularity: "month", intervals: null });

    rerender(
      <PeriodsSection
        payload={payload}
        hasHeader={true}
        comparison={null}
        status="idle"
        initialPeriods={null}
        onCompare={onCompare}
        onRetry={() => undefined}
      />
    );

    expect(onCompare).toHaveBeenCalledTimes(2);
    expect(onCompare).toHaveBeenLastCalledWith({ granularity: "month", intervals: null });

    // Con la misma hoja y el mismo `hasHeader`, un `onCompare` nuevo (por
    // identidad) no vuelve a pedir la comparación.
    rerender(
      <PeriodsSection
        payload={payload}
        hasHeader={true}
        comparison={null}
        status="idle"
        initialPeriods={null}
        onCompare={(options) => onCompare(options)}
        onRetry={() => undefined}
      />
    );

    expect(onCompare).toHaveBeenCalledTimes(2);
  });

  it("vuelve a comparar cuando cambia la hoja", () => {
    const onCompare = vi.fn();
    const { rerender } = render(
      <RepeatingParent payload={makePayload("Ventas")} onCompare={onCompare} />
    );

    rerender(<RepeatingParent payload={makePayload("Compras")} onCompare={onCompare} />);

    expect(onCompare).toHaveBeenCalledTimes(2);
    expect(onCompare).toHaveBeenLastCalledWith({ granularity: "month", intervals: null });
  });

  // Ronda 5 / RF-01: los periodos iniciales llegan de /analyze; la sección los
  // pinta sin invocar POST /periods al montar.
  it("no pide periodos al montar cuando recibe periodos iniciales", () => {
    const onCompare = vi.fn();
    render(
      <PeriodsSection
        payload={makePayload()}
        comparison={null}
        status="idle"
        initialPeriods={initialComparison}
        onCompare={onCompare}
        onRetry={() => undefined}
      />
    );

    expect(onCompare).not.toHaveBeenCalled();
    expect(
      screen.getByRole("table", { name: "Comparaciones de periodos de la hoja" })
    ).toBeTruthy();
    expect(screen.getByText("2026-03")).toBeTruthy();
  });

  // Ronda 5 / RF-01: con periodos iniciales, un cambio manual de granularidad
  // sí vuelve a pedir la comparación.
  it("pide periodos al cambiar la granularidad aunque tenga periodos iniciales", () => {
    const onCompare = vi.fn();
    render(
      <PeriodsSection
        payload={makePayload()}
        comparison={null}
        status="idle"
        initialPeriods={initialComparison}
        onCompare={onCompare}
        onRetry={() => undefined}
      />
    );

    fireEvent.change(screen.getByLabelText("Granularidad"), { target: { value: "year" } });

    expect(onCompare).toHaveBeenCalledTimes(1);
    expect(onCompare).toHaveBeenCalledWith({ granularity: "year", intervals: null });
  });

  // Regresión: `undefined` es análisis pendiente; al montar no se pide
  // /periods ni por cambios de hoja o encabezado, y un cambio manual de
  // granularidad sí lo pide.
  it("no pide periodos con el análisis pendiente y sí al cambiar la granularidad", () => {
    const onCompare = vi.fn();
    const { rerender } = render(
      <PeriodsSection
        payload={makePayload()}
        hasHeader={false}
        comparison={null}
        status="idle"
        initialPeriods={undefined}
        onCompare={onCompare}
        onRetry={() => undefined}
      />
    );

    expect(onCompare).not.toHaveBeenCalled();

    // Mientras el análisis sigue pendiente, una hoja o un encabezado nuevos
    // tampoco piden la comparación.
    rerender(
      <PeriodsSection
        payload={makePayload("Compras")}
        hasHeader={true}
        comparison={null}
        status="idle"
        initialPeriods={undefined}
        onCompare={onCompare}
        onRetry={() => undefined}
      />
    );

    expect(onCompare).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Granularidad"), { target: { value: "year" } });

    expect(onCompare).toHaveBeenCalledTimes(1);
    expect(onCompare).toHaveBeenCalledWith({ granularity: "year", intervals: null });
  });

  // Regresión: cuando los periodos iniciales llegan (dejan de ser
  // `undefined`), se muestran sin pedir la comparación.
  it("pinta los periodos iniciales cuando llegan sin pedir la comparación", () => {
    const onCompare = vi.fn();
    const { rerender } = render(
      <PeriodsSection
        payload={makePayload()}
        comparison={null}
        status="idle"
        initialPeriods={undefined}
        onCompare={onCompare}
        onRetry={() => undefined}
      />
    );

    expect(onCompare).not.toHaveBeenCalled();

    rerender(
      <PeriodsSection
        payload={makePayload()}
        comparison={null}
        status="idle"
        initialPeriods={initialComparison}
        onCompare={onCompare}
        onRetry={() => undefined}
      />
    );

    expect(onCompare).not.toHaveBeenCalled();
    expect(
      screen.getByRole("table", { name: "Comparaciones de periodos de la hoja" })
    ).toBeTruthy();
    expect(screen.getByText("2026-03")).toBeTruthy();
  });

  // Regresión: los periodos iniciales no dependen del estado de una petición
  // previa a /periods; antes una petición sin motor los escondía.
  it("pinta los periodos iniciales aunque una petición previa quedara sin motor", () => {
    const onCompare = vi.fn();
    render(
      <PeriodsSection
        payload={makePayload()}
        comparison={null}
        status="backend-unreachable"
        initialPeriods={initialComparison}
        onCompare={onCompare}
        onRetry={() => undefined}
      />
    );

    expect(screen.getByText("Motor local no disponible")).toBeTruthy();
    expect(
      screen.getByRole("table", { name: "Comparaciones de periodos de la hoja" })
    ).toBeTruthy();
    expect(screen.getByText("2026-03")).toBeTruthy();
    expect(onCompare).not.toHaveBeenCalled();
  });

  // Regresión: un 422 de /periods muestra «Petición no válida», no el estado
  // sin motor ni su botón de reintentar, y un cambio manual de granularidad
  // sigue pidiendo la comparación.
  it("muestra Petición no válida sin reintento y sigue comparando al cambiar la granularidad", () => {
    const onCompare = vi.fn();
    const onRetry = vi.fn();
    render(
      <PeriodsSection
        payload={makePayload()}
        comparison={null}
        status="invalid-request"
        initialPeriods={null}
        onCompare={onCompare}
        onRetry={onRetry}
      />
    );

    expect(screen.getByText("Petición no válida")).toBeTruthy();
    expect(screen.queryByText("Motor local no disponible")).toBeNull();
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
    expect(onRetry).not.toHaveBeenCalled();
    // Al montar con «sin periodos» ya pidió la comparación por mes.
    expect(onCompare).toHaveBeenCalledTimes(1);
    expect(onCompare).toHaveBeenCalledWith({ granularity: "month", intervals: null });

    fireEvent.change(screen.getByLabelText("Granularidad"), { target: { value: "year" } });

    expect(onCompare).toHaveBeenCalledTimes(2);
    expect(onCompare).toHaveBeenLastCalledWith({ granularity: "year", intervals: null });
  });

  // Contraste: un motor sin responder mantiene el mensaje y el reintento de
  // siempre.
  it("muestra el mensaje sin motor y reintenta al pulsar el botón", () => {
    const onRetry = vi.fn();
    render(
      <PeriodsSection
        payload={makePayload()}
        comparison={null}
        status="backend-unreachable"
        initialPeriods={null}
        onCompare={vi.fn()}
        onRetry={onRetry}
      />
    );

    expect(screen.getByText("Motor local no disponible")).toBeTruthy();
    expect(screen.queryByText("Petición no válida")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  // Regresión: los intervalos elegidos a mano piden la comparación aunque el
  // análisis siga pendiente de traer periodos.
  it("pide la comparación al confirmar intervalos con el análisis pendiente", () => {
    const onCompare = vi.fn();
    render(
      <PeriodsSection
        payload={makePayload()}
        comparison={null}
        status="idle"
        initialPeriods={undefined}
        onCompare={onCompare}
        onRetry={() => undefined}
      />
    );

    fireEvent.change(screen.getByLabelText("Inicio del intervalo actual"), {
      target: { value: "2026-01-01" },
    });
    fireEvent.change(screen.getByLabelText("Fin del intervalo actual"), {
      target: { value: "2026-03-31" },
    });
    fireEvent.change(screen.getByLabelText("Inicio del intervalo anterior"), {
      target: { value: "2025-10-01" },
    });
    fireEvent.change(screen.getByLabelText("Fin del intervalo anterior"), {
      target: { value: "2025-12-31" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Comparar intervalos" }));

    expect(onCompare).toHaveBeenCalledTimes(1);
    expect(onCompare).toHaveBeenCalledWith({
      granularity: "month",
      intervals: {
        currentStart: "2026-01-01",
        currentEnd: "2026-03-31",
        previousStart: "2025-10-01",
        previousEnd: "2025-12-31",
      },
    });
  });

  // RF-02 / escenario 2: la fila de la comparación de periodos ofrece
  // «Preguntar sobre esto» con la pregunta y la evidencia del último periodo;
  // prellena el chat y no envía nada por sí misma.
  it("ofrece preguntar sobre la comparación con su pregunta y su evidencia", () => {
    const onAskAbout = vi.fn();
    render(
      <PeriodsSection
        payload={makePayload()}
        comparison={initialComparison}
        status="idle"
        initialPeriods={null}
        onCompare={vi.fn()}
        onRetry={() => undefined}
        onAskAbout={onAskAbout}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Preguntar sobre esto" }));

    expect(onAskAbout).toHaveBeenCalledTimes(1);
    expect(onAskAbout).toHaveBeenCalledWith(
      "¿Cuál es la variación porcentual del último periodo?",
      "periods.latest.percentage-change"
    );
  });
});
