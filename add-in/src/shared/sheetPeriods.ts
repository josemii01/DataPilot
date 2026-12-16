import type { SheetPayload } from "./sheetPayload";

export type PeriodGranularity = "month" | "quarter" | "year";

// Mismo catálogo y orden que PERIOD_GRANULARITIES en
// backend/src/domain/period_comparison.py, del que deriva el Literal del router
// HTTP. Cambiar los dos sitios a la vez.
export const PERIOD_GRANULARITIES: PeriodGranularity[] = ["month", "quarter", "year"];

export type PeriodComparisonKind = "latest" | "intervals";

// Mismo catálogo y orden que PERIOD_COMPARISON_KINDS en
// backend/src/domain/period_comparison.py, del que deriva el Literal de la
// respuesta HTTP. Cambiar los dos sitios a la vez.
export const PERIOD_COMPARISON_KINDS: PeriodComparisonKind[] = ["latest", "intervals"];

export type PeriodIntervals = {
  currentStart: string;
  currentEnd: string;
  previousStart: string;
  previousEnd: string;
};

export type ComparePeriodsRequest = SheetPayload & {
  hasHeader: boolean;
  granularity: PeriodGranularity;
  intervals: PeriodIntervals | null;
  measureColumnIndex?: number;
};

export type PeriodValue = {
  period: string;
  value: number | null;
  rows: number;
};

export type PeriodComparison = {
  kind: PeriodComparisonKind;
  current: PeriodValue;
  previous: PeriodValue;
  absoluteChange: number | null;
  percentageChange: number | null;
};

export type SheetPeriodComparison = {
  sheetName: string;
  address: string;
  dateColumn: string | null;
  measureColumn: string | null;
  comparisons: PeriodComparison[];
  // Referencia del resumen cacheado para la granularidad e intervalos de la
  // comparación; `/periods` la devuelve siempre y el servicio la valida.
  summaryReference?: string;
};

export type SheetPeriodsResult = SheetPeriodComparison & {
  summaryReference: string;
};
