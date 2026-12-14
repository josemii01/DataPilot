import type { ColumnProfile, ColumnType, SheetProfile } from "../shared/sheetProfile";

export type ChartType = "bar" | "line" | "pie" | "histogram" | "scatter";

export const CHART_PRIORITY: ChartType[] = ["line", "bar", "pie", "histogram", "scatter"];

export const PIE_MAX_CATEGORIES = 6;

export const BAR_MODERATE_MIN = 2;
export const BAR_MODERATE_MAX = 50;

export type ChartPlan =
  | { type: "line"; xColumn: number; yColumn: number }
  | { type: "bar"; categoryColumn: number; measureColumn: number }
  | { type: "pie"; categoryColumn: number; measureColumn: number }
  | { type: "histogram"; valueColumn: number }
  | { type: "scatter"; xColumn: number; yColumn: number };

export type ChartRecommendation = {
  applicable: ChartPlan[];
  recommended: ChartPlan | null;
};

function findColumnOfType(columns: ColumnProfile[], type: ColumnType, from = 0): number {
  for (let index = from; index < columns.length; index += 1) {
    if (columns[index]?.type === type) {
      return index;
    }
  }
  return -1;
}

function findCategoryWithAtMost(columns: ColumnProfile[], maxUnique: number): number {
  for (let index = 0; index < columns.length; index += 1) {
    const column = columns[index];
    if (column !== undefined && column.type === "categorical" && column.uniqueCount <= maxUnique) {
      return index;
    }
  }
  return -1;
}

// Barras: entre las categóricas de cardinalidad moderada, la de menos valores
// únicos. Una columna de identificadores tiene tantos valores como filas y no
// compara categorías.
function findModerateCategory(columns: ColumnProfile[]): number {
  let chosen = -1;
  let chosenUnique = Number.POSITIVE_INFINITY;
  for (let index = 0; index < columns.length; index += 1) {
    const column = columns[index];
    if (column === undefined || column.type !== "categorical") {
      continue;
    }
    const unique = column.uniqueCount;
    if (unique < BAR_MODERATE_MIN || unique > BAR_MODERATE_MAX) {
      continue;
    }
    if (unique < chosenUnique) {
      chosen = index;
      chosenUnique = unique;
    }
  }
  return chosen;
}

// Medida: entre las numéricas de cardinalidad moderada, la de menos valores
// únicos. Una columna de identificadores tiene casi tantos valores como filas
// y no es una magnitud que sumar.
function findMeasureColumn(columns: ColumnProfile[], exclude = -1): number {
  let chosen = -1;
  let chosenUnique = Number.POSITIVE_INFINITY;
  for (let index = 0; index < columns.length; index += 1) {
    if (index === exclude) {
      continue;
    }
    const column = columns[index];
    if (column === undefined || column.type !== "numeric") {
      continue;
    }
    const unique = column.uniqueCount;
    if (unique < BAR_MODERATE_MIN || unique > BAR_MODERATE_MAX) {
      continue;
    }
    if (unique < chosenUnique) {
      chosen = index;
      chosenUnique = unique;
    }
  }
  if (chosen !== -1) {
    return chosen;
  }
  for (let index = 0; index < columns.length; index += 1) {
    if (index === exclude) {
      continue;
    }
    if (columns[index]?.type === "numeric") {
      return index;
    }
  }
  return -1;
}

function firstOtherNumeric(columns: ColumnProfile[], exclude: number): number {
  for (let index = 0; index < columns.length; index += 1) {
    if (index !== exclude && columns[index]?.type === "numeric") {
      return index;
    }
  }
  return -1;
}

function planFor(type: ChartType, columns: ColumnProfile[]): ChartPlan | null {
  if (type === "line") {
    const xColumn = findColumnOfType(columns, "temporal");
    const yColumn = findMeasureColumn(columns);
    return xColumn === -1 || yColumn === -1 ? null : { type: "line", xColumn, yColumn };
  }

  if (type === "bar") {
    const moderate = findModerateCategory(columns);
    const categoryColumn = moderate === -1 ? findColumnOfType(columns, "categorical") : moderate;
    const measureColumn = findColumnOfType(columns, "numeric");
    return categoryColumn === -1 || measureColumn === -1
      ? null
      : { type: "bar", categoryColumn, measureColumn };
  }

  if (type === "pie") {
    const categoryColumn = findCategoryWithAtMost(columns, PIE_MAX_CATEGORIES);
    const measureColumn = findMeasureColumn(columns);
    return categoryColumn === -1 ? null : { type: "pie", categoryColumn, measureColumn };
  }

  if (type === "histogram") {
    const valueColumn = findMeasureColumn(columns);
    return valueColumn === -1 ? null : { type: "histogram", valueColumn };
  }

  const xColumn = findColumnOfType(columns, "numeric");
  const yColumn = firstOtherNumeric(columns, xColumn);
  return xColumn === -1 || yColumn === -1
    ? null
    : { type: "scatter", xColumn, yColumn: findMeasureColumn(columns, xColumn) };
}

export function recommendCharts(profile: SheetProfile): ChartRecommendation {
  const applicable: ChartPlan[] = [];
  for (const type of CHART_PRIORITY) {
    const plan = planFor(type, profile.columns);
    if (plan !== null) {
      applicable.push(plan);
    }
  }

  return {
    applicable,
    recommended: applicable.length === 0 ? null : applicable[0],
  };
}
