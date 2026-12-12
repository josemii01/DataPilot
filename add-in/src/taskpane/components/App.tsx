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
import type { ComparePeriodsOptions } from "../../services/comparePeriods";
import type { DiagnoseQuality } from "../../services/diagnoseQuality";
import type { ProfileSheet } from "../../services/profileSheet";
import { SheetReadError } from "../../services/sheetReadError";
import PeriodsSection from "./PeriodsSection";
import type { PeriodsStatus } from "./PeriodsSection";
import AnomaliesSection from "./AnomaliesSection";
import type { AnomaliesStatus } from "./AnomaliesSection";
import type { SheetAnomalies } from "../../shared/sheetAnomalies";
import type { SheetPeriodComparison } from "../../shared/sheetPeriods";
import type { InsightsReport } from "../../shared/sheetInsights";
import type { ChatAnswer } from "../../shared/chat";
import { ChatRequestError } from "../../services/chatRequestError";
import { InsightsRequestError } from "../../services/insightsRequestError";
import InsightsSection from "./InsightsSection";
import type { InsightsStatus } from "./InsightsSection";
import ChatSection from "./ChatSection";
import type { ChatStatus } from "./ChatSection";

interface AppProps {
  title: string;
  loadSheet: () => Promise<SheetPayload>;
  profileSheet: ProfileSheet;
  diagnoseQuality: DiagnoseQuality;
  detectAnomalies: (payload: SheetPayload) => Promise<SheetAnomalies>;
  comparePeriods: (
    payload: SheetPayload,
    options: ComparePeriodsOptions
  ) => Promise<SheetPeriodComparison>;
  explainInsights: (
    payload: SheetPayload,
    options?: ComparePeriodsOptions
  ) => Promise<InsightsReport>;
  askQuestion: (
    payload: SheetPayload,
    question: string,
    options?: ComparePeriodsOptions
  ) => Promise<ChatAnswer>;
}

type HeaderAnswer = "header" | "data" | null;

type ProfileStatus = "idle" | "requesting" | "ready" | "backend-unreachable";

type QualityStatus = "idle" | "requesting" | "ready" | "backend-unreachable";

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

const useStyles = makeStyles({
  root: {
    minHeight: "100vh",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  content: {
    display: "flex",
    flexDirection: "column",
    gap: "16px",
    padding: "16px",
  },
  summary: {
    color: tokens.colorNeutralForeground2,
  },
  note: {
    color: tokens.colorNeutralForeground3,
  },
  question: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
  },
  actions: {
    display: "flex",
    gap: "8px",
    flexWrap: "wrap",
  },
  tableWrapper: {
    overflowX: "auto",
  },
  profile: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
  },
  columnCard: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
  },
  columnHeading: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
  },
  quality: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
  },
  qualityHeading: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "8px",
  },
  qualitySummary: {
    display: "flex",
    gap: "8px",
    flexWrap: "wrap",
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
    profileSheet,
    diagnoseQuality,
    detectAnomalies,
    comparePeriods,
    explainInsights,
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
  const [periods, setPeriods] = React.useState<SheetPeriodComparison | null>(null);
  const [periodsStatus, setPeriodsStatus] = React.useState<PeriodsStatus>("idle");
  const [periodsOptions, setPeriodsOptions] = React.useState<ComparePeriodsOptions | null>(null);
  const [insights, setInsights] = React.useState<InsightsReport | null>(null);
  const [insightsStatus, setInsightsStatus] = React.useState<InsightsStatus>("idle");
  const [chatAnswer, setChatAnswer] = React.useState<ChatAnswer | null>(null);
  const [chatStatus, setChatStatus] = React.useState<ChatStatus>("idle");
  const [chatQuestion, setChatQuestion] = React.useState("");
  const [lastQuestion, setLastQuestion] = React.useState("");

  const requestProfile = React.useCallback(
    async (nextPayload: SheetPayload) => {
      setProfileStatus("requesting");
      setProfile(null);
      try {
        setProfile(await profileSheet(nextPayload));
        setProfileStatus("ready");
      } catch {
        setProfileStatus("backend-unreachable");
      }
    },
    [profileSheet]
  );

  const requestQuality = React.useCallback(
    async (nextPayload: SheetPayload) => {
      setQualityStatus("requesting");
      setQuality(null);
      try {
        setQuality(await diagnoseQuality(nextPayload));
        setQualityStatus("ready");
      } catch {
        setQualityStatus("backend-unreachable");
      }
    },
    [diagnoseQuality]
  );

  const requestAnomalies = React.useCallback(
    async (nextPayload: SheetPayload) => {
      setAnomaliesStatus("requesting");
      setAnomalies(null);
      try {
        setAnomalies(await detectAnomalies(nextPayload));
        setAnomaliesStatus("ready");
      } catch {
        setAnomaliesStatus("backend-unreachable");
      }
    },
    [detectAnomalies]
  );

  const requestPeriods = React.useCallback(
    async (nextPayload: SheetPayload, options: ComparePeriodsOptions) => {
      setPeriodsOptions(options);
      setPeriodsStatus("requesting");
      setPeriods(null);
      try {
        setPeriods(await comparePeriods(nextPayload, options));
        setPeriodsStatus("ready");
      } catch {
        setPeriodsStatus("backend-unreachable");
      }
    },
    [comparePeriods]
  );

  const requestInsights = React.useCallback(
    async (nextPayload: SheetPayload, options?: ComparePeriodsOptions) => {
      setInsightsStatus("requesting");
      setInsights(null);
      try {
        setInsights(await explainInsights(nextPayload, options));
        setInsightsStatus("ready");
      } catch (error) {
        setInsightsStatus(
          error instanceof InsightsRequestError && error.kind === "invalid-request"
            ? "invalid-request"
            : "backend-unreachable"
        );
      }
    },
    [explainInsights]
  );

  const requestChat = React.useCallback(
    async (nextPayload: SheetPayload, question: string, options?: ComparePeriodsOptions) => {
      setLastQuestion(question);
      setChatStatus("requesting");
      setChatAnswer(null);
      try {
        setChatAnswer(await askQuestion(nextPayload, question, options));
        setChatStatus("ready");
      } catch (error) {
        setChatStatus(
          error instanceof ChatRequestError && error.kind === "invalid-request"
            ? "invalid-request"
            : "backend-unreachable"
        );
      }
    },
    [askQuestion]
  );

  const askChatSection = React.useCallback(
    (question: string) => {
      if (payload === null) {
        return;
      }
      void requestChat(payload, question, periodsOptions ?? undefined);
    },
    [payload, periodsOptions, requestChat]
  );

  const retryChat = React.useCallback(() => {
    if (payload === null || lastQuestion === "") {
      return;
    }
    void requestChat(payload, lastQuestion, periodsOptions ?? undefined);
  }, [payload, lastQuestion, periodsOptions, requestChat]);

  const comparePeriodsSection = React.useCallback(
    (options: ComparePeriodsOptions) => {
      if (payload === null) {
        return;
      }
      void requestPeriods(payload, options);
    },
    [payload, requestPeriods]
  );

  const retryPeriods = React.useCallback(() => {
    if (payload === null || periodsOptions === null) {
      return;
    }
    void requestPeriods(payload, periodsOptions);
  }, [payload, periodsOptions, requestPeriods]);

  const readSheet = React.useCallback(async () => {
    setStatus("reading");
    setPayload(null);
    setHeaderAnswer(null);
    setProfile(null);
    setProfileStatus("idle");
    setQuality(null);
    setQualityStatus("idle");
    setAnomalies(null);
    setAnomaliesStatus("idle");
    setPeriods(null);
    setPeriodsStatus("idle");
    setPeriodsOptions(null);
    setInsights(null);
    setInsightsStatus("idle");
    setChatAnswer(null);
    setChatStatus("idle");
    setChatQuestion("");
    setLastQuestion("");
    try {
      const nextPayload = await loadSheet();
      setPayload(nextPayload);
      setStatus("read");
      void requestProfile(nextPayload);
      void requestQuality(nextPayload);
      void requestAnomalies(nextPayload);
    } catch (error) {
      setStatus(error instanceof SheetReadError ? error.kind : "invalid-range");
    }
  }, [loadSheet, requestAnomalies, requestProfile, requestQuality]);

  React.useEffect(() => {
    void readSheet();
  }, [readSheet]);

  const headerState = React.useMemo<HeaderState>(
    () => (payload ? detectHeader(payload) : "none"),
    [payload]
  );
  const showsHeader = headerState === "certain" || headerAnswer === "header";
  const table = React.useMemo(() => (payload ? findSheetTable(payload) : null), [payload]);
  const isTrimmed =
    payload !== null &&
    table !== null &&
    (table.shownRowCount < payload.rowCount || table.shownColumnCount < payload.columnCount);

  const headerRow = showsHeader && table ? (table.rows[0] ?? []) : null;
  const bodyRows = table ? (showsHeader ? table.rows.slice(1) : table.rows) : [];

  return (
    <div className={styles.root}>
      <Header logo="assets/logo-filled.png" title={title} sheetName={payload?.sheetName} />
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
                <Button appearance="primary" onClick={() => void requestProfile(payload)}>
                  Reintentar
                </Button>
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
                <Button appearance="primary" onClick={() => void requestQuality(payload)}>
                  Reintentar
                </Button>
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
                  <div className={styles.tableWrapper}>
                    <Table size="extra-small" aria-label="Incidencias de calidad de la hoja">
                      <TableHeader>
                        <TableRow>
                          <TableHeaderCell>Tipo</TableHeaderCell>
                          <TableHeaderCell>Columna</TableHeaderCell>
                          <TableHeaderCell>Fila</TableHeaderCell>
                          <TableHeaderCell>Motivo</TableHeaderCell>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {quality.issues.map((issue, issueIndex) => (
                          <TableRow key={issueIndex}>
                            <TableCell>
                              <Badge appearance="tint" color={QUALITY_ISSUE_COLORS[issue.type]}>
                                {QUALITY_ISSUE_LABELS[issue.type]}
                              </Badge>
                            </TableCell>
                            <TableCellLayout>
                              {issue.column === "" ? "—" : issue.column}
                            </TableCellLayout>
                            <TableCellLayout>{issue.row}</TableCellLayout>
                            <TableCellLayout>{issue.reason}</TableCellLayout>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </section>
            ) : null}

            <AnomaliesSection
              payload={payload}
              anomalies={anomalies}
              status={anomaliesStatus}
              onRetry={() => void requestAnomalies(payload)}
            />

            {payload ? (
              <PeriodsSection
                payload={payload}
                comparison={periods}
                status={periodsStatus}
                onCompare={comparePeriodsSection}
                onRetry={retryPeriods}
              />
            ) : null}

            {profileStatus === "ready" && profile ? (
              <ChartSection payload={payload} profile={profile} />
            ) : null}

            <InsightsSection
              payload={payload}
              report={insights}
              status={insightsStatus}
              onExplain={() => void requestInsights(payload, periodsOptions ?? undefined)}
              onRetry={() => void requestInsights(payload, periodsOptions ?? undefined)}
            />

            <ChatSection
              answer={chatAnswer}
              status={chatStatus}
              question={chatQuestion}
              onQuestionChange={setChatQuestion}
              onAsk={() => {
                const question = chatQuestion.trim();
                if (question !== "") {
                  askChatSection(question);
                }
              }}
              onRetry={retryChat}
            />

            {isTrimmed ? (
              <Text className={styles.note}>
                Mostrando {table.shownRowCount} de {payload.rowCount} filas y{" "}
                {table.shownColumnCount} de {payload.columnCount} columnas.
              </Text>
            ) : null}

            <div className={styles.tableWrapper}>
              <Table size="extra-small" aria-label="Vista previa de la hoja activa">
                {headerRow ? (
                  <TableHeader>
                    <TableRow>
                      {headerRow.map((cell, columnIndex) => (
                        <TableHeaderCell key={columnIndex}>{cell}</TableHeaderCell>
                      ))}
                    </TableRow>
                  </TableHeader>
                ) : null}
                <TableBody>
                  {bodyRows.map((row, rowIndex) => (
                    <TableRow key={rowIndex}>
                      {row.map((cell, columnIndex) => (
                        <TableCell key={columnIndex}>
                          <TableCellLayout>{cell}</TableCellLayout>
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
