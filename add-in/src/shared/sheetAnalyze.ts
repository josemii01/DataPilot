import type { SheetAnomalies } from "./sheetAnomalies";
import type { SheetPayload } from "./sheetPayload";
import type { SheetPeriodComparison } from "./sheetPeriods";
import type { SheetProfile } from "./sheetProfile";
import type { SheetQuality } from "./sheetQuality";

export type AnalyzeRequest = SheetPayload & {
  hasHeader: boolean;
};

export type AnalyzeResponse = {
  profile: SheetProfile;
  quality: SheetQuality;
  anomalies: SheetAnomalies;
  periods: SheetPeriodComparison;
  summaryReference: string;
};
