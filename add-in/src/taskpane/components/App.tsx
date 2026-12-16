import * as React from "react";
import Header from "./Header";
import ChartSection from "./ChartSection";
import { formatNumber } from "./formatNumber";
import {
  Badge,
  Button,
  Card,
  makeStyles,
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
import type { SheetPayload } from "../../shared/sheetPayload";
import type { ColumnProfile, ColumnType, SheetProfile } from "../../shared/sheetProfile";
import { QUALITY_ISSUE_TYPES } from "../../shared/sheetQuality";
import type { QualityIssueType, SheetQuality } from "../../shared/sheetQuality";
import { detectHeader } from "../../services/detectHeader";
import type { HeaderState } from "../../services/detectHeader";
import { findSheetTable } from "../../services/findSheetTable";
import type { AnalyzeSheet } from "../../services/analyzeSheet";
import type { ComparePeriodsInput, ComparePeriodsOptions } from "../../services/comparePeriods";
import { AnalyzeRequestError } from "../../services/analyzeRequestError";
import { SheetReadError } from "../../services/sheetReadError";
import PeriodsSection from "./PeriodsSection";
import type { PeriodsStatus } from "./PeriodsSection";
import AnomaliesSection from "./AnomaliesSection";
import type { AnomaliesStatus } from "./AnomaliesSection";
import type { SheetAnomalies } from "../../shared/sheetAnomalies";
import type { SheetPeriodComparison } from "../../shared/sheetPeriods";
import { explainInsights } from "../../services/explainInsights";
import { httpExplainInsights } from "../../excel/httpExplainInsights";
import type { ChatAnswer, ChatQuestionContext } from "../../shared/chat";
import { useChat } from "../hooks/useChat";
import { useInsights } from "../hooks/useInsights";
import { usePeriods } from "../hooks/usePeriods";
import InsightsSection from "./InsightsSection";
import type { InsightsStatus } from "./InsightsSection";
import ChatSection from "./ChatSection";
import type { ChatStatus } from "./ChatSection";

interface AppProps {
  title: string;
  loadSheet: () => Promise<SheetPayload>;
  analyzeSheet: AnalyzeSheet;
  comparePeriods: (input: ComparePeriodsInput) => Promise<SheetPeriodComparison>;
  askQuestion: (
    payload: SheetPayload,
    question: string,
    options?: ComparePeriodsOptions,
    hasHeader?: boolean,
    context?: ChatQuestionContext
  ) => Promise<ChatAnswer>;
}

type HeaderAnswer = "header" | "data" | null;

type ProfileStatus =
  | "idle"
  | "requesting"
  | "ready"
  | "backend-unreachable"
  | "invalid-request";

type QualityStatus =
  | "idle"
  | "requesting"
  | "ready"
  | "backend-unreachable"
  | "invalid-request";

export const MAX_ISSUES_SHOWN = 100;

const DEFAULT_PERIODS_OPTIONS: ComparePeriodsOptions = {
  granularity: "month",
  intervals: null,
};

const COLUMN_TYPE_LABELS: Record<ColumnType, string> = {
  numeric: "Numérica",
  categorical: "Categórica",
  temporal: "Temporal",
};

const QUALITY_ISSUE_LABELS: Record<QualityIssueType, string> = {
  "empty-cell": "Celda vacía",
  "duplicate-row": "Fila duplicada",
  "excel-error": "Error de Excel",
  "wrong-type": "Tipo incorrecto",
  "inconsistent-category": "Categoría inconsistente",
};

const QUALITY_ISSUE_COLORS: Record<
  QualityIssueType,
  "brand" | "danger" | "important" | "informative" | "warning"
> = {
  "empty-cell": "warning",
  "duplicate-row": "important",
  "excel-error": "danger",
  "wrong-type": "informative",
  "inconsistent-category": "brand",
};

// Pregunta que apunta a la evidencia de calidad del resumen; las palabras
// clave coinciden con las reglas deterministas del motor.
const QUALITY_QUESTIONS: Record<QualityIssueType, string> = {
  "empty-cell": "¿Cuántas celdas vacías hay?",
  "duplicate-row": "¿Cuántas filas duplicadas hay?",
  "excel-error": "¿Cuántos errores de Excel hay?",
  "wrong-type": "¿Cuántos tipos incorrectos hay?",
  "inconsistent-category": "¿Cuántas categorías inconsistentes hay?",
};

const useStyles = makeStyles({
  root: {
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    minHeight: "100vh",
    boxSizing: "border-box",
    overflowX: "hidden",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  content: {
    display: "flex",
    flexDirection: "column",
    gap: "16px",
    padding: "16px",
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    boxSizing: "border-box",
    "@media (max-width: 350px)": {
      padding: "8px",
      gap: "12px",
    },
  },
  summary: {
    color: tokens.colorNeutralForeground2,
    overflowWrap: "anywhere",
    wordBreak: "break-word",
  },
  note: {
    color: tokens.colorNeutralForeground3,
    overflowWrap: "anywhere",
    wordBreak: "break-word",
  },
  question: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    minWidth: 0,
    maxWidth: "100%",
  },
  actions: {
    display: "flex",
    gap: "8px",
    flexWrap: "wrap",
    minWidth: 0,
    "@media (max-width: 350px)": {
      flexDirection: "column",
      alignItems: "stretch",
    },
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
  profile: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    boxSizing: "border-box",
  },
  columnCard: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    boxSizing: "border-box",
    overflowWrap: "anywhere",
    wordBreak: "break-word",
  },
  columnHeading: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "8px",
    minWidth: 0,
  },
  quality: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    boxSizing: "border-box",
  },
  qualityHeading: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: "8px",
    minWidth: 0,
    "@media (max-width: 350px)": {
      flexDirection: "column",
      alignItems: "stretch",
    },
  },
  qualitySummary: {
    display: "flex",
    gap: "8px",
    flexWrap: "wrap",
    minWidth: 0,
  },
});

function formatSample(column: ColumnProfile): string {
  if (column.uniqueSample.length === 0) {
    return "Sin valores";
  }
  return column.uniqueSample.map((value) => String(value)).join(", ");
}

function formatStatistics(column: ColumnProfile): string {
  if (column.type === "numeric") {
    const { mean, median, min, max, std } = column.statistics;
    const deviation = std === null ? "sin desviación" : `desviación ${formatNumber(std)}`;
    return `Media ${formatNumber(mean)} · mediana ${formatNumber(median)} · mínimo ${formatNumber(
      min
    )} · máximo ${formatNumber(max)} · ${deviation}`;
  }
  if (column.type === "temporal") {
    const { minDate, maxDate } = column.statistics;
    return `Desde ${minDate ?? "sin fecha"} hasta ${maxDate ?? "sin fecha"}`;
  }
  const { counts } = column.statistics;
  if (counts.length === 0) {
    return "Sin recuentos";
  }
  return counts.map((entry) => `${entry.value}: ${entry.count}`).join(" · ");
}

const COLUMN_TYPE_COLORS: Record<ColumnType, "brand" | "important" | "informative"> = {
  numeric: "informative",
  categorical: "important",
  temporal: "brand",
};

const App: React.FC<AppProps> = (props: AppProps) => {
  const styles = useStyles();
  const {
    title,
    loadSheet,
    analyzeSheet,
    comparePeriods,
    askQuestion,
  } = props;
  const [status, setStatus] = React.useState<"reading" | "read" | "empty-sheet" | "invalid-range">(
    "reading"
  );
  const [payload, setPayload] = React.useState<SheetPayload | null>(null);
  const [headerAnswer, setHeaderAnswer] = React.useState<HeaderAnswer>(null);
  const [profile, setProfile] = React.useState<SheetProfile | null>(null);
  const [profileStatus, setProfileStatus] = React.useState<ProfileStatus>("idle");
  const [quality, setQuality] = React.useState<SheetQuality | null>(null);
  const [qualityStatus, setQualityStatus] = React.useState<QualityStatus>("idle");
  const [anomalies, setAnomalies] = React.useState<SheetAnomalies | null>(null);
  const [anomaliesStatus, setAnomaliesStatus] = React.useState<AnomaliesStatus>("idle");
  const [initialPeriods, setInitialPeriods] = React.useState<SheetPeriodComparison | null>(
    null
  );
  const [summaryReference, setSummaryReference] = React.useState<string | null>(null);
  const [reanalyzeVersion, setReanalyzeVersion] = React.useState(0);
  const headerState = React.useMemo<HeaderState>(
    () => (payload ? detectHeader(payload) : "none"),
    [payload]
  );
  const headerPending = headerState === "ambiguous" && headerAnswer === null;
  const showsHeader = headerState === "certain" || headerAnswer === "header";
  const comparePeriodsWithHeader = React.useCallback(
    (requestPayload: SheetPayload, options: ComparePeriodsOptions) =>
      comparePeriods({ payload: requestPayload, hasHeader: showsHeader, options }),
    [comparePeriods, showsHeader]
  );
  const explainInsightsPort = React.useCallback(
    (summaryReference: string) => explainInsights(httpExplainInsights, summaryReference),
    []
  );
  const askQuestionWithHeader = React.useCallback(
    (
      requestPayload: SheetPayload,
      question: string,
      options?: ComparePeriodsOptions,
      context?: ChatQuestionContext
    ) =>
      context === undefined
        ? askQuestion(requestPayload, question, options, showsHeader)
        : askQuestion(requestPayload, question, options, showsHeader, context),
    [askQuestion, showsHeader]
  );
  const insights = useInsights(explainInsightsPort);
  const chat = useChat(askQuestionWithHeader);
  const { clear: clearInsights } = insights;
  const { clear: clearChat, ask: askChat, prefill: prefillChatQuestion, syncSheet: syncChatSheet, resetStatus: resetChatStatus } =
    chat;
  // Identidad estable: `usePeriods` recibe este callback en cada render y una
  // función nueva por render volvería a pedir la comparación sin fin.
  const handlePeriodsChanged = React.useCallback(() => {
    clearInsights();
    clearChat();
  }, [clearInsights, clearChat]);
  const periods = usePeriods(comparePeriodsWithHeader, handlePeriodsChanged);
  const { clear: clearPeriods, request: requestPeriods } = periods;
  // Sin una comparación manual, informe y chat usan la misma granularidad por
  // defecto (mes) con la que /analyze calcula los periodos iniciales.
  const periodsOptions = periods.options ?? DEFAULT_PERIODS_OPTIONS;
  // Referencia vigente del resumen para la configuración activa: la del
  // análisis inicial mientras no haya un cambio manual, o la que devuelve
  // `/periods` para la granularidad e intervalos elegidos. Al cambiar la
  // configuración se descarta la anterior hasta recibir la nueva.
  const activeSummaryReference = React.useMemo<string | null>(() => {
    if (periods.options === null) {
      return summaryReference;
    }
    if (periods.status !== "ready") {
      return null;
    }
    const reference = periods.comparison?.summaryReference?.trim();
    return reference !== undefined && reference !== "" ? reference : null;
  }, [summaryReference, periods.options, periods.status, periods.comparison]);
  const chatContext = React.useMemo<ChatQuestionContext | undefined>(
    () =>
      activeSummaryReference === null
        ? undefined
        : { summaryReference: activeSummaryReference },
    [activeSummaryReference]
  );

  const requestAnalyze = React.useCallback(
    async (nextPayload: SheetPayload, hasHeader: boolean) => {
      setProfileStatus("requesting");
      setProfile(null);
      setQualityStatus("requesting");
      setQuality(null);
      setAnomaliesStatus("requesting");
      setAnomalies(null);
      setInitialPeriods(null);
      setSummaryReference(null);
      try {
        const result = await analyzeSheet({ payload: nextPayload, hasHeader });
        setProfile(result.profile);
        setQuality(result.quality);
        setAnomalies(result.anomalies);
        setInitialPeriods(result.periods);
        setSummaryReference(result.summaryReference);
        setProfileStatus("ready");
        setQualityStatus("ready");
        setAnomaliesStatus("ready");
      } catch (error) {
        const nextStatus =
          error instanceof AnalyzeRequestError && error.kind === "invalid-request"
            ? "invalid-request"
            : "backend-unreachable";
        setProfileStatus(nextStatus);
        setQualityStatus(nextStatus);
        setAnomaliesStatus(nextStatus);
      }
    },
    [analyzeSheet]
  );

  // «Analizar de nuevo» debe descartar la referencia caducada: sin limpiar
  // periods, su comparación seguiría imponiendo el summaryReference antiguo
  // aunque /analyze haya devuelto uno nuevo.
  const reanalyzeActiveSheet = React.useCallback(() => {
    if (payload === null) return;
    setReanalyzeVersion((version) => version + 1);
    clearPeriods();
    clearInsights();
    resetChatStatus();
    void requestAnalyze(payload, showsHeader);
  }, [payload, showsHeader, clearPeriods, clearInsights, resetChatStatus, requestAnalyze]);

  const askChatSection = React.useCallback(
    (question: string) => {
      // Sin la referencia vigente para la configuración activa no se envía la
      // pregunta; nunca se sustituye por la rejilla de la hoja.
      if (payload !== null && chatContext !== undefined) {
        void askChat(payload, question, periodsOptions, chatContext);
      }
    },
    [payload, askChat, periodsOptions, chatContext]
  );

  const askAboutEvidence = React.useCallback(
    (question: string, evidenceId?: string) => {
      prefillChatQuestion(question, evidenceId ?? null);
    },
    [prefillChatQuestion]
  );

  const comparePeriodsSection = React.useCallback(
    (options: ComparePeriodsOptions) => {
      if (payload !== null) void requestPeriods(payload, options);
    },
    [payload, requestPeriods]
  );

  const readSheet = React.useCallback(async () => {
    // Invalida cualquier petición en vuelo antes de leer la hoja de nuevo.
    clearInsights();
    clearChat();
    clearPeriods();
    setStatus("reading");
    setPayload(null);
    setHeaderAnswer(null);
    setProfile(null);
    setProfileStatus("idle");
    setQuality(null);
    setQualityStatus("idle");
    setAnomalies(null);
    setAnomaliesStatus("idle");
    setInitialPeriods(null);
    setSummaryReference(null);
    try {
      const nextPayload = await loadSheet();
      setPayload(nextPayload);
      setStatus("read");
    } catch (error) {
      setStatus(error instanceof SheetReadError ? error.kind : "invalid-range");
    }
  }, [loadSheet, clearInsights, clearChat, clearPeriods]);

  React.useEffect(() => {
    void readSheet();
  }, [readSheet]);

  React.useEffect(() => {
    if (payload !== null) {
      syncChatSheet(payload.sheetName);
    }
  }, [payload, syncChatSheet]);

  React.useEffect(() => {
    if (status !== "read" || payload === null) {
      return;
    }
    if (headerPending) {
      return;
    }
    const hasHeader = headerState === "certain" || headerAnswer === "header";
    // Cambiar la huella (hoja o decisión de encabezado) invalida la referencia
    // de la configuración anterior, además del informe y el chat.
    clearInsights();
    clearChat();
    clearPeriods();
    void requestAnalyze(payload, hasHeader);
  }, [
    status,
    payload,
    headerState,
    headerAnswer,
    headerPending,
    requestAnalyze,
    clearInsights,
    clearChat,
    clearPeriods,
  ]);

  const table = React.useMemo(() => (payload ? findSheetTable(payload) : null), [payload]);
  const isTrimmed =
    payload !== null &&
    table !== null &&
    (table.shownRowCount < payload.rowCount || table.shownColumnCount < payload.columnCount);

  const headerRow = showsHeader && table ? (table.rows[0] ?? []) : null;
  const bodyRows = table ? (showsHeader ? table.rows.slice(1) : table.rows) : [];

  return (
    <div className={styles.root}>
      <Header logo="assets/logo-round.png" title={title} sheetName={payload?.sheetName} />
      <div className={styles.content}>
        {status === "reading" ? <Spinner label="Leyendo la hoja activa" /> : null}

        {status === "empty-sheet" ? (
          <Card>
            <Badge appearance="filled" color="warning">
              Hoja vacía
            </Badge>
            <Text>La hoja activa no tiene celdas usadas visibles.</Text>
            <Button appearance="primary" onClick={() => void readSheet()}>
              Leer de nuevo
            </Button>
          </Card>
        ) : null}

        {status === "invalid-range" ? (
          <Card>
            <Badge appearance="filled" color="danger">
              Rango ilegible
            </Badge>
            <Text>El rango de la hoja activa no se puede leer.</Text>
            <Button appearance="primary" onClick={() => void readSheet()}>
              Leer de nuevo
            </Button>
          </Card>
        ) : null}

        {status === "read" && payload && table ? (
          <>
            <Text className={styles.summary}>
              {payload.address} · {payload.rowCount} filas × {payload.columnCount} columnas
            </Text>

            {payload.truncation ? (
              <Card>
                <Badge appearance="filled" color="warning">
                  Hoja recortada
                </Badge>
                <Text>
                  La hoja tiene {formatNumber(payload.truncation.usedRowCount)} filas y el panel ha
                  leído las primeras {formatNumber(payload.rowCount)}. El análisis, los gráficos y
                  el chat usan solo esa parte, por el tope de{" "}
                  {formatNumber(payload.truncation.maxRows)} filas y{" "}
                  {formatNumber(payload.truncation.maxCells)} celdas.
                </Text>
              </Card>
            ) : null}

            {headerState === "ambiguous" && headerAnswer === null ? (
              <div className={styles.question}>
                <Text>¿La primera fila es encabezado?</Text>
                <div className={styles.actions}>
                  <Button appearance="primary" onClick={() => setHeaderAnswer("header")}>
                    Sí, es encabezado
                  </Button>
                  <Button onClick={() => setHeaderAnswer("data")}>No, es dato</Button>
                </div>
              </div>
            ) : null}

            {profileStatus === "requesting" ? <Spinner label="Perfilando la hoja" /> : null}

            {profileStatus === "backend-unreachable" ? (
              <Card>
                <Badge appearance="filled" color="danger">
                  Motor local no disponible
                </Badge>
                <Text>
                  El motor local no responde en {payload.sheetName}. La lectura y la tabla siguen
                  disponibles.
                </Text>
                <Button
                  appearance="primary"
                  onClick={() => void requestAnalyze(payload, showsHeader)}
                >
                  Reintentar
                </Button>
              </Card>
            ) : null}

            {profileStatus === "invalid-request" ? (
              <Card>
                <Badge appearance="filled" color="warning">
                  Petición no válida
                </Badge>
                <Text>
                  El motor ha rechazado la petición; revisa la hoja y vuelve a intentarlo.
                </Text>
              </Card>
            ) : null}

            {profileStatus === "ready" && profile ? (
              <section className={styles.profile} aria-label="Perfil de la hoja activa">
                {profile.columns.length === 0 ? (
                  <Text className={styles.note}>La hoja no tiene columnas que perfilar.</Text>
                ) : null}
                {profile.columns.map((column, columnIndex) => (
                  <Card key={columnIndex} className={styles.columnCard}>
                    <div className={styles.columnHeading}>
                      <Text weight="semibold">
                        {column.name === "" ? "Sin encabezado" : column.name}
                      </Text>
                      <Badge appearance="tint" color={COLUMN_TYPE_COLORS[column.type]}>
                        {COLUMN_TYPE_LABELS[column.type]}
                      </Badge>
                    </div>
                    <Text className={styles.note}>{column.uniqueCount} valores únicos</Text>
                    <Text className={styles.note}>Muestra: {formatSample(column)}</Text>
                    <Text className={styles.note}>{formatStatistics(column)}</Text>
                  </Card>
                ))}
              </section>
            ) : null}

            {qualityStatus === "requesting" ? <Spinner label="Diagnosticando la calidad" /> : null}

            {qualityStatus === "backend-unreachable" ? (
              <Card>
                <Badge appearance="filled" color="danger">
                  Motor local no disponible
                </Badge>
                <Text>
                  El motor local no responde en {payload.sheetName}. El diagnóstico no está
                  disponible; la lectura, la tabla y el perfil siguen disponibles.
                </Text>
                <Button
                  appearance="primary"
                  onClick={() => void requestAnalyze(payload, showsHeader)}
                >
                  Reintentar
                </Button>
              </Card>
            ) : null}

            {qualityStatus === "invalid-request" ? (
              <Card>
                <Badge appearance="filled" color="warning">
                  Petición no válida
                </Badge>
                <Text>
                  El motor ha rechazado la petición; revisa la hoja y vuelve a intentarlo.
                </Text>
              </Card>
            ) : null}

            {qualityStatus === "ready" && quality ? (
              <section className={styles.quality} aria-label="Diagnóstico de calidad de la hoja">
                <div className={styles.qualityHeading}>
                  <Text weight="semibold">Diagnóstico de calidad</Text>
                  <Button onClick={() => void readSheet()}>Reanalizar</Button>
                </div>
                <div className={styles.qualitySummary}>
                  {QUALITY_ISSUE_TYPES.map((type) => (
                    <Badge key={type} appearance="tint" color={QUALITY_ISSUE_COLORS[type]}>
                      {QUALITY_ISSUE_LABELS[type]}: {quality.summary[type]}
                    </Badge>
                  ))}
                </div>
                {quality.issues.length === 0 ? (
                  <Text className={styles.note}>La hoja no tiene incidencias de calidad.</Text>
                ) : (
                  <>
                    <div className={styles.tableWrapper}>
                      <Table
                        className={styles.table}
                        size="extra-small"
                        aria-label="Incidencias de calidad de la hoja"
                      >
                        <TableHeader>
                          <TableRow>
                            <TableHeaderCell className={styles.cell}>Tipo</TableHeaderCell>
                            <TableHeaderCell className={styles.cell}>Columna</TableHeaderCell>
                            <TableHeaderCell className={styles.cell}>Fila</TableHeaderCell>
                            <TableHeaderCell className={styles.cell}>Motivo</TableHeaderCell>
                            <TableHeaderCell className={styles.cell}>Acción</TableHeaderCell>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {quality.issues
                            .slice(0, MAX_ISSUES_SHOWN)
                            .map((issue, issueIndex) => (
                              <TableRow key={issueIndex}>
                                <TableCell className={styles.cell}>
                                  <Badge
                                    appearance="tint"
                                    color={QUALITY_ISSUE_COLORS[issue.type]}
                                  >
                                    {QUALITY_ISSUE_LABELS[issue.type]}
                                  </Badge>
                                </TableCell>
                                <TableCell className={styles.cell}>
                                  <TableCellLayout className={styles.cell}>
                                    {issue.column === "" ? "—" : issue.column}
                                  </TableCellLayout>
                                </TableCell>
                                <TableCell className={styles.cell}>
                                  <TableCellLayout className={styles.cell}>
                                    {issue.row}
                                  </TableCellLayout>
                                </TableCell>
                                <TableCell className={styles.cell}>
                                  <TableCellLayout className={styles.cell}>
                                    {issue.reason}
                                  </TableCellLayout>
                                </TableCell>
                                <TableCell className={styles.cell}>
                                  <TableCellLayout className={styles.cell}>
                                    <Button
                                      size="small"
                                      onClick={() =>
                                        askAboutEvidence(
                                          QUALITY_QUESTIONS[issue.type],
                                          `quality.${issue.type}`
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
                    {quality.issueCount > MAX_ISSUES_SHOWN ? (
                      <Text className={styles.note}>
                        y {formatNumber(quality.issueCount - MAX_ISSUES_SHOWN)} más
                      </Text>
                    ) : null}
                  </>
                )}
              </section>
            ) : null}

            <AnomaliesSection
              payload={payload}
              anomalies={anomalies}
              status={anomaliesStatus}
              onRetry={() => void requestAnalyze(payload, showsHeader)}
              onAskAbout={askAboutEvidence}
            />

            {payload ? (
              <PeriodsSection
                payload={payload}
                hasHeader={showsHeader}
                profile={profileStatus === "ready" ? profile : null}
                comparison={periods.comparison}
                status={periods.status}
                initialPeriods={
                  headerPending || profileStatus !== "ready" ? undefined : initialPeriods
                }
                resetKey={reanalyzeVersion}
                onCompare={comparePeriodsSection}
                onRetry={() => periods.retry(payload)}
                onAskAbout={askAboutEvidence}
              />
            ) : null}

            {profileStatus === "ready" && profile ? (
              <ChartSection payload={payload} profile={profile} hasHeader={showsHeader} />
            ) : null}

            <InsightsSection
              payload={payload}
              report={insights.report}
              status={insights.status}
              disabled={headerPending || activeSummaryReference === null}
              onExplain={() => {
                if (activeSummaryReference !== null) {
                  void insights.request(activeSummaryReference);
                }
              }}
              onRetry={() => {
                if (activeSummaryReference !== null) {
                  void insights.request(activeSummaryReference);
                }
              }}
              onReanalyze={reanalyzeActiveSheet}
            />

            <ChatSection
              answer={chat.answer}
              turns={chat.turns}
              columns={
                profileStatus === "ready" && profile !== null
                  ? profile.columns.map((column) => column.name)
                  : []
              }
              status={chat.status}
              question={chat.question}
              disabled={headerPending || chatContext === undefined}
              onQuestionChange={chat.setQuestion}
              onAsk={() => {
                const question = chat.question.trim();
                if (question !== "") {
                  askChatSection(question);
                }
              }}
              onRetry={() => {
                if (chatContext !== undefined) {
                  chat.retry(payload, periodsOptions, chatContext);
                }
              }}
              onReanalyze={reanalyzeActiveSheet}
              onSuggestion={(question) => {
                chat.setQuestion(question);
                askChatSection(question);
              }}
            />

            {isTrimmed ? (
              <Text className={styles.note}>
                Mostrando {table.shownRowCount} de {payload.rowCount} filas y{" "}
                {table.shownColumnCount} de {payload.columnCount} columnas.
              </Text>
            ) : null}

            <div className={styles.tableWrapper}>
              <Table
                className={styles.table}
                size="extra-small"
                aria-label="Vista previa de la hoja activa"
              >
                {headerRow ? (
                  <TableHeader>
                    <TableRow>
                      {headerRow.map((cell, columnIndex) => (
                        <TableHeaderCell key={columnIndex} className={styles.cell}>
                          {cell}
                        </TableHeaderCell>
                      ))}
                    </TableRow>
                  </TableHeader>
                ) : null}
                <TableBody>
                  {bodyRows.map((row, rowIndex) => (
                    <TableRow key={rowIndex}>
                      {row.map((cell, columnIndex) => (
                        <TableCell key={columnIndex} className={styles.cell}>
                          <TableCellLayout className={styles.cell}>{cell}</TableCellLayout>
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
};

export default App;
