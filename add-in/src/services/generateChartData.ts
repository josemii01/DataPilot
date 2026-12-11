import type { SheetCellValue, SheetPayload } from "../shared/sheetPayload";
import type { SheetProfile } from "../shared/sheetProfile";
import type { ChartPlan } from "./recommendCharts";

export const LINE_MAX_POINTS = 200;
export const SCATTER_MAX_POINTS = 200;
export const BAR_MAX_CATEGORIES = 10;
export const HISTOGRAM_INTERVALS = 20;

export type BarPoint = {
  category: string;
  value: number;
};

export type LinePoint = {
  x: string;
  y: number;
};

export type ScatterPoint = {
  x: number;
  y: number;
};

export type PieSlice = {
  category: string;
  count: number;
};

export type HistogramInterval = {
  from: number;
  to: number;
  count: number;
};

type ChartSeries = {
  seriesName: string;
  shown: number;
  total: number;
};

export type BarChartData = ChartSeries & {
  type: "bar";
  xLabel: string;
  yLabel: string;
  points: BarPoint[];
};

export type LineChartData = ChartSeries & {
  type: "line";
  xLabel: string;
  yLabel: string;
  points: LinePoint[];
};

export type PieChartData = ChartSeries & {
  type: "pie";
  slices: PieSlice[];
};

export type HistogramChartData = ChartSeries & {
  type: "histogram";
  xLabel: string;
  yLabel: string;
  intervals: HistogramInterval[];
};

export type ScatterChartData = ChartSeries & {
  type: "scatter";
  xLabel: string;
  yLabel: string;
  points: ScatterPoint[];
};

export type ChartData =
  BarChartData | LineChartData | PieChartData | HistogramChartData | ScatterChartData;

function headerName(payload: SheetPayload, column: number, profile?: SheetProfile): string {
  const profileName = profile?.columns[column]?.name;
  if (typeof profileName === "string" && profileName.trim() !== "") {
    return profileName.trim();
  }
  const cell = payload.values[0]?.[column];
  const name = typeof cell === "string" ? cell.trim() : "";
  return name === "" ? `Columna ${column + 1}` : name;
}

function numericCell(value: SheetCellValue | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function textCell(value: SheetCellValue | undefined): string | null {
  if (typeof value === "string") {
    const text = value.trim();
    return text === "" ? null : text;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value === "boolean") {
    return value ? "TRUE" : "FALSE";
  }
  return null;
}

function displayText(payload: SheetPayload, row: number, column: number): string | null {
  const text = payload.text[row]?.[column];
  if (typeof text === "string" && text.trim() !== "") {
    return text.trim();
  }
  return textCell(payload.values[row]?.[column]);
}

function dataRows(payload: SheetPayload): number {
  return Math.max(0, Math.min(payload.rowCount, payload.values.length) - 1);
}

function buildBarData(
  payload: SheetPayload,
  profile: SheetProfile | undefined,
  categoryColumn: number,
  measureColumn: number
): BarChartData {
  const sums = new Map<string, number>();
  const order: string[] = [];

  for (let row = 1; row <= dataRows(payload); row += 1) {
    const values = payload.values[row];
    const category = displayText(payload, row, categoryColumn);
    const measure = numericCell(values?.[measureColumn]);
    if (category === null || measure === null) {
      continue;
    }
    if (!sums.has(category)) {
      order.push(category);
    }
    sums.set(category, (sums.get(category) ?? 0) + measure);
  }

  const ordered = order.map((category, index) => ({
    category,
    value: sums.get(category) ?? 0,
    index,
  }));
  ordered.sort((left, right) => right.value - left.value || left.index - right.index);

  const points = ordered
    .slice(0, BAR_MAX_CATEGORIES)
    .map((entry) => ({ category: entry.category, value: entry.value }));

  return {
    type: "bar",
    xLabel: headerName(payload, categoryColumn, profile),
    yLabel: headerName(payload, measureColumn, profile),
    seriesName: headerName(payload, measureColumn, profile),
    shown: points.length,
    total: ordered.length,
    points,
  };
}

function buildLineData(
  payload: SheetPayload,
  profile: SheetProfile | undefined,
  xColumn: number,
  yColumn: number
): LineChartData {
  const points: LinePoint[] = [];

  for (let row = 1; row <= dataRows(payload); row += 1) {
    const values = payload.values[row];
    const x = displayText(payload, row, xColumn);
    const y = numericCell(values?.[yColumn]);
    if (x === null || y === null) {
      continue;
    }
    points.push({ x, y });
  }

  const shown = points.slice(0, LINE_MAX_POINTS);

  return {
    type: "line",
    xLabel: headerName(payload, xColumn, profile),
    yLabel: headerName(payload, yColumn, profile),
    seriesName: headerName(payload, yColumn, profile),
    shown: shown.length,
    total: points.length,
    points: shown,
  };
}

function buildPieData(payload: SheetPayload, categoryColumn: number): PieChartData {
  const counts = new Map<string, number>();
  const order: string[] = [];

  for (let row = 1; row <= dataRows(payload); row += 1) {
    const category = displayText(payload, row, categoryColumn);
    if (category === null) {
      continue;
    }
    if (!counts.has(category)) {
      order.push(category);
    }
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }

  const slices = order.map((category) => ({
    category,
    count: counts.get(category) ?? 0,
  }));

  return {
    type: "pie",
    seriesName: "Filas",
    shown: slices.length,
    total: slices.length,
    slices,
  };
}

function buildHistogramData(
  payload: SheetPayload,
  profile: SheetProfile | undefined,
  valueColumn: number
): HistogramChartData {
  const values: number[] = [];

  for (let row = 1; row <= dataRows(payload); row += 1) {
    const value = numericCell(payload.values[row]?.[valueColumn]);
    if (value !== null) {
      values.push(value);
    }
  }

  const intervals: HistogramInterval[] = [];
  if (values.length > 0) {
    let min = values[0] ?? 0;
    let max = min;
    for (const value of values) {
      if (value < min) {
        min = value;
      }
      if (value > max) {
        max = value;
      }
    }
    if (min === max) {
      intervals.push({ from: min, to: max, count: values.length });
    } else {
      const width = (max - min) / HISTOGRAM_INTERVALS;
      const counts: number[] = [];
      for (let index = 0; index < HISTOGRAM_INTERVALS; index += 1) {
        counts.push(0);
      }
      for (const value of values) {
        const position = Math.min(HISTOGRAM_INTERVALS - 1, Math.floor((value - min) / width));
        counts[position] = (counts[position] ?? 0) + 1;
      }
      for (let index = 0; index < HISTOGRAM_INTERVALS; index += 1) {
        intervals.push({
          from: min + width * index,
          to: index === HISTOGRAM_INTERVALS - 1 ? max : min + width * (index + 1),
          count: counts[index] ?? 0,
        });
      }
    }
  }

  return {
    type: "histogram",
    xLabel: headerName(payload, valueColumn, profile),
    yLabel: "Frecuencia",
    seriesName: "Frecuencia",
    shown: intervals.length,
    total: intervals.length,
    intervals,
  };
}

function buildScatterData(
  payload: SheetPayload,
  profile: SheetProfile | undefined,
  xColumn: number,
  yColumn: number
): ScatterChartData {
  const points: ScatterPoint[] = [];

  for (let row = 1; row <= dataRows(payload); row += 1) {
    const values = payload.values[row];
    const x = numericCell(values?.[xColumn]);
    const y = numericCell(values?.[yColumn]);
    if (x === null || y === null) {
      continue;
    }
    points.push({ x, y });
  }

  const shown = points.slice(0, SCATTER_MAX_POINTS);

  return {
    type: "scatter",
    xLabel: headerName(payload, xColumn, profile),
    yLabel: headerName(payload, yColumn, profile),
    seriesName: headerName(payload, yColumn, profile),
    shown: shown.length,
    total: points.length,
    points: shown,
  };
}

export function generateChartData(
  payload: SheetPayload,
  plan: ChartPlan,
  profile?: SheetProfile
): ChartData {
  if (plan.type === "bar") {
    return buildBarData(payload, profile, plan.categoryColumn, plan.measureColumn);
  }
  if (plan.type === "line") {
    return buildLineData(payload, profile, plan.xColumn, plan.yColumn);
  }
  if (plan.type === "pie") {
    return buildPieData(payload, plan.categoryColumn);
  }
  if (plan.type === "histogram") {
    return buildHistogramData(payload, profile, plan.valueColumn);
  }
  return buildScatterData(payload, profile, plan.xColumn, plan.yColumn);
}
