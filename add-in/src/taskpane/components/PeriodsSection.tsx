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
import type { SheetProfile } from "../../shared/sheetProfile";
import { findMeasureColumn } from "../../services/recommendCharts";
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
  profile?: SheetProfile | null;
  comparison: SheetPeriodComparison | null;
  status: PeriodsStatus;
  initialPeriods?: SheetPeriodComparison | null;
  resetKey?: number;
  onCompare: (options: ComparePeriodsOptions) => void;
  onRetry: () => void;
  onAskAbout?: (question: string, evidenceId?: string) => void;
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
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    boxSizing: "border-box",
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    width: "100%",
    minWidth: 0,
  },
  topFields: {
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0, 240px))",
    gap: "8px",
    justifyContent: "start",
    width: "100%",
    minWidth: 0,
    "@media (max-width: 350px)": {
      gridTemplateColumns: "1fr",
    },
  },
  field: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    width: "100%",
    maxWidth: "240px",
    minWidth: 0,
    "@media (max-width: 350px)": {
      maxWidth: "100%",
    },
  },
  control: {
    width: "100%",
    minWidth: 0,
  },
  actionButton: {
    alignSelf: "flex-start",
    maxWidth: "100%",
    "@media (max-width: 350px)": {
      alignSelf: "stretch",
      width: "100%",
    },
  },
  intervalFields: {
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0, 240px))",
    gap: "8px",
    justifyContent: "start",
    width: "100%",
    minWidth: 0,
    "@media (max-width: 350px)": {
      gridTemplateColumns: "1fr",
    },
  },
  note: {
    color: tokens.colorNeutralForeground3,
    overflowWrap: "anywhere",
    wordBreak: "break-word",
  },
  tableWrapper: {
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    overflowX: "auto",
    boxSizing: "border-box",
  },
  table: {
    width: "100%",
    tableLayout: "fixed",
  },
  cell: {
    overflowWrap: "anywhere",
    wordBreak: "break-word",
    whiteSpace: "normal",
    minWidth: 0,
    verticalAlign: "top",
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

function questionForComparison(item: PeriodComparison): string {
  return item.kind === "intervals"
    ? "¿Cuál es la variación porcentual de los intervalos elegidos?"
    : "¿Cuál es la variación porcentual del último periodo?";
}

function evidenceIdForComparison(item: PeriodComparison): string {
  return `periods.${item.kind}.percentage-change`;
}

const PeriodsSection: React.FC<PeriodsSectionProps> = (props: PeriodsSectionProps) => {
  const styles = useStyles();
  const { payload, hasHeader, profile, comparison, status, initialPeriods, resetKey, onCompare, onRetry } =
    props;
  const { onAskAbout } = props;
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

  // Un reanálisis entrega periodos nuevos con la configuración por defecto:
  // los selectores locales vuelven a ese estado para no mostrar una
  // granularidad o intervalos que ya no respaldan la tabla.
  const previousResetKeyRef = React.useRef(resetKey);
  const resetPendingRef = React.useRef(false);
  React.useEffect(() => {
    if (resetKey === previousResetKeyRef.current) return;
    previousResetKeyRef.current = resetKey;
    resetPendingRef.current = true;
    previousGranularityRef.current = "month";
    setGranularity("month");
    requestedIntervalsRef.current = null;
    setCurrentStart("");
    setCurrentEnd("");
    setPreviousStart("");
    setPreviousEnd("");
  }, [resetKey]);

  React.useEffect(() => {
    requestedIntervalsRef.current = null;
    setCurrentStart("");
    setCurrentEnd("");
    setPreviousStart("");
    setPreviousEnd("");
  }, [payload]);

  // Los periodos iniciales de /analyze no dependen del estado de una petición
  // previa a /periods: si llegaron con datos, se muestran igualmente.
  const displayedComparison = comparison ?? initialPeriods ?? null;

  const numericColumnOptions = React.useMemo(() => {
    if (profile === null || profile === undefined) return [];
    return profile.columns
      .map((column, index) => ({ index, name: column.name, type: column.type }))
      .filter((column) => column.type === "numeric");
  }, [profile]);

  const defaultMeasureIndex = React.useMemo(() => {
    if (profile !== null && profile !== undefined) {
      const fromProfile = findMeasureColumn(profile.columns);
      if (fromProfile >= 0) return fromProfile;
    }
    if (displayedComparison?.measureColumn !== null && displayedComparison?.measureColumn !== undefined) {
      const index = numericColumnOptions.findIndex(
        (column) => column.name === displayedComparison.measureColumn
      );
      if (index >= 0) return numericColumnOptions[index]?.index ?? -1;
    }
    return numericColumnOptions[0]?.index ?? -1;
  }, [profile, displayedComparison, numericColumnOptions]);

  const [measureIndex, setMeasureIndex] = React.useState(defaultMeasureIndex);

  React.useEffect(() => {
    setMeasureIndex(defaultMeasureIndex);
  }, [defaultMeasureIndex, payload.sheetName]);

  const periodsOptions = React.useCallback(
    (intervalsValue: PeriodIntervals | null): ComparePeriodsOptions => {
      const options: ComparePeriodsOptions = {
        granularity,
        intervals: intervalsValue,
      };
      if (measureIndex >= 0) {
        options.measureColumnIndex = measureIndex;
      }
      return options;
    },
    [granularity, measureIndex]
  );

  React.useEffect(() => {
    if (resetPendingRef.current) {
      if (initialPeriods != null) resetPendingRef.current = false;
      return;
    }
    const granularityChanged = granularity !== previousGranularityRef.current;
    previousGranularityRef.current = granularity;
    if (initialPeriods === undefined && !granularityChanged) {
      return;
    }
    if (initialPeriods != null && !granularityChanged) {
      return;
    }
    onCompareRef.current(periodsOptions(requestedIntervalsRef.current));
  }, [granularity, payload, hasHeader, initialPeriods, periodsOptions]);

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
    onCompare(periodsOptions(intervals));
  };

  const compareWithMeasure = () => {
    onCompare(periodsOptions(requestedIntervalsRef.current));
  };

  return (
    <section className={styles.root} aria-label="Comparación de periodos de la hoja activa">
      <Text weight="semibold">Comparación de periodos</Text>

      <div className={styles.form}>
        <div className={styles.topFields}>
          {numericColumnOptions.length > 0 ? (
            <div className={styles.field}>
            <Label htmlFor="periods-measure">Medida</Label>
            <Select
              className={styles.control}
              id="periods-measure"
              value={String(measureIndex)}
              onChange={(_event, data) => {
                const next = Number(data.value);
                if (Number.isInteger(next) && next >= 0) {
                  setMeasureIndex(next);
                }
              }}
            >
              {numericColumnOptions.map((column) => (
                <option key={column.index} value={String(column.index)}>
                  {column.name}
                </option>
              ))}
            </Select>
            <Button className={styles.actionButton} onClick={compareWithMeasure}>
              Comparar con esta medida
            </Button>
          </div>
        ) : null}

        <div className={styles.field}>
          <Label htmlFor="periods-granularity">Granularidad</Label>
          <Select
            className={styles.control}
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
        </div>

        <div className={styles.intervalFields}>
          <div className={styles.field}>
            <Label htmlFor="periods-current-start">Inicio del intervalo actual</Label>
            <Input
              className={styles.control}
              id="periods-current-start"
              type="date"
              value={currentStart}
              onChange={(_, event) => setCurrentStart(event.value)}
            />
          </div>
          <div className={styles.field}>
            <Label htmlFor="periods-current-end">Fin del intervalo actual</Label>
            <Input
              className={styles.control}
              id="periods-current-end"
              type="date"
              value={currentEnd}
              onChange={(_, event) => setCurrentEnd(event.value)}
            />
          </div>
          <div className={styles.field}>
            <Label htmlFor="periods-previous-start">Inicio del intervalo anterior</Label>
            <Input
              className={styles.control}
              id="periods-previous-start"
              type="date"
              value={previousStart}
              onChange={(_, event) => setPreviousStart(event.value)}
            />
          </div>
          <div className={styles.field}>
            <Label htmlFor="periods-previous-end">Fin del intervalo anterior</Label>
            <Input
              className={styles.control}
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

        <Button
          className={styles.actionButton}
          appearance="primary"
          disabled={!rangesAreValid}
          onClick={compareIntervals}
        >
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
              <Table
                className={styles.table}
                size="extra-small"
                aria-label="Comparaciones de periodos de la hoja"
              >
                <TableHeader>
                  <TableRow>
                    <TableHeaderCell className={styles.cell}>Comparación</TableHeaderCell>
                    <TableHeaderCell className={styles.cell}>Periodo actual</TableHeaderCell>
                    <TableHeaderCell className={styles.cell}>Valor</TableHeaderCell>
                    <TableHeaderCell className={styles.cell}>Filas</TableHeaderCell>
                    <TableHeaderCell className={styles.cell}>Periodo anterior</TableHeaderCell>
                    <TableHeaderCell className={styles.cell}>Valor</TableHeaderCell>
                    <TableHeaderCell className={styles.cell}>Filas</TableHeaderCell>
                    <TableHeaderCell className={styles.cell}>Variación</TableHeaderCell>
                    <TableHeaderCell className={styles.cell}>Variación %</TableHeaderCell>
                    <TableHeaderCell className={styles.cell}>Acción</TableHeaderCell>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {displayedComparison.comparisons.map((item: PeriodComparison) => (
                    <TableRow key={item.kind}>
                      <TableCell className={styles.cell}>
                        <TableCellLayout className={styles.cell}>
                          {COMPARISON_KIND_LABELS[item.kind]}
                        </TableCellLayout>
                      </TableCell>
                      <TableCell className={styles.cell}>
                        <TableCellLayout className={styles.cell}>
                          {item.current.period}
                        </TableCellLayout>
                      </TableCell>
                      <TableCell className={styles.cell}>
                        <TableCellLayout className={styles.cell}>
                          {formatValue(item.current.value)}
                        </TableCellLayout>
                      </TableCell>
                      <TableCell className={styles.cell}>
                        <TableCellLayout className={styles.cell}>
                          {formatRows(item.current.rows)}
                        </TableCellLayout>
                      </TableCell>
                      <TableCell className={styles.cell}>
                        <TableCellLayout className={styles.cell}>
                          {item.previous.period}
                        </TableCellLayout>
                      </TableCell>
                      <TableCell className={styles.cell}>
                        <TableCellLayout className={styles.cell}>
                          {formatValue(item.previous.value)}
                        </TableCellLayout>
                      </TableCell>
                      <TableCell className={styles.cell}>
                        <TableCellLayout className={styles.cell}>
                          {formatRows(item.previous.rows)}
                        </TableCellLayout>
                      </TableCell>
                      <TableCell className={styles.cell}>
                        <TableCellLayout className={styles.cell}>
                          {formatValue(item.absoluteChange)}
                        </TableCellLayout>
                      </TableCell>
                      <TableCell className={styles.cell}>
                        <TableCellLayout className={styles.cell}>
                          {formatPercentage(item.percentageChange)}
                        </TableCellLayout>
                      </TableCell>
                      <TableCell className={styles.cell}>
                        <TableCellLayout className={styles.cell}>
                          <Button
                            size="small"
                            onClick={() =>
                              onAskAbout?.(
                                questionForComparison(item),
                                evidenceIdForComparison(item)
                              )
                            }
                          >
                            Preguntar sobre esto
                          </Button>
                        </TableCellLayout>
                      </TableCell>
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
