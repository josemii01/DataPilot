import * as React from "react";
import DataTable from "./DataTable";
import StatusCard from "./StatusCard";
import AskAboutButton from "./AskAboutButton";
import { capNotice, MAX_ISSUES_SHOWN } from "./listLimits";
import { Badge, makeStyles, Spinner, Text, tokens } from "@fluentui/react-components";
import type { SheetPayload } from "../../shared/sheetPayload";
import type { Anomaly, AnomalyMethod, SheetAnomalies } from "../../shared/sheetAnomalies";
import { formatNumber } from "./formatNumber";
import { layoutSpacing } from "./layoutSpacing";

export type AnomaliesStatus =
  | "idle"
  | "requesting"
  | "ready"
  | "backend-unreachable"
  | "invalid-request";


interface AnomaliesSectionProps {
  payload: SheetPayload;
  anomalies: SheetAnomalies | null;
  status: AnomaliesStatus;
  /** Evita duplicar el aviso global del análisis agrupado en /analyze. */
  suppressAnalyzeFailure?: boolean;
  onRetry: () => void;
  onAskAbout?: (question: string, evidenceId?: string) => void;
}

const ANOMALY_METHOD_LABELS: Record<AnomalyMethod, string> = {
  iqr: "IQR",
  "z-score": "Z-Score",
  "modified-z-score": "Modified Z-Score",
  "moving-average": "Media móvil",
};

const ANOMALY_METHOD_COLORS: Record<
  AnomalyMethod,
  "brand" | "danger" | "important" | "informative" | "warning"
> = {
  iqr: "brand",
  "z-score": "informative",
  "modified-z-score": "important",
  "moving-average": "warning",
};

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
  note: {
    color: tokens.colorNeutralForeground3,
    overflowWrap: "anywhere",
    wordBreak: "break-word",
  },
});

function questionForAnomaly(anomaly: Anomaly): string {
  const method = ANOMALY_METHOD_LABELS[anomaly.method];
  const column = anomaly.column === "" ? "" : ` en la columna ${anomaly.column}`;
  return `¿Cuántas anomalías por ${method} hay${column}?`;
}

function evidenceIdForAnomaly(anomaly: Anomaly): string {
  if (anomaly.column === "") {
    return `anomalies.method.${anomaly.method}`;
  }
  return `anomalies.method.${anomaly.method}.column-${anomaly.columnIndex}`;
}

const AnomaliesSection: React.FC<AnomaliesSectionProps> = (props: AnomaliesSectionProps) => {
  const styles = useStyles();
  const { payload, anomalies, status, onRetry, suppressAnalyzeFailure = false } = props;
  const { onAskAbout } = props;

  return (
    <section className={styles.root} aria-label="Anomalías potenciales de la hoja activa">
      <Text weight="semibold">Anomalías potenciales</Text>

      {status === "requesting" ? <Spinner label="Buscando anomalías" /> : null}

      {status === "backend-unreachable" && !suppressAnalyzeFailure ? (
        <StatusCard badge="Motor local no disponible" actionLabel="Reintentar" onAction={onRetry}>
          El motor local no responde en {payload.sheetName}. La detección de anomalías no está
          disponible; la lectura, la tabla, el perfil, la calidad, los gráficos y los periodos
          siguen disponibles.
        </StatusCard>
      ) : null}

      {status === "invalid-request" && !suppressAnalyzeFailure ? (
        <StatusCard badge="Petición no válida" color="warning">
          El motor ha rechazado la petición; revisa la hoja y vuelve a intentarlo.
        </StatusCard>
      ) : null}

      {status === "ready" && anomalies !== null ? (
        anomalies.anomalies.length === 0 ? (
          <Text className={styles.note}>La hoja no tiene anomalías potenciales.</Text>
        ) : (
          <>
            <DataTable
              label="Anomalías potenciales de la hoja"
              headers={["Método", "Columna", "Fila", "Valor", "Desviación", "Motivo", "Acción"]}
              rows={anomalies.anomalies.slice(0, MAX_ISSUES_SHOWN).map((anomaly: Anomaly) => [
                <Badge key="metodo" appearance="tint" color={ANOMALY_METHOD_COLORS[anomaly.method]}>
                  {ANOMALY_METHOD_LABELS[anomaly.method]}
                </Badge>,
                anomaly.column === "" ? "—" : anomaly.column,
                anomaly.row,
                formatNumber(anomaly.value),
                formatNumber(anomaly.deviation),
                anomaly.reason,
                <AskAboutButton
                  key="accion"
                  question={questionForAnomaly(anomaly)}
                  evidenceId={evidenceIdForAnomaly(anomaly)}
                  onAskAbout={onAskAbout}
                />,
              ])}
            />
            {anomalies.anomalyCount > MAX_ISSUES_SHOWN ? (
              <Text className={styles.note}>{capNotice(anomalies.anomalyCount)}</Text>
            ) : null}
          </>
        )
      ) : null}
    </section>
  );
};

export default AnomaliesSection;
