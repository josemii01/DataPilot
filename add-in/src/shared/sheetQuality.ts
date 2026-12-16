export type QualityIssueType =
  "empty-cell" | "duplicate-row" | "excel-error" | "wrong-type" | "inconsistent-category";

// Mismo catálogo y orden que QUALITY_ISSUE_TYPES en
// backend/src/domain/quality_rules.py, del que deriva el Literal del router
// HTTP. Cambiar los dos sitios a la vez.
export const QUALITY_ISSUE_TYPES: QualityIssueType[] = [
  "empty-cell",
  "duplicate-row",
  "excel-error",
  "wrong-type",
  "inconsistent-category",
];

export type QualityIssue = {
  type: QualityIssueType;
  column: string;
  row: number;
  reason: string;
};

export type QualitySummary = Record<QualityIssueType, number>;

export type SheetQuality = {
  sheetName: string;
  address: string;
  summary: QualitySummary;
  issueCount: number;
  issues: QualityIssue[];
};
