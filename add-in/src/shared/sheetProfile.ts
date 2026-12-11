export type ColumnType = "numeric" | "categorical" | "temporal";

export type ProfileSampleValue = number | string;

export type NumericStatistics = {
  mean: number;
  median: number;
  min: number;
  max: number;
  std: number | null;
};

export type CategoricalCount = {
  value: string;
  count: number;
};

export type CategoricalStatistics = {
  counts: CategoricalCount[];
};

export type TemporalStatistics = {
  minDate: string | null;
  maxDate: string | null;
};

export type ColumnStatistics = NumericStatistics | CategoricalStatistics | TemporalStatistics;

type ColumnProfileBase = {
  name: string;
  uniqueCount: number;
  uniqueSample: ProfileSampleValue[];
};

export type ColumnProfile =
  | (ColumnProfileBase & { type: "numeric"; statistics: NumericStatistics })
  | (ColumnProfileBase & { type: "categorical"; statistics: CategoricalStatistics })
  | (ColumnProfileBase & { type: "temporal"; statistics: TemporalStatistics });

export type SheetProfile = {
  sheetName: string;
  address: string;
  columns: ColumnProfile[];
};
