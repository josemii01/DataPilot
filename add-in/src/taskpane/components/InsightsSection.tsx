import * as React from "react";
import StatusCard from "./StatusCard";
import { Badge, Button, Card, makeStyles, Spinner, Text, tokens } from "@fluentui/react-components";
import type { SheetPayload } from "../../shared/sheetPayload";
import type { InsightsReport } from "../../shared/sheetInsights";
import { layoutSpacing } from "./layoutSpacing";

export type InsightsStatus =
  | "idle"
  | "requesting"
  | "ready"
  | "backend-unreachable"
  | "invalid-request"
  | "stale-summary";

interface InsightsSectionProps {
  payload: SheetPayload;
  report: InsightsReport | null;
  status: InsightsStatus;
  disabled?: boolean;
  onExplain: () => void;
  onRetry: () => void;
  onReanalyze: () => void;
}

const SOURCE_LABELS: Record<string, string> = {
  "modelo-local": "Explicado por el modelo local",
  "resumen-calculado": "Redactado desde el resumen calculado",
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
  heading: {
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
  insightList: {
    display: "flex",
    flexDirection: "column",
    gap: layoutSpacing.stack,
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
  },
  insight: {
    display: "flex",
    flexDirection: "column",
    gap: layoutSpacing.stackTight,
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    boxSizing: "border-box",
    padding: `${layoutSpacing.cardInner} 14px`,
    overflowWrap: "anywhere",
    wordBreak: "break-word",
  },
  evidence: {
    display: "flex",
    flexWrap: "wrap",
    gap: layoutSpacing.stackTight,
    minWidth: 0,
    maxWidth: "100%",
  },
  note: {
    color: tokens.colorNeutralForeground3,
    overflowWrap: "anywhere",
    wordBreak: "break-word",
  },
});

const InsightsSection: React.FC<InsightsSectionProps> = (props: InsightsSectionProps) => {
  const styles = useStyles();
  const { payload, report, status, disabled, onExplain, onRetry, onReanalyze } = props;
  const evidenceById = React.useMemo(
    () => new Map((report?.evidence ?? []).map((item) => [item.id, item])),
    [report]
  );

  return (
    <section className={styles.root} aria-label="Insights de la hoja activa">
      <div className={styles.heading}>
        <Text weight="semibold">Insights con evidencias</Text>
        <Button onClick={onExplain} disabled={status === "requesting" || disabled}>
          Explicar resultados
        </Button>
      </div>

      {status === "requesting" ? <Spinner label="Explicando los resultados" /> : null}

      {status === "backend-unreachable" ? (
        <StatusCard badge="Motor local no disponible" actionLabel="Reintentar" onAction={onRetry}>
          El motor local no responde en {payload.sheetName}. La explicación no está disponible; la
          lectura y los análisis siguen disponibles.
        </StatusCard>
      ) : null}

      {status === "stale-summary" ? (
        <StatusCard
          badge="Resumen caducado"
          color="warning"
          actionLabel="Analizar de nuevo"
          onAction={onReanalyze}
        >
          El resumen ya no está en el motor; vuelve a analizar la hoja para obtener una referencia
          nueva.
        </StatusCard>
      ) : null}

      {status === "invalid-request" ? (
        <StatusCard badge="Petición no válida" color="warning">
          El motor ha rechazado la petición; vuelve a intentarlo tras revisar la hoja.
        </StatusCard>
      ) : null}

      {status === "ready" && report !== null ? (
        <>
          <Badge appearance="tint" color="brand">
            {SOURCE_LABELS[report.source] ?? report.source}
          </Badge>
          {report.insights.length === 0 ? (
            <Text className={styles.note}>El resumen calculado no tiene conclusiones.</Text>
          ) : (
            <div className={styles.insightList}>
              {report.insights.map((insight, index) => (
                <Card key={index} className={styles.insight}>
                  <Text>{insight.text}</Text>
                  <div className={styles.evidence}>
                    {insight.evidenceIds.map((id) => {
                      const evidence = evidenceById.get(id);
                      return (
                        <Badge key={id} appearance="tint" color="informative">
                          {evidence ? `${evidence.label}: ${evidence.value}` : id}
                        </Badge>
                      );
                    })}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      ) : null}
    </section>
  );
};

export default InsightsSection;
