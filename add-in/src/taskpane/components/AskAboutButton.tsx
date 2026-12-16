import * as React from "react";
import { Button } from "@fluentui/react-components";

export interface AskAboutButtonProps {
  question: string;
  evidenceId?: string;
  onAskAbout?: (question: string, evidenceId?: string) => void;
}

// Acción compartida para preguntar desde una fila de evidencia.
const AskAboutButton: React.FC<AskAboutButtonProps> = (props: AskAboutButtonProps) => {
  const { question, evidenceId, onAskAbout } = props;

  return (
    <Button size="small" onClick={() => onAskAbout?.(question, evidenceId)}>
      Preguntar sobre esto
    </Button>
  );
};

export default AskAboutButton;
