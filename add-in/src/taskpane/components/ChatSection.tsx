import * as React from "react";
import {
  Badge,
  Button,
  Card,
  Input,
  makeStyles,
  Spinner,
  Text,
  tokens,
} from "@fluentui/react-components";
import { MAX_QUESTION_LENGTH } from "../../shared/chat";
import type { ChatAnswer } from "../../shared/chat";

export type ChatStatus =
  "idle" | "requesting" | "ready" | "backend-unreachable" | "invalid-request";

interface ChatSectionProps {
  answer: ChatAnswer | null;
  status: ChatStatus;
  question: string;
  disabled?: boolean;
  onQuestionChange: (question: string) => void;
  onAsk: () => void;
  onRetry: () => void;
}

const SOURCE_LABELS: Record<string, string> = {
  "modelo-local": "Explicado por el modelo local",
  "resumen-calculado": "Cifra calculada por el motor",
  "resumen-sin-cifra": "Respuesta sin cifra determinista",
};

const useStyles = makeStyles({
  root: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
  },
  question: {
    display: "flex",
    gap: "8px",
    flexWrap: "wrap",
  },
  answer: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
  },
  figures: {
    display: "flex",
    flexWrap: "wrap",
    gap: "4px",
  },
  note: {
    color: tokens.colorNeutralForeground3,
  },
});

const ChatSection: React.FC<ChatSectionProps> = (props: ChatSectionProps) => {
  const styles = useStyles();
  const { answer, status, question, disabled = false, onQuestionChange, onAsk, onRetry } = props;

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (disabled) {
      return;
    }
    onAsk();
  };

  return (
    <section className={styles.root} aria-label="Chat sobre el resumen calculado">
      <Text weight="semibold">Pregunta sobre la hoja</Text>
      <Text className={styles.note}>
        Las cifras salen del resumen calculado; el modelo solo las explica.
      </Text>

      <form className={styles.question} onSubmit={submit}>
        <Input
          value={question}
          maxLength={MAX_QUESTION_LENGTH}
          onChange={(_event, data) => onQuestionChange(data.value)}
          placeholder="¿Cuántas celdas vacías hay?"
          aria-label="Pregunta sobre la hoja"
        />
        <Button
          type="submit"
          appearance="primary"
          disabled={question.trim() === "" || status === "requesting" || disabled}
        >
          Preguntar
        </Button>
      </form>

      {status === "requesting" ? <Spinner label="Consultando el resumen" /> : null}

      {status === "backend-unreachable" ? (
        <Card>
          <Badge appearance="filled" color="danger">
            Motor local no disponible
          </Badge>
          <Text>El motor local no responde. Vuelve a intentarlo cuando esté arrancado.</Text>
          <Button appearance="primary" onClick={onRetry}>
            Reintentar
          </Button>
        </Card>
      ) : null}

      {status === "invalid-request" ? (
        <Card>
          <Badge appearance="filled" color="warning">
            Pregunta no válida
          </Badge>
          <Text>
            El motor ha rechazado la pregunta. Revísala y vuelve a preguntar; el motor está
            arrancado.
          </Text>
        </Card>
      ) : null}

      {status === "ready" && answer !== null ? (
        <Card className={styles.answer}>
          <Badge appearance="tint" color="brand">
            {SOURCE_LABELS[answer.source] ?? answer.source}
          </Badge>
          <Text>{answer.answer}</Text>
          {answer.figures.length > 0 ? (
            <div className={styles.figures}>
              {answer.figures.map((figure) => (
                <Badge key={figure.id} appearance="tint" color="informative">
                  {figure.label}: {figure.value}
                </Badge>
              ))}
            </div>
          ) : null}
        </Card>
      ) : null}
    </section>
  );
};

export default ChatSection;
