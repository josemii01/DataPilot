import type { SheetPayload } from "./sheetPayload";
import type { PeriodGranularity, PeriodIntervals } from "./sheetPeriods";

// Mismo catálogo que EVIDENCE_SOURCES en
// backend/src/domain/insight_summary.py. Cambiar los dos sitios a la vez.
export const EVIDENCE_SOURCES = ["profile", "quality", "periods", "anomalies"] as const;
export type EvidenceSource = (typeof EVIDENCE_SOURCES)[number];

// Mismo catálogo que SOURCE_MODEL, SOURCE_SUMMARY y
// SOURCE_SUMMARY_WITHOUT_FIGURE en backend/src/domain/insight_summary.py.
export const INSIGHT_SOURCES = ["modelo-local", "resumen-calculado", "resumen-sin-cifra"] as const;
export type InsightSource = (typeof INSIGHT_SOURCES)[number];

export type Evidence = {
  id: string;
  source: EvidenceSource;
  label: string;
  value: string;
  number: number | null;
};

export type Insight = {
  text: string;
  evidenceIds: string[];
};

export type InsightsReport = {
  sheetName: string;
  address: string;
  insights: Insight[];
  evidence: Evidence[];
  source: InsightSource;
};

export type ExplainInsightsRequest = SheetPayload & {
  hasHeader: boolean;
  granularity?: PeriodGranularity;
  intervals?: PeriodIntervals | null;
};
