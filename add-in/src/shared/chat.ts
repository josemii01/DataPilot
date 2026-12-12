import type { SheetPayload } from "./sheetPayload";
import type { PeriodGranularity, PeriodIntervals } from "./sheetPeriods";
import type { Evidence, InsightSource } from "./sheetInsights";

export type ChatRequest = SheetPayload & {
  question: string;
  granularity?: PeriodGranularity;
  intervals?: PeriodIntervals | null;
};

export type ChatAnswer = {
  question: string;
  answer: string;
  figures: Evidence[];
  source: InsightSource;
};
