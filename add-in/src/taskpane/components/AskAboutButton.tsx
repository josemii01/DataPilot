import * as React from "react";
import { Button, makeStyles, tokens } from "@fluentui/react-components";

export const ASK_ABOUT_BUTTON_LABEL = "Preguntar";

export interface AskAboutButtonProps {
  question: string;
  evidenceId?: string;
  onAskAbout?: (question: string, evidenceId?: string) => void;
}

const useStyles = makeStyles({
  button: {
    minHeight: "24px",
    minWidth: "unset",
    padding: "2px 8px",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
});

// Acción compartida para preguntar desde una fila de evidencia.
const AskAboutButton: React.FC<AskAboutButtonProps> = (props: AskAboutButtonProps) => {
  const { question, evidenceId, onAskAbout } = props;
  const styles = useStyles();

  return (
    <Button
      size="small"
      className={styles.button}
      title="Preguntar sobre esto en el chat"
      onClick={() => onAskAbout?.(question, evidenceId)}
    >
      {ASK_ABOUT_BUTTON_LABEL}
    </Button>
  );
};

export default AskAboutButton;
