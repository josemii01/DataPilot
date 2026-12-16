import type { SheetPayload } from "./sheetPayload";

export type AnomalyMethod = "iqr" | "z-score" | "modified-z-score" | "moving-average";

// Mismo catálogo y orden que ANOMALY_METHODS en
// backend/src/domain/anomaly_rules.py, del que deriva el Literal del router
// HTTP. Cambiar los dos sitios a la vez.
export const ANOMALY_METHODS: AnomalyMethod[] = [
  "iqr",
  "z-score",
  "modified-z-score",
  "moving-average",
];

export type AnomalyThresholdOverrides = {
  iqrFactor?: number;
  zScoreThreshold?: number;
  modifiedZScoreThreshold?: number;
  movingAverageWindow?: number;
  movingAverageThreshold?: number;
};

export type DetectAnomaliesRequest = SheetPayload &
  AnomalyThresholdOverrides & {
    hasHeader: boolean;
  };

export type Anomaly = {
  column: string;
  columnIndex: number;
  row: number;
  value: number;
  method: AnomalyMethod;
  deviation: number;
  reason: string;
};

export type SheetAnomalies = {
  sheetName: string;
  address: string;
  anomalyCount: number;
  anomalies: Anomaly[];
};
