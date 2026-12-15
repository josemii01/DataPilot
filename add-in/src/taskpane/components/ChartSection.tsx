import * as React from "react";
import { Label, makeStyles, Select, Text, tokens } from "@fluentui/react-components";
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
  recommendCharts,
} from "../../services/recommendCharts";
import type { ChartPlan, ChartType } from "../../services/recommendCharts";
import { generateChartData } from "../../services/generateChartData";
import type { ChartData, HistogramInterval } from "../../services/generateChartData";
import type { SheetPayload } from "../../shared/sheetPayload";
import type { SheetProfile } from "../../shared/sheetProfile";
import { formatNumber } from "./formatNumber";

interface ChartSectionProps {
  payload: SheetPayload;
  profile: SheetProfile;
  hasHeader: boolean;
}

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
    gap: "8px",
  },
  selector: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    maxWidth: "240px",
  },
  chart: {
    width: "100%",
    height: "240px",
  },
  note: {
    color: tokens.colorNeutralForeground3,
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
      <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 24, left: 8 }}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis
          dataKey="label"
          minTickGap={16}
          label={{ value: data.xLabel, position: "insideBottom", offset: -12 }}
        />
        <YAxis label={{ value: data.yLabel, position: "insideLeft", offset: -8 }} />
        <Tooltip />
        <Legend />
        <Bar dataKey="value" name={data.seriesName} fill={SERIES_COLOR} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function renderLineChart(data: Extract<ChartData, { type: "line" }>): React.ReactElement {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data.points} margin={{ top: 8, right: 8, bottom: 24, left: 8 }}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis
          type="number"
          dataKey="time"
          scale="time"
          domain={["dataMin", "dataMax"]}
          tickFormatter={formatDateTick}
          minTickGap={24}
          label={{ value: data.xLabel, position: "insideBottom", offset: -12 }}
        />
        <YAxis label={{ value: data.yLabel, position: "insideLeft", offset: -8 }} />
        <Tooltip labelFormatter={(value) => formatDateTick(Number(value))} />
        <Legend />
        <Line type="linear" dataKey="y" name={data.seriesName} stroke={SERIES_COLOR} dot={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

function renderScatterChart(data: Extract<ChartData, { type: "scatter" }>): React.ReactElement {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ScatterChart margin={{ top: 8, right: 8, bottom: 24, left: 8 }}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis
          type="number"
          dataKey="x"
          name={data.xLabel}
          label={{ value: data.xLabel, position: "insideBottom", offset: -12 }}
        />
        <YAxis type="number" dataKey="y" name={data.yLabel} />
        <Tooltip />
        <Legend />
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

  React.useEffect(() => {
    setSelectedType(recommendedType);
  }, [recommendedType]);

  const plan: ChartPlan | null =
    recommendation.applicable.find((candidate) => candidate.type === selectedType) ??
    recommendation.recommended;

  const data = React.useMemo(
    () => (plan === null ? null : generateChartData(payload, plan, profile, hasHeader)),
    [payload, plan, profile, hasHeader]
  );
  const notice = data === null || isEmpty(data) ? null : trimmingNotice(data);
  const categoryWarning = React.useMemo(
    () => (plan === null ? null : categoryNotice(plan, profile)),
    [plan, profile]
  );

  return (
    <section className={styles.root} aria-label="Gráficos de la hoja activa">
      <Text weight="semibold">Gráficos</Text>

      {plan === null || data === null ? (
        <Text className={styles.note}>
          La hoja no permite gráficos: faltan columnas con los tipos que cada gráfico necesita.
        </Text>
      ) : (
        <>
          <div className={styles.selector}>
            <Label htmlFor="chart-type">Tipo de gráfico</Label>
            <Select
              id="chart-type"
              value={plan.type}
              onChange={(_, event) => setSelectedType(event.value as ChartType)}
            >
              {recommendation.applicable.map((candidate) => (
                <option key={candidate.type} value={candidate.type}>
                  {CHART_TYPE_LABELS[candidate.type]}
                  {recommendedType === candidate.type ? " (recomendado)" : ""}
                </option>
              ))}
            </Select>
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
