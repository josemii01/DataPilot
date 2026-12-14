import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import ChartSection from "../../../src/taskpane/components/ChartSection";
import type { SheetPayload } from "../../../src/shared/sheetPayload";
import type { SheetProfile } from "../../../src/shared/sheetProfile";

const captured = vi.hoisted(() => ({
  barData: [] as Array<{ label: string; value: number }>,
  xLabel: "",
  yLabel: "",
  seriesName: "",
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
    LineChart: Container,
    ScatterChart: Container,
    PieChart: Container,
    CartesianGrid: () => null,
    Tooltip: () => null,
    Legend: () => null,
    Cell: () => null,
    XAxis: ({ label }: { label?: { value?: string } }) => {
      captured.xLabel = label?.value ?? "";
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
    Line: () => null,
    Scatter: () => null,
    Pie: () => null,
  };
});

function makePayload(): SheetPayload {
  const values: SheetPayload["values"] = [
    ["Teclado", 4],
    ["Ratón", 6],
    ["Teclado", 1],
  ];
  return {
    sheetName: "Ventas",
    address: "A1:B3",
    values,
    formulas: values.map((row) => row.map(() => "")),
    text: values.map((row) => row.map((cell) => String(cell))),
    rowCount: values.length,
    columnCount: 2,
  };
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

beforeEach(() => {
  captured.barData = [];
  captured.xLabel = "";
  captured.yLabel = "";
  captured.seriesName = "";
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
});
