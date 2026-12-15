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
  time: number;
};

export type ScatterPoint = {
  x: number;
  y: number;
};

export type PieSlice = {
  category: string;
  value: number;
};

export type HistogramInterval = {
  from: number;
  to: number;
  count: number;
};

export type ChartWindow = {
  from: string;
  to: string;
};

type ChartSeries = {
  seriesName: string;
  shown: number;
  total: number;
  window?: ChartWindow;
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

function headerName(
  payload: SheetPayload,
  column: number,
  profile: SheetProfile | undefined,
  hasHeader: boolean
): string {
  const profileName = profile?.columns[column]?.name;
  if (typeof profileName === "string" && profileName.trim() !== "") {
    return profileName.trim();
  }
  if (hasHeader) {
    const cell = payload.values[0]?.[column];
    const name = typeof cell === "string" ? cell.trim() : "";
    if (name !== "") {
      return name;
    }
  }
  return `Columna ${column + 1}`;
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

const MS_PER_DAY = 86_400_000;
const EXCEL_EPOCH_TIME = Date.UTC(1899, 11, 30);
const FIRST_TEMPORAL_SERIAL = 61;
const SMALL_HISTOGRAM_DISTINCT = 10;
const ISO_DATE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?: (?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d)?$/;
const DAY_FIRST_DATE = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/;

function dataRows(payload: SheetPayload, hasHeader: boolean): number {
  const available = Math.min(payload.rowCount, payload.values.length);
  return Math.max(0, available - (hasHeader ? 1 : 0));
}

// El motor rechaza fechas imposibles; Date.UTC las normaliza, así que se
// compara el resultado con los componentes del texto.
function utcCalendarTime(year: number, month: number, day: number): number | null {
  const time = Date.UTC(year, month - 1, day);
  const date = new Date(time);
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return time;
}

function dateTextTime(text: string): number | null {
  const iso = ISO_DATE.exec(text);
  if (iso !== null) {
    const [, year = "", month = "", day = ""] = iso;
    return utcCalendarTime(Number(year), Number(month), Number(day));
  }
  const dayFirst = DAY_FIRST_DATE.exec(text);
  if (dayFirst !== null) {
    const [, day = "", month = "", year = ""] = dayFirst;
    return utcCalendarTime(Number(year), Number(month), Number(day));
  }
  return null;
}

// Clave temporal de una celda: el serial de Excel o el texto de la fecha, en milisegundos.
function temporalTime(payload: SheetPayload, row: number, column: number): number | null {
  const value = payload.values[row]?.[column];
  if (typeof value === "number" && Number.isFinite(value)) {
    const wholeDays = Math.floor(value);
    if (wholeDays < FIRST_TEMPORAL_SERIAL) {
      return null;
    }
    return EXCEL_EPOCH_TIME + wholeDays * MS_PER_DAY;
  }
  const text = payload.text[row]?.[column];
  return typeof text === "string" ? dateTextTime(text.trim()) : null;
}

// Muestreo uniforme: conserva el primer y el último punto de la serie.
function sampleEvenly<T>(items: T[], limit: number): T[] {
  if (items.length <= limit) {
    return items;
  }
  if (limit <= 1) {
    return items.slice(0, 1);
  }
  const step = (items.length - 1) / (limit - 1);
  const sampled: T[] = [];
  let previous = -1;
  for (let index = 0; index < limit; index += 1) {
    let position = Math.round(index * step);
    if (position <= previous) {
      position = previous + 1;
    }
    if (position >= items.length) {
      position = items.length - 1;
    }
    sampled.push(items[position] as T);
    previous = position;
  }
  return sampled;
}

function buildBarData(
  payload: SheetPayload,
  profile: SheetProfile | undefined,
  hasHeader: boolean,
  categoryColumn: number,
  measureColumn: number
): BarChartData {
  const sums = new Map<string, number>();
  const order: string[] = [];
  const firstRow = hasHeader ? 1 : 0;
  const rowLimit = firstRow + dataRows(payload, hasHeader);

  for (let row = firstRow; row < rowLimit; row += 1) {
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
    xLabel: headerName(payload, categoryColumn, profile, hasHeader),
    yLabel: headerName(payload, measureColumn, profile, hasHeader),
    seriesName: headerName(payload, measureColumn, profile, hasHeader),
    shown: points.length,
    total: ordered.length,
    points,
  };
}

function buildLineData(
  payload: SheetPayload,
  profile: SheetProfile | undefined,
  hasHeader: boolean,
  xColumn: number,
  yColumn: number
): LineChartData {
  const pointsByTime = new Map<number, LinePoint>();
  const firstRow = hasHeader ? 1 : 0;
  const rowLimit = firstRow + dataRows(payload, hasHeader);

  for (let row = firstRow; row < rowLimit; row += 1) {
    const time = temporalTime(payload, row, xColumn);
    if (time === null) {
      continue;
    }
    const y = numericCell(payload.values[row]?.[yColumn]);
    if (y === null) {
      continue;
    }
    const existing = pointsByTime.get(time);
    if (existing === undefined) {
      const x = displayText(payload, row, xColumn);
      if (x === null) {
        continue;
      }
      pointsByTime.set(time, { x, y, time });
    } else {
      existing.y += y;
    }
  }

  const candidates = Array.from(pointsByTime.values()).sort(
    (left, right) => left.time - right.time
  );
  const shown = sampleEvenly(candidates, LINE_MAX_POINTS);
  const window =
    shown.length < candidates.length
      ? { from: shown[0]?.x ?? "", to: shown[shown.length - 1]?.x ?? "" }
      : undefined;

  return {
    type: "line",
    xLabel: headerName(payload, xColumn, profile, hasHeader),
    yLabel: headerName(payload, yColumn, profile, hasHeader),
    seriesName: headerName(payload, yColumn, profile, hasHeader),
    shown: shown.length,
    total: candidates.length,
    points: shown,
    ...(window === undefined ? {} : { window }),
  };
}

function buildPieData(
  payload: SheetPayload,
  profile: SheetProfile | undefined,
  hasHeader: boolean,
  categoryColumn: number,
  measureColumn: number
): PieChartData {
  const sums = new Map<string, number>();
  const order: string[] = [];
  const firstRow = hasHeader ? 1 : 0;
  const rowLimit = firstRow + dataRows(payload, hasHeader);

  if (measureColumn >= 0) {
    for (let row = firstRow; row < rowLimit; row += 1) {
      const category = displayText(payload, row, categoryColumn);
      const measure = numericCell(payload.values[row]?.[measureColumn]);
      if (category === null || measure === null) {
        continue;
      }
      if (!sums.has(category)) {
        order.push(category);
      }
      sums.set(category, (sums.get(category) ?? 0) + measure);
    }
  }

  const slices = order.map((category) => ({
    category,
    value: sums.get(category) ?? 0,
  }));

  return {
    type: "pie",
    seriesName: measureColumn >= 0 ? headerName(payload, measureColumn, profile, hasHeader) : "",
    shown: slices.length,
    total: slices.length,
    slices,
  };
}

function buildHistogramData(
  payload: SheetPayload,
  profile: SheetProfile | undefined,
  hasHeader: boolean,
  valueColumn: number
): HistogramChartData {
  const values: number[] = [];
  const firstRow = hasHeader ? 1 : 0;
  const rowLimit = firstRow + dataRows(payload, hasHeader);

  for (let row = firstRow; row < rowLimit; row += 1) {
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
      const distinctValues = new Set(values).size;
      const intervalCount =
        distinctValues <= SMALL_HISTOGRAM_DISTINCT ? distinctValues : HISTOGRAM_INTERVALS;
      const width = (max - min) / intervalCount;
      const counts: number[] = [];
      for (let index = 0; index < intervalCount; index += 1) {
        counts.push(0);
      }
      for (const value of values) {
        const position = Math.min(intervalCount - 1, Math.floor((value - min) / width));
        counts[position] = (counts[position] ?? 0) + 1;
      }
      for (let index = 0; index < intervalCount; index += 1) {
        intervals.push({
          from: min + width * index,
          to: index === intervalCount - 1 ? max : min + width * (index + 1),
          count: counts[index] ?? 0,
        });
      }
    }
  }

  return {
    type: "histogram",
    xLabel: headerName(payload, valueColumn, profile, hasHeader),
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
  hasHeader: boolean,
  xColumn: number,
  yColumn: number
): ScatterChartData {
  const candidates: Array<ScatterPoint & { row: number }> = [];
  const firstRow = hasHeader ? 1 : 0;
  const rowLimit = firstRow + dataRows(payload, hasHeader);

  for (let row = firstRow; row < rowLimit; row += 1) {
    const values = payload.values[row];
    const x = numericCell(values?.[xColumn]);
    const y = numericCell(values?.[yColumn]);
    if (x === null || y === null) {
      continue;
    }
    candidates.push({ x, y, row });
  }

  const shown = sampleEvenly(candidates, SCATTER_MAX_POINTS);
  const window =
    shown.length < candidates.length
      ? {
          from: String(shown[0]?.row ?? ""),
          to: String(shown[shown.length - 1]?.row ?? ""),
        }
      : undefined;

  return {
    type: "scatter",
    xLabel: headerName(payload, xColumn, profile, hasHeader),
    yLabel: headerName(payload, yColumn, profile, hasHeader),
    seriesName: headerName(payload, yColumn, profile, hasHeader),
    shown: shown.length,
    total: candidates.length,
    points: shown.map((point) => ({ x: point.x, y: point.y })),
    ...(window === undefined ? {} : { window }),
  };
}

export function generateChartData(
  payload: SheetPayload,
  plan: ChartPlan,
  profile?: SheetProfile,
  hasHeader = true
): ChartData {
  if (plan.type === "bar") {
    return buildBarData(payload, profile, hasHeader, plan.categoryColumn, plan.measureColumn);
  }
  if (plan.type === "line") {
    return buildLineData(payload, profile, hasHeader, plan.xColumn, plan.yColumn);
  }
  if (plan.type === "pie") {
    return buildPieData(payload, profile, hasHeader, plan.categoryColumn, plan.measureColumn);
  }
  if (plan.type === "histogram") {
    return buildHistogramData(payload, profile, hasHeader, plan.valueColumn);
  }
  return buildScatterData(payload, profile, hasHeader, plan.xColumn, plan.yColumn);
}
