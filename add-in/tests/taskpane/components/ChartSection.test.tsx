import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import ChartSection from "../../../src/taskpane/components/ChartSection";
import type { SheetPayload } from "../../../src/shared/sheetPayload";
import type { SheetProfile } from "../../../src/shared/sheetProfile";

type CapturedLinePoint = { x: string; y: number; time: number };
type CapturedPieSlice = { category: string; value: number };

const captured = vi.hoisted(() => ({
  barData: [] as Array<{ label: string; value: number }>,
  lineData: [] as CapturedLinePoint[],
  pieData: [] as CapturedPieSlice[],
  xLabel: "",
  yLabel: "",
  seriesName: "",
  xAxis: {
    type: undefined as string | undefined,
    dataKey: undefined as string | undefined,
    scale: undefined as string | undefined,
    domain: undefined as unknown,
    tickFormatter: undefined as ((value: number) => string) | undefined,
  },
  line: {
    type: undefined as string | undefined,
    dataKey: undefined as string | undefined,
    name: undefined as string | undefined,
  },
  pie: {
    dataKey: undefined as string | undefined,
    nameKey: undefined as string | undefined,
  },
}));

vi.mock("recharts", async () => {
  const ReactModule = await import("react");
  const Container = ({ children }: { children?: React.ReactNode }) =>
    ReactModule.createElement("div", null, children);
  return {
    ResponsiveContainer: Container,
    BarChart: ({
      data,
      children,
    }: {
      data?: Array<{ label: string; value: number }>;
      children?: React.ReactNode;
    }) => {
      captured.barData = data ?? [];
      return ReactModule.createElement("div", null, children);
    },
    LineChart: ({ data, children }: { data?: CapturedLinePoint[]; children?: React.ReactNode }) => {
      captured.lineData = data ?? [];
      return ReactModule.createElement("div", null, children);
    },
    ScatterChart: Container,
    PieChart: Container,
    CartesianGrid: () => null,
    Tooltip: () => null,
    Legend: () => null,
    Cell: () => null,
    XAxis: ({
      type,
      dataKey,
      scale,
      domain,
      tickFormatter,
      label,
    }: {
      type?: string;
      dataKey?: string;
      scale?: string;
      domain?: unknown;
      tickFormatter?: (value: number) => string;
      label?: { value?: string };
    }) => {
      captured.xLabel = label?.value ?? "";
      captured.xAxis = { type, dataKey, scale, domain, tickFormatter };
      return null;
    },
    YAxis: ({ label }: { label?: { value?: string } }) => {
      captured.yLabel = label?.value ?? "";
      return null;
    },
    Bar: ({ name }: { name?: string }) => {
      captured.seriesName = name ?? "";
      return null;
    },
    Line: ({ type, dataKey, name }: { type?: string; dataKey?: string; name?: string }) => {
      captured.line = { type, dataKey, name };
      return null;
    },
    Scatter: () => null,
    Pie: ({
      data,
      dataKey,
      nameKey,
    }: {
      data?: CapturedPieSlice[];
      dataKey?: string;
      nameKey?: string;
    }) => {
      captured.pieData = data ?? [];
      captured.pie = { dataKey, nameKey };
      return null;
    },
  };
});

function makePayloadFrom(values: SheetPayload["values"]): SheetPayload {
  return {
    sheetName: "Ventas",
    address: "'Ventas'!A1",
    values,
    formulas: values.map((row) => row.map(() => "")),
    text: values.map((row) => row.map((cell) => String(cell))),
    rowCount: values.length,
    columnCount: values[0]?.length ?? 0,
  };
}

function makePayload(): SheetPayload {
  return makePayloadFrom([
    ["Teclado", 4],
    ["Ratón", 6],
    ["Teclado", 1],
  ]);
}

const profile: SheetProfile = {
  sheetName: "Ventas",
  address: "A1:B3",
  columns: [
    {
      name: "Columna 1",
      type: "categorical",
      uniqueCount: 2,
      uniqueSample: ["Teclado", "Ratón"],
      statistics: {
        counts: [
          { value: "Teclado", count: 2 },
          { value: "Ratón", count: 1 },
        ],
      },
    },
    {
      name: "Columna 2",
      type: "numeric",
      uniqueCount: 3,
      uniqueSample: [4, 6, 1],
      statistics: { mean: 11 / 3, median: 4, min: 1, max: 6, std: null },
    },
  ],
};

const lineProfile: SheetProfile = {
  sheetName: "Ventas",
  address: "A1:B3",
  columns: [
    {
      name: "Fecha",
      type: "temporal",
      uniqueCount: 2,
      uniqueSample: ["3/1/2026", "5/1/2026"],
      statistics: { minDate: "2026-01-03", maxDate: "2026-01-05" },
    },
    {
      name: "Unidades",
      type: "numeric",
      uniqueCount: 2,
      uniqueSample: [8, 2],
      statistics: { mean: 5, median: 5, min: 2, max: 8, std: null },
    },
  ],
};

const pieProfile: SheetProfile = {
  sheetName: "Ventas",
  address: "A1:B2",
  columns: [
    {
      name: "Categoría",
      type: "categorical",
      uniqueCount: 2,
      uniqueSample: ["A", "B"],
      statistics: {
        counts: [
          { value: "A", count: 1 },
          { value: "B", count: 1 },
        ],
      },
    },
    {
      name: "Medida",
      type: "numeric",
      uniqueCount: 2,
      uniqueSample: [10, 20],
      statistics: { mean: 15, median: 15, min: 10, max: 20, std: null },
    },
  ],
};

beforeEach(() => {
  captured.barData = [];
  captured.lineData = [];
  captured.pieData = [];
  captured.xLabel = "";
  captured.yLabel = "";
  captured.seriesName = "";
  captured.xAxis = {
    type: undefined,
    dataKey: undefined,
    scale: undefined,
    domain: undefined,
    tickFormatter: undefined,
  };
  captured.line = { type: undefined, dataKey: undefined, name: undefined };
  captured.pie = { dataKey: undefined, nameKey: undefined };
});

afterEach(cleanup);

describe("ChartSection", () => {
  it("incluye la primera fila como dato cuando hasHeader es false", () => {
    render(<ChartSection payload={makePayload()} profile={profile} hasHeader={false} />);

    expect(captured.xLabel).toBe("Columna 1");
    expect(captured.yLabel).toBe("Columna 2");
    expect(captured.seriesName).toBe("Columna 2");
    expect(captured.barData).toEqual([
      { label: "Ratón", value: 6 },
      { label: "Teclado", value: 5 },
    ]);
  });

  it("excluye la primera fila de los datos cuando hasHeader es true", () => {
    render(<ChartSection payload={makePayload()} profile={profile} hasHeader={true} />);

    expect(captured.barData).toEqual([
      { label: "Ratón", value: 6 },
      { label: "Teclado", value: 1 },
    ]);
  });

  it("dibuja la línea con eje temporal proporcional y un punto por día sumado", () => {
    const payload = makePayloadFrom([
      ["3/1/2026", 3],
      ["3/1/2026", 5],
      ["5/1/2026", 2],
    ]);

    render(<ChartSection payload={payload} profile={lineProfile} hasHeader={false} />);

    expect(captured.lineData).toEqual([
      { x: "3/1/2026", y: 8, time: Date.UTC(2026, 0, 3) },
      { x: "5/1/2026", y: 2, time: Date.UTC(2026, 0, 5) },
    ]);
    expect(captured.xAxis.type).toBe("number");
    expect(captured.xAxis.dataKey).toBe("time");
    expect(captured.xAxis.scale).toBe("time");
    expect(captured.xAxis.domain).toEqual(["dataMin", "dataMax"]);
    expect(captured.xAxis.tickFormatter?.(Date.UTC(2026, 0, 3))).toBe("03/01/2026");
    expect(captured.line).toEqual({ type: "linear", dataKey: "y", name: "Unidades" });
  });

  it("dibuja el circular con dataKey value y las sumas de la medida", () => {
    const payload = makePayloadFrom([
      ["A", 10],
      ["B", 20],
    ]);

    render(<ChartSection payload={payload} profile={pieProfile} hasHeader={false} />);
    fireEvent.change(screen.getByLabelText("Tipo de gráfico"), { target: { value: "pie" } });

    expect(captured.pie).toEqual({ dataKey: "value", nameKey: "category" });
    expect(captured.pieData).toEqual([
      { category: "A", value: 10 },
      { category: "B", value: 20 },
    ]);
  });
});

const multiBarProfile: SheetProfile = {
  sheetName: "Ventas",
  address: "A1:D3",
  columns: [
    {
      name: "Tienda",
      type: "categorical",
      uniqueCount: 3,
      uniqueSample: ["Norte", "Sur", "Este"],
      statistics: { counts: [] },
    },
    {
      name: "Unidades",
      type: "numeric",
      uniqueCount: 3,
      uniqueSample: [10, 20, 30],
      statistics: { mean: 20, median: 20, min: 10, max: 30, std: null },
    },
    {
      name: "Ciudad",
      type: "categorical",
      uniqueCount: 2,
      uniqueSample: ["A", "B"],
      statistics: { counts: [] },
    },
    {
      name: "Precio",
      type: "numeric",
      uniqueCount: 3,
      uniqueSample: [5, 7, 2],
      statistics: { mean: 14 / 3, median: 5, min: 2, max: 7, std: null },
    },
  ],
};

const multiBarPayload = makePayloadFrom([
  ["Norte", 10, "A", 5],
  ["Sur", 20, "B", 7],
  ["Norte", 30, "A", 2],
]);

describe("ChartSection: tipo recomendado, avisos y estados", () => {
  it("marca y selecciona el tipo recomendado inicial", () => {
    // Sin columna temporal, el primer gráfico aplicable por prioridad es el de barras.
    render(<ChartSection payload={makePayload()} profile={profile} hasHeader={false} />);

    const typeSelect = screen.getByLabelText("Tipo de gráfico");
    expect(typeSelect).toHaveValue("bar");
    const options = within(typeSelect).getAllByRole("option");
    const recommended = options.find((option) => option.textContent?.includes("(recomendado)"));
    expect(recommended?.textContent).toBe("Barras (recomendado)");
  });

  it("avisa del recorte cuando la categoría supera el máximo de categorías", () => {
    const wideProfile: SheetProfile = {
      sheetName: "Ventas",
      address: "A1:B12",
      columns: [
        {
          name: "Producto",
          type: "categorical",
          uniqueCount: 12,
          uniqueSample: [],
          statistics: { counts: [] },
        },
        {
          name: "Unidades",
          type: "numeric",
          uniqueCount: 3,
          uniqueSample: [1, 2, 3],
          statistics: { mean: 6.5, median: 6.5, min: 1, max: 12, std: null },
        },
      ],
    };
    const values = Array.from({ length: 12 }, (_, index) => [
      `Producto ${index + 1}`,
      index + 1,
    ]);
    render(<ChartSection payload={makePayloadFrom(values)} profile={wideProfile} hasHeader={false} />);

    expect(screen.getByText("Recorte aplicado: se muestran 10 de 12 categorías.")).toBeTruthy();
    expect(captured.barData).toHaveLength(10);
  });

  it("muestra el estado vacío cuando la medida no deja datos dibujables", () => {
    const values = [
      ["Teclado", "n/a"],
      ["Ratón", "n/a"],
    ];
    render(<ChartSection payload={makePayloadFrom(values)} profile={profile} hasHeader={false} />);

    expect(
      screen.getByText("La hoja no tiene datos dibujables para este gráfico.")
    ).toBeTruthy();
    expect(captured.barData).toEqual([]);
  });

  it("muestra el estado vacío sin selectores cuando la hoja no permite gráficos", () => {
    // Solo una columna temporal: ningún gráfico tiene las columnas que necesita.
    const temporalOnly: SheetProfile = {
      sheetName: "Ventas",
      address: "A1:A3",
      columns: [
        {
          name: "Fecha",
          type: "temporal",
          uniqueCount: 3,
          uniqueSample: ["1/1/2026", "2/1/2026", "3/1/2026"],
          statistics: { minDate: "2026-01-01", maxDate: "2026-01-03" },
        },
      ],
    };
    render(
      <ChartSection payload={makePayload()} profile={temporalOnly} hasHeader={false} />
    );

    expect(
      screen.getByText(
        "La hoja no permite gráficos: faltan columnas con los tipos que cada gráfico necesita."
      )
    ).toBeTruthy();
    expect(screen.queryByLabelText("Tipo de gráfico")).toBeNull();
  });

  it("actualiza el gráfico al cambiar categoría y medida sin perder el tipo recomendado", () => {
    render(
      <ChartSection payload={multiBarPayload} profile={multiBarProfile} hasHeader={false} />
    );

    // Plan inicial: categoría «Ciudad» (menos valores únicos), medida «Unidades».
    expect(captured.barData).toEqual([
      { label: "A", value: 40 },
      { label: "B", value: 20 },
    ]);

    fireEvent.change(screen.getByLabelText("Categoría"), { target: { value: "0" } });
    expect(captured.barData).toEqual([
      { label: "Norte", value: 40 },
      { label: "Sur", value: 20 },
    ]);

    fireEvent.change(screen.getByLabelText("Medida"), { target: { value: "3" } });
    expect(captured.barData).toEqual([
      { label: "Norte", value: 7 },
      { label: "Sur", value: 7 },
    ]);

    const typeSelect = screen.getByLabelText("Tipo de gráfico");
    expect(typeSelect).toHaveValue("bar");
    const options = within(typeSelect).getAllByRole("option");
    expect(
      options.some((option) => option.textContent === "Barras (recomendado)")
    ).toBe(true);
  });
});
