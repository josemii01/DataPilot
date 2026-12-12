import type { SheetPayload } from "./sheetPayload";
import type { Evidence, InsightSource } from "./sheetInsights";

export type ChatRequest = SheetPayload & {
  question: string;
};

export type ChatAnswer = {
  question: string;
  answer: string;
  figures: Evidence[];
  source: InsightSource;
};
