import type { SheetPayload } from "./sheetPayload";
import type { PeriodGranularity } from "./sheetPeriods";
import type { Evidence, InsightSource } from "./sheetInsights";

export type ChatRequest = SheetPayload & {
  question: string;
  granularity?: PeriodGranularity;
};

export type ChatAnswer = {
  question: string;
  answer: string;
  figures: Evidence[];
  source: InsightSource;
};
