import * as React from "react";
import { Badge, Button, Card, Text } from "@fluentui/react-components";

export interface StatusCardProps {
  badge: string;
  color?: "danger" | "warning";
  children: React.ReactNode;
  actionLabel?: string;
  onAction?: () => void;
}

// Aviso de estado compartido: el mismo texto, color y acciones en todas las
// secciones que muestran un fallo del motor o una petición no válida.
const StatusCard: React.FC<StatusCardProps> = (props: StatusCardProps) => {
  const { badge, color = "danger", children, actionLabel, onAction } = props;

  return (
    <Card>
      <Badge appearance="filled" color={color}>
        {badge}
      </Badge>
      <Text>{children}</Text>
      {actionLabel !== undefined && onAction !== undefined ? (
        <Button appearance="primary" onClick={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </Card>
  );
};

export default StatusCard;
