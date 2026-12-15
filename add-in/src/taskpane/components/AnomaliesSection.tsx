import * as React from "react";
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
import type { Anomaly, AnomalyMethod, SheetAnomalies } from "../../shared/sheetAnomalies";
import { formatNumber } from "./formatNumber";

export type AnomaliesStatus =
  | "idle"
  | "requesting"
  | "ready"
  | "backend-unreachable"
  | "invalid-request";

export const MAX_ISSUES_SHOWN = 100;

interface AnomaliesSectionProps {
  payload: SheetPayload;
  anomalies: SheetAnomalies | null;
  status: AnomaliesStatus;
  onRetry: () => void;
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
    gap: "8px",
  },
  note: {
    color: tokens.colorNeutralForeground3,
  },
  tableWrapper: {
    overflowX: "auto",
  },
});

const AnomaliesSection: React.FC<AnomaliesSectionProps> = (props: AnomaliesSectionProps) => {
  const styles = useStyles();
  const { payload, anomalies, status, onRetry } = props;

  return (
    <section className={styles.root} aria-label="Anomalías potenciales de la hoja activa">
      <Text weight="semibold">Anomalías potenciales</Text>

      {status === "requesting" ? <Spinner label="Buscando anomalías" /> : null}

      {status === "backend-unreachable" ? (
        <Card>
          <Badge appearance="filled" color="danger">
            Motor local no disponible
          </Badge>
          <Text>
            El motor local no responde en {payload.sheetName}. La detección de anomalías no está
            disponible; la lectura, la tabla, el perfil, la calidad, los gráficos y los periodos
            siguen disponibles.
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

      {status === "ready" && anomalies !== null ? (
        anomalies.anomalies.length === 0 ? (
          <Text className={styles.note}>La hoja no tiene anomalías potenciales.</Text>
        ) : (
          <>
            <div className={styles.tableWrapper}>
              <Table size="extra-small" aria-label="Anomalías potenciales de la hoja">
                <TableHeader>
                  <TableRow>
                    <TableHeaderCell>Método</TableHeaderCell>
                    <TableHeaderCell>Columna</TableHeaderCell>
                    <TableHeaderCell>Fila</TableHeaderCell>
                    <TableHeaderCell>Valor</TableHeaderCell>
                    <TableHeaderCell>Desviación</TableHeaderCell>
                    <TableHeaderCell>Motivo</TableHeaderCell>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {anomalies.anomalies
                    .slice(0, MAX_ISSUES_SHOWN)
                    .map((anomaly: Anomaly, anomalyIndex) => (
                      <TableRow key={anomalyIndex}>
                        <TableCell>
                          <Badge appearance="tint" color={ANOMALY_METHOD_COLORS[anomaly.method]}>
                            {ANOMALY_METHOD_LABELS[anomaly.method]}
                          </Badge>
                        </TableCell>
                        <TableCellLayout>
                          {anomaly.column === "" ? "—" : anomaly.column}
                        </TableCellLayout>
                        <TableCellLayout>{anomaly.row}</TableCellLayout>
                        <TableCellLayout>{formatNumber(anomaly.value)}</TableCellLayout>
                        <TableCellLayout>{formatNumber(anomaly.deviation)}</TableCellLayout>
                        <TableCellLayout>{anomaly.reason}</TableCellLayout>
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
            </div>
            {anomalies.anomalies.length > MAX_ISSUES_SHOWN ? (
              <Text className={styles.note}>
                y {formatNumber(anomalies.anomalies.length - MAX_ISSUES_SHOWN)} más
              </Text>
            ) : null}
          </>
        )
      ) : null}
    </section>
  );
};

export default AnomaliesSection;
