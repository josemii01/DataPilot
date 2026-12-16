import * as React from "react";
import { Badge, Button, Card, makeStyles, Text, tokens } from "@fluentui/react-components";
import { layoutSpacing } from "./layoutSpacing";

export interface StatusCardProps {
  badge: string;
  color?: "danger" | "warning";
  children: React.ReactNode;
  actionLabel?: string;
  onAction?: () => void;
}

const useStyles = makeStyles({
  card: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: layoutSpacing.stack,
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    boxSizing: "border-box",
    padding: `${layoutSpacing.cardInner} 14px`,
  },
  message: {
    color: tokens.colorNeutralForeground2,
    lineHeight: tokens.lineHeightBase300,
  },
});

// Aviso de estado compartido: el mismo texto, color y acciones en todas las
// secciones que muestran un fallo del motor o una petición no válida.
const StatusCard: React.FC<StatusCardProps> = (props: StatusCardProps) => {
  const { badge, color = "danger", children, actionLabel, onAction } = props;
  const styles = useStyles();

  return (
    <Card className={styles.card}>
      <Badge appearance="filled" color={color}>
        {badge}
      </Badge>
      <Text className={styles.message}>{children}</Text>
      {actionLabel !== undefined && onAction !== undefined ? (
        <Button appearance="primary" onClick={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </Card>
  );
};

export default StatusCard;
