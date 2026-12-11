export type QualityIssueType =
  "empty-cell" | "duplicate-row" | "excel-error" | "wrong-type" | "inconsistent-category";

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
  issues: QualityIssue[];
};
