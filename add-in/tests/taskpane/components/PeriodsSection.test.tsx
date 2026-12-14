import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import PeriodsSection from "../../../src/taskpane/components/PeriodsSection";
import type { ComparePeriodsOptions } from "../../../src/services/comparePeriods";
import type { SheetPayload } from "../../../src/shared/sheetPayload";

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
});
