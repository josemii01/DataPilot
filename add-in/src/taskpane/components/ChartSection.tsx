import * as React from "react";
import { Label, makeStyles, Select, Text, tokens } from "@fluentui/react-components";
import { layoutSpacing } from "./layoutSpacing";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  BAR_MODERATE_MAX,
  BAR_MODERATE_MIN,
  PIE_MAX_CATEGORIES,
  recommendCharts,
} from "../../services/recommendCharts";
import type { ChartPlan, ChartType } from "../../services/recommendCharts";
import { generateChartData } from "../../services/generateChartData";
import type { ChartData, HistogramInterval } from "../../services/generateChartData";
import type { SheetPayload } from "../../shared/sheetPayload";
import type { ColumnProfile, ColumnType, SheetProfile } from "../../shared/sheetProfile";
import { formatNumber } from "./formatNumber";

interface ChartSectionProps {
  payload: SheetPayload;
  profile: SheetProfile;
  hasHeader: boolean;
}

type ColumnOption = {
  index: number;
  label: string;
};

type ColumnRole = "x" | "y" | "category" | "measure" | "value";

type ChartColumnOptions = {
  x?: ColumnOption[];
  y?: ColumnOption[];
  category?: ColumnOption[];
  measure?: ColumnOption[];
  value?: ColumnOption[];
};

const CHART_TYPE_LABELS: Record<ChartType, string> = {
  bar: "Barras",
  line: "Líneas",
  pie: "Circular",
  histogram: "Histograma",
  scatter: "Dispersión",
};

const SERIES_COLOR = "#0f6cbd";

const PIE_COLORS = ["#0f6cbd", "#986f0b", "#3a96dd", "#c50f1e", "#616161", "#8764b8"];

const useStyles = makeStyles({
  root: {
    display: "flex",
    flexDirection: "column",
    gap: layoutSpacing.sectionGap,
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    boxSizing: "border-box",
  },
  selectors: {
    display: "flex",
    flexDirection: "column",
    gap: layoutSpacing.stackLoose,
    width: "100%",
    minWidth: 0,
  },
  selector: {
    display: "flex",
    flexDirection: "column",
    gap: layoutSpacing.stackTight,
    width: "100%",
    maxWidth: "240px",
    minWidth: 0,
    "@media (max-width: 350px)": {
      maxWidth: "100%",
    },
  },
  chart: {
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    marginTop: layoutSpacing.stackTight,
    height: "40vh",
    minHeight: "180px",
    maxHeight: "360px",
    "@media (max-width: 350px)": {
      height: "45vh",
      minHeight: "160px",
    },
  },
  note: {
    color: tokens.colorNeutralForeground3,
    overflowWrap: "anywhere",
    wordBreak: "break-word",
  },
});

function formatInterval(interval: HistogramInterval): string {
  return `${formatNumber(interval.from)} – ${formatNumber(interval.to)}`;
}

function formatDateTick(time: number): string {
  const date = new Date(time);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const day = String(date.getUTCDate()).padStart(2, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${day}/${month}/${date.getUTCFullYear()}`;
}

function isEmpty(data: ChartData): boolean {
  if (data.type === "pie") {
    return data.slices.length === 0;
  }
  if (data.type === "histogram") {
    return data.intervals.length === 0;
  }
  return data.points.length === 0;
}

function trimmingNotice(data: ChartData): string | null {
  if (data.shown >= data.total) {
    return null;
  }
  const unit = data.type === "bar" ? "categorías" : "puntos";
  const base = `Recorte aplicado: se muestran ${data.shown} de ${data.total} ${unit}`;
  if (data.type === "line" && data.window !== undefined) {
    return `${base}, del ${data.window.from} al ${data.window.to}.`;
  }
  if (data.type === "scatter" && data.window !== undefined) {
    return `${base}, de la fila ${data.window.from} a la fila ${data.window.to} de datos.`;
  }
  return `${base}.`;
}

function categoryNotice(plan: ChartPlan, profile: SheetProfile): string | null {
  if (plan.type !== "bar") {
    return null;
  }
  const column = profile.columns[plan.categoryColumn];
  if (column === undefined) {
    return null;
  }
  if (column.uniqueCount >= BAR_MODERATE_MIN && column.uniqueCount <= BAR_MODERATE_MAX) {
    return null;
  }
  return `La columna «${column.name}» tiene ${column.uniqueCount} valores únicos; el gráfico de barras solo muestra las categorías mayores.`;
}

function columnLabel(column: ColumnProfile, index: number): string {
  const name = column.name.trim();
  return name === "" ? `Columna ${index + 1}` : name;
}

function columnOptions(
  profile: SheetProfile,
  type: ColumnType,
  maxUnique?: number
): ColumnOption[] {
  const options: ColumnOption[] = [];
  profile.columns.forEach((column, index) => {
    if (column.type !== type) {
      return;
    }
    if (maxUnique !== undefined && column.uniqueCount > maxUnique) {
      return;
    }
    options.push({ index, label: columnLabel(column, index) });
  });
  return options;
}

function renderBarChart(
  data: Extract<ChartData, { type: "bar" | "histogram" }>
): React.ReactElement {
  const rows =
    data.type === "bar"
      ? data.points.map((point) => ({ label: point.category, value: point.value }))
      : data.intervals.map((interval) => ({
          label: formatInterval(interval),
          value: interval.count,
        }));

  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows} margin={{ top: 8, right: 56, bottom: 52, left: 64 }}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis
          dataKey="label"
          minTickGap={16}
          label={{ value: data.xLabel, position: "bottom", offset: 4 }}
        />
        <YAxis
          label={{ value: data.yLabel, position: "left", angle: -90, textAnchor: "middle" }}
        />
        <Tooltip />
        <Bar dataKey="value" name={data.seriesName} fill={SERIES_COLOR} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function renderLineChart(data: Extract<ChartData, { type: "line" }>): React.ReactElement {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data.points} margin={{ top: 8, right: 56, bottom: 52, left: 64 }}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis
          type="number"
          dataKey="time"
          scale="time"
          domain={["dataMin", "dataMax"]}
          tickFormatter={formatDateTick}
          minTickGap={24}
          label={{ value: data.xLabel, position: "bottom", offset: 4 }}
        />
        <YAxis
          label={{ value: data.yLabel, position: "left", angle: -90, textAnchor: "middle" }}
        />
        <Tooltip labelFormatter={(value) => formatDateTick(Number(value))} />
        <Line type="linear" dataKey="y" name={data.seriesName} stroke={SERIES_COLOR} dot={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

function renderScatterChart(data: Extract<ChartData, { type: "scatter" }>): React.ReactElement {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ScatterChart margin={{ top: 8, right: 56, bottom: 52, left: 64 }}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis
          type="number"
          dataKey="x"
          name={data.xLabel}
          label={{ value: data.xLabel, position: "bottom", offset: 4 }}
        />
        <YAxis
          type="number"
          dataKey="y"
          name={data.yLabel}
          label={{ value: data.yLabel, position: "left", angle: -90, textAnchor: "middle" }}
        />
        <Tooltip />
        <Scatter data={data.points} name={data.seriesName} fill={SERIES_COLOR} />
      </ScatterChart>
    </ResponsiveContainer>
  );
}

function renderPieChart(data: Extract<ChartData, { type: "pie" }>): React.ReactElement {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Tooltip />
        <Legend />
        <Pie data={data.slices} dataKey="value" nameKey="category" outerRadius="80%">
          {data.slices.map((slice, index) => (
            <Cell key={slice.category} fill={PIE_COLORS[index % PIE_COLORS.length]} />
          ))}
        </Pie>
      </PieChart>
    </ResponsiveContainer>
  );
}

function renderChart(data: ChartData): React.ReactElement {
  if (data.type === "bar" || data.type === "histogram") {
    return renderBarChart(data);
  }
  if (data.type === "line") {
    return renderLineChart(data);
  }
  if (data.type === "scatter") {
    return renderScatterChart(data);
  }
  return renderPieChart(data);
}

const ChartSection: React.FC<ChartSectionProps> = (props: ChartSectionProps) => {
  const styles = useStyles();
  const { payload, profile, hasHeader } = props;
  const recommendation = React.useMemo(() => recommendCharts(profile), [profile]);
  const recommendedType = recommendation.recommended?.type ?? null;
  const [selectedType, setSelectedType] = React.useState<ChartType | null>(recommendedType);
  const [selectedPlan, setSelectedPlan] = React.useState<ChartPlan | null>(null);

  React.useEffect(() => {
    setSelectedType(recommendedType);
    setSelectedPlan(null);
  }, [recommendation, recommendedType]);

  const typePlan: ChartPlan | null =
    recommendation.applicable.find((candidate) => candidate.type === selectedType) ??
    recommendation.recommended;

  const plan: ChartPlan | null =
    selectedPlan !== null && typePlan !== null && selectedPlan.type === typePlan.type
      ? selectedPlan
      : typePlan;

  const data = React.useMemo(
    () => (plan === null ? null : generateChartData(payload, plan, profile, hasHeader)),
    [payload, plan, profile, hasHeader]
  );
  const notice = data === null || isEmpty(data) ? null : trimmingNotice(data);
  const categoryWarning = React.useMemo(
    () => (plan === null ? null : categoryNotice(plan, profile)),
    [plan, profile]
  );

  const options = React.useMemo<ChartColumnOptions | null>(() => {
    if (plan === null) {
      return null;
    }
    if (plan.type === "line") {
      return {
        x: columnOptions(profile, "temporal"),
        y: columnOptions(profile, "numeric"),
      };
    }
    if (plan.type === "bar") {
      return {
        category: columnOptions(profile, "categorical"),
        measure: columnOptions(profile, "numeric"),
      };
    }
    if (plan.type === "pie") {
      return {
        category: columnOptions(profile, "categorical", PIE_MAX_CATEGORIES),
        measure: columnOptions(profile, "numeric"),
      };
    }
    if (plan.type === "histogram") {
      return { value: columnOptions(profile, "numeric") };
    }
    return {
      x: columnOptions(profile, "numeric"),
      y: columnOptions(profile, "numeric"),
    };
  }, [plan, profile]);

  const xOptions = options?.x ?? [];
  const yOptions = options?.y ?? [];
  const categoryOptions = options?.category ?? [];
  const measureOptions = options?.measure ?? [];
  const valueOptions = options?.value ?? [];

  const selectColumn = (role: ColumnRole, column: number) => {
    if (plan === null) {
      return;
    }
    if (role === "x" && plan.type === "line") {
      setSelectedPlan({ ...plan, xColumn: column });
    } else if (role === "x" && plan.type === "scatter") {
      setSelectedPlan({ ...plan, xColumn: column });
    } else if (role === "y" && plan.type === "line") {
      setSelectedPlan({ ...plan, yColumn: column });
    } else if (role === "y" && plan.type === "scatter") {
      setSelectedPlan({ ...plan, yColumn: column });
    } else if (role === "category" && plan.type === "bar") {
      setSelectedPlan({ ...plan, categoryColumn: column });
    } else if (role === "category" && plan.type === "pie") {
      setSelectedPlan({ ...plan, categoryColumn: column });
    } else if (role === "measure" && plan.type === "bar") {
      setSelectedPlan({ ...plan, measureColumn: column });
    } else if (role === "measure" && plan.type === "pie") {
      setSelectedPlan({ ...plan, measureColumn: column });
    } else if (role === "value" && plan.type === "histogram") {
      setSelectedPlan({ ...plan, valueColumn: column });
    }
  };

  const changeType = (nextType: ChartType) => {
    setSelectedPlan(null);
    setSelectedType(nextType);
  };

  return (
    <section className={styles.root} aria-label="Gráficos de la hoja activa">
      <Text weight="semibold">Gráficos</Text>

      {plan === null || data === null ? (
        <Text className={styles.note}>
          La hoja no permite gráficos: faltan columnas con los tipos que cada gráfico necesita.
        </Text>
      ) : (
        <>
          <div className={styles.selectors}>
            <div className={styles.selector}>
              <Label htmlFor="chart-type">Tipo de gráfico</Label>
              <Select
                id="chart-type"
                value={plan.type}
                onChange={(_, event) => changeType(event.value as ChartType)}
              >
                {recommendation.applicable.map((candidate) => (
                  <option key={candidate.type} value={candidate.type}>
                    {CHART_TYPE_LABELS[candidate.type]}
                    {recommendedType === candidate.type ? " (recomendado)" : ""}
                  </option>
                ))}
              </Select>
            </div>

            {(plan.type === "line" || plan.type === "scatter") && options !== null ? (
              <>
                {xOptions.length > 0 ? (
                  <div className={styles.selector}>
                    <Label htmlFor="chart-x">Columna X</Label>
                    <Select
                      id="chart-x"
                      value={String(plan.xColumn)}
                      onChange={(_, event) => selectColumn("x", Number(event.value))}
                    >
                      {xOptions.map((option) => (
                        <option key={option.index} value={String(option.index)}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                ) : null}
                {yOptions.length > 0 ? (
                  <div className={styles.selector}>
                    <Label htmlFor="chart-y">Columna Y</Label>
                    <Select
                      id="chart-y"
                      value={String(plan.yColumn)}
                      onChange={(_, event) => selectColumn("y", Number(event.value))}
                    >
                      {yOptions.map((option) => (
                        <option key={option.index} value={String(option.index)}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                ) : null}
              </>
            ) : null}

            {(plan.type === "bar" || plan.type === "pie") && options !== null ? (
              <>
                {categoryOptions.length > 0 ? (
                  <div className={styles.selector}>
                    <Label htmlFor="chart-category">Categoría</Label>
                    <Select
                      id="chart-category"
                      value={String(plan.categoryColumn)}
                      onChange={(_, event) => selectColumn("category", Number(event.value))}
                    >
                      {categoryOptions.map((option) => (
                        <option key={option.index} value={String(option.index)}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                ) : null}
                {measureOptions.length > 0 ? (
                  <div className={styles.selector}>
                    <Label htmlFor="chart-measure">Medida</Label>
                    <Select
                      id="chart-measure"
                      value={String(plan.measureColumn)}
                      onChange={(_, event) => selectColumn("measure", Number(event.value))}
                    >
                      {measureOptions.map((option) => (
                        <option key={option.index} value={String(option.index)}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                ) : null}
              </>
            ) : null}

            {plan.type === "histogram" && options !== null ? (
              <>
                {valueOptions.length > 0 ? (
                  <div className={styles.selector}>
                    <Label htmlFor="chart-value">Valor</Label>
                    <Select
                      id="chart-value"
                      value={String(plan.valueColumn)}
                      onChange={(_, event) => selectColumn("value", Number(event.value))}
                    >
                      {valueOptions.map((option) => (
                        <option key={option.index} value={String(option.index)}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                ) : null}
              </>
            ) : null}
          </div>

          {isEmpty(data) ? (
            <Text className={styles.note}>
              La hoja no tiene datos dibujables para este gráfico.
            </Text>
          ) : (
            <>
              <div className={styles.chart}>{renderChart(data)}</div>
              {notice === null ? null : <Text className={styles.note}>{notice}</Text>}
              {categoryWarning === null ? null : (
                <Text className={styles.note}>{categoryWarning}</Text>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
};

export default ChartSection;
