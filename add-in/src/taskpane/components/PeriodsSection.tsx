import * as React from "react";
import {
  Badge,
  Button,
  Card,
  Input,
  Label,
  makeStyles,
  Select,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableCellLayout,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Text,
  tokens,
} from "@fluentui/react-components";
import type { ComparePeriodsOptions } from "../../services/comparePeriods";
import type { SheetPayload } from "../../shared/sheetPayload";
import { PERIOD_GRANULARITIES } from "../../shared/sheetPeriods";
import type {
  PeriodComparison,
  PeriodComparisonKind,
  PeriodGranularity,
  PeriodIntervals,
  SheetPeriodComparison,
} from "../../shared/sheetPeriods";
import { formatNumber } from "./formatNumber";

export type PeriodsStatus =
  | "idle"
  | "requesting"
  | "ready"
  | "backend-unreachable"
  | "invalid-request";

interface PeriodsSectionProps {
  payload: SheetPayload;
  hasHeader?: boolean;
  comparison: SheetPeriodComparison | null;
  status: PeriodsStatus;
  initialPeriods?: SheetPeriodComparison | null;
  onCompare: (options: ComparePeriodsOptions) => void;
  onRetry: () => void;
}

const GRANULARITY_LABELS: Record<PeriodGranularity, string> = {
  month: "Mes",
  quarter: "Trimestre",
  year: "Año",
};

const COMPARISON_KIND_LABELS: Record<PeriodComparisonKind, string> = {
  latest: "Periodo más reciente",
  intervals: "Intervalos elegidos",
};

const useStyles = makeStyles({
  root: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
  },
  field: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    maxWidth: "240px",
  },
  intervalFields: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "8px",
  },
  note: {
    color: tokens.colorNeutralForeground3,
  },
  tableWrapper: {
    overflowX: "auto",
  },
});

function formatValue(value: number | null): string {
  return value === null ? "—" : formatNumber(value);
}

function formatRows(rows: number): string {
  return rows === 1 ? "1 fila" : `${rows} filas`;
}

function formatPercentage(value: number | null): string {
  return value === null ? "—" : `${formatNumber(value)} %`;
}

function emptyReason(comparison: SheetPeriodComparison): string {
  if (comparison.dateColumn === null) {
    return "La hoja no tiene una columna temporal válida: no hay periodos que comparar.";
  }
  return "La hoja no tiene una columna numérica para la medida: no hay periodos que comparar.";
}

const PeriodsSection: React.FC<PeriodsSectionProps> = (props: PeriodsSectionProps) => {
  const styles = useStyles();
  const { payload, hasHeader, comparison, status, initialPeriods, onCompare, onRetry } = props;
  const [granularity, setGranularity] = React.useState<PeriodGranularity>("month");
  const [currentStart, setCurrentStart] = React.useState("");
  const [currentEnd, setCurrentEnd] = React.useState("");
  const [previousStart, setPreviousStart] = React.useState("");
  const [previousEnd, setPreviousEnd] = React.useState("");
  const requestedIntervalsRef = React.useRef<PeriodIntervals | null>(null);
  // `undefined` significa análisis pendiente: no se pide /periods al montar ni
  // por cambios de hoja o encabezado; solo un cambio manual de granularidad o
  // intervalos lo hace. `null` es «sin periodos» y `object` son los de /analyze.
  const previousGranularityRef = React.useRef(granularity);
  // El callback puede llegar con identidad nueva en cada render del padre; la
  // petición solo se repite cuando cambian la hoja o la granularidad.
  const onCompareRef = React.useRef(onCompare);

  React.useEffect(() => {
    onCompareRef.current = onCompare;
  });

  React.useEffect(() => {
    requestedIntervalsRef.current = null;
    setCurrentStart("");
    setCurrentEnd("");
    setPreviousStart("");
    setPreviousEnd("");
  }, [payload]);

  React.useEffect(() => {
    const granularityChanged = granularity !== previousGranularityRef.current;
    previousGranularityRef.current = granularity;
    if (initialPeriods === undefined && !granularityChanged) {
      return;
    }
    if (initialPeriods != null && !granularityChanged) {
      return;
    }
    onCompareRef.current({ granularity, intervals: requestedIntervalsRef.current });
  }, [granularity, payload, hasHeader, initialPeriods]);

  // Los periodos iniciales de /analyze no dependen del estado de una petición
  // previa a /periods: si llegaron con datos, se muestran igualmente.
  const displayedComparison = comparison ?? initialPeriods ?? null;

  const intervals: PeriodIntervals | null =
    currentStart !== "" && currentEnd !== "" && previousStart !== "" && previousEnd !== ""
      ? { currentStart, currentEnd, previousStart, previousEnd }
      : null;
  const rangesAreValid =
    intervals !== null &&
    intervals.currentStart <= intervals.currentEnd &&
    intervals.previousStart <= intervals.previousEnd;

  const compareIntervals = () => {
    if (intervals === null || !rangesAreValid) {
      return;
    }
    requestedIntervalsRef.current = intervals;
    onCompare({ granularity, intervals });
  };

  return (
    <section className={styles.root} aria-label="Comparación de periodos de la hoja activa">
      <Text weight="semibold">Comparación de periodos</Text>

      <div className={styles.form}>
        <div className={styles.field}>
          <Label htmlFor="periods-granularity">Granularidad</Label>
          <Select
            id="periods-granularity"
            value={granularity}
            onChange={(_, event) => setGranularity(event.value as PeriodGranularity)}
          >
            {PERIOD_GRANULARITIES.map((name) => (
              <option key={name} value={name}>
                {GRANULARITY_LABELS[name]}
              </option>
            ))}
          </Select>
        </div>

        <div className={styles.intervalFields}>
          <div className={styles.field}>
            <Label htmlFor="periods-current-start">Inicio del intervalo actual</Label>
            <Input
              id="periods-current-start"
              type="date"
              value={currentStart}
              onChange={(_, event) => setCurrentStart(event.value)}
            />
          </div>
          <div className={styles.field}>
            <Label htmlFor="periods-current-end">Fin del intervalo actual</Label>
            <Input
              id="periods-current-end"
              type="date"
              value={currentEnd}
              onChange={(_, event) => setCurrentEnd(event.value)}
            />
          </div>
          <div className={styles.field}>
            <Label htmlFor="periods-previous-start">Inicio del intervalo anterior</Label>
            <Input
              id="periods-previous-start"
              type="date"
              value={previousStart}
              onChange={(_, event) => setPreviousStart(event.value)}
            />
          </div>
          <div className={styles.field}>
            <Label htmlFor="periods-previous-end">Fin del intervalo anterior</Label>
            <Input
              id="periods-previous-end"
              type="date"
              value={previousEnd}
              onChange={(_, event) => setPreviousEnd(event.value)}
            />
          </div>
        </div>

        {intervals !== null && !rangesAreValid ? (
          <Text className={styles.note}>
            Cada intervalo tiene que empezar el mismo día o antes de terminar.
          </Text>
        ) : null}

        <Button appearance="primary" disabled={!rangesAreValid} onClick={compareIntervals}>
          Comparar intervalos
        </Button>
      </div>

      {status === "requesting" ? <Spinner label="Comparando periodos" /> : null}

      {status === "backend-unreachable" ? (
        <Card>
          <Badge appearance="filled" color="danger">
            Motor local no disponible
          </Badge>
          <Text>
            El motor local no responde en {payload.sheetName}. La comparación de periodos no está
            disponible; la lectura, la tabla, el perfil, la calidad y los gráficos siguen
            disponibles.
          </Text>
          <Button appearance="primary" onClick={onRetry}>
            Reintentar
          </Button>
        </Card>
      ) : null}

      {status === "invalid-request" ? (
        <Card>
          <Badge appearance="filled" color="warning">
            Petición no válida
          </Badge>
          <Text>El motor ha rechazado la petición; revisa la hoja y vuelve a intentarlo.</Text>
        </Card>
      ) : null}

      {displayedComparison !== null ? (
        <>
          <Text className={styles.note}>
            Fecha: {displayedComparison.dateColumn ?? "sin columna temporal"} · Medida:{" "}
            {displayedComparison.measureColumn ?? "sin columna numérica"}
          </Text>
          {displayedComparison.comparisons.length === 0 ? (
            <Text className={styles.note}>{emptyReason(displayedComparison)}</Text>
          ) : (
            <div className={styles.tableWrapper}>
              <Table size="extra-small" aria-label="Comparaciones de periodos de la hoja">
                <TableHeader>
                  <TableRow>
                    <TableHeaderCell>Comparación</TableHeaderCell>
                    <TableHeaderCell>Periodo actual</TableHeaderCell>
                    <TableHeaderCell>Valor</TableHeaderCell>
                    <TableHeaderCell>Filas</TableHeaderCell>
                    <TableHeaderCell>Periodo anterior</TableHeaderCell>
                    <TableHeaderCell>Valor</TableHeaderCell>
                    <TableHeaderCell>Filas</TableHeaderCell>
                    <TableHeaderCell>Variación</TableHeaderCell>
                    <TableHeaderCell>Variación %</TableHeaderCell>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {displayedComparison.comparisons.map((item: PeriodComparison) => (
                    <TableRow key={item.kind}>
                      <TableCellLayout>{COMPARISON_KIND_LABELS[item.kind]}</TableCellLayout>
                      <TableCellLayout>{item.current.period}</TableCellLayout>
                      <TableCellLayout>{formatValue(item.current.value)}</TableCellLayout>
                      <TableCellLayout>{formatRows(item.current.rows)}</TableCellLayout>
                      <TableCellLayout>{item.previous.period}</TableCellLayout>
                      <TableCellLayout>{formatValue(item.previous.value)}</TableCellLayout>
                      <TableCellLayout>{formatRows(item.previous.rows)}</TableCellLayout>
                      <TableCellLayout>{formatValue(item.absoluteChange)}</TableCellLayout>
                      <TableCellLayout>{formatPercentage(item.percentageChange)}</TableCellLayout>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </>
      ) : null}
    </section>
  );
};

export default PeriodsSection;
