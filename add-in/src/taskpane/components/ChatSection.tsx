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
import type { ChatAnswer, ChatTurn } from "../../shared/chat";
import type { Evidence } from "../../shared/sheetInsights";

export type ChatStatus =
  "idle" | "requesting" | "ready" | "backend-unreachable" | "invalid-request";

interface ChatSectionProps {
  answer?: ChatAnswer | null;
  turns?: ChatTurn[];
  suggestions?: Evidence[];
  status: ChatStatus;
  question: string;
  disabled?: boolean;
  onQuestionChange: (question: string) => void;
  onAsk: () => void;
  onRetry: () => void;
  onSuggestion?: (question: string) => void;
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
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    boxSizing: "border-box",
  },
  question: {
    display: "flex",
    gap: "8px",
    flexWrap: "wrap",
    alignItems: "stretch",
    width: "100%",
    minWidth: 0,
    boxSizing: "border-box",
    "@media (max-width: 350px)": {
      flexDirection: "column",
    },
  },
  input: {
    flex: "1 1 160px",
    minWidth: 0,
    width: "100%",
  },
  submit: {
    flex: "0 0 auto",
    "@media (max-width: 350px)": {
      width: "100%",
    },
  },
  history: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    width: "100%",
    minWidth: 0,
  },
  turn: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    boxSizing: "border-box",
  },
  turnQuestion: {
    overflowWrap: "anywhere",
    wordBreak: "break-word",
  },
  answer: {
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
  figures: {
    display: "flex",
    flexWrap: "wrap",
    gap: "4px",
    minWidth: 0,
    maxWidth: "100%",
  },
  suggestions: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
  },
  suggestionList: {
    display: "flex",
    flexWrap: "wrap",
    gap: "4px",
    minWidth: 0,
    maxWidth: "100%",
    "@media (max-width: 350px)": {
      flexDirection: "column",
      alignItems: "stretch",
    },
  },
  suggestionButton: {
    maxWidth: "100%",
    height: "auto",
    textAlign: "left",
    whiteSpace: "normal",
    overflowWrap: "anywhere",
    "@media (max-width: 350px)": {
      width: "100%",
    },
  },
  note: {
    color: tokens.colorNeutralForeground3,
    overflowWrap: "anywhere",
    wordBreak: "break-word",
  },
});

function questionForSuggestion(suggestion: Evidence): string {
  return `¿Cuál es el valor de ${suggestion.label}?`;
}

const ChatSection: React.FC<ChatSectionProps> = (props: ChatSectionProps) => {
  const styles = useStyles();
  const {
    answer,
    turns,
    suggestions: suggestionsProp,
    status,
    question,
    disabled = false,
    onQuestionChange,
    onAsk,
    onRetry,
    onSuggestion,
  } = props;

  const history = React.useMemo<ChatTurn[]>(() => {
    if (turns !== undefined) {
      return turns;
    }
    if (status === "ready" && answer != null) {
      return [{ question: answer.question, answer }];
    }
    return [];
  }, [turns, status, answer]);

  const suggestions = React.useMemo<Evidence[]>(() => {
    if (suggestionsProp !== undefined) {
      return suggestionsProp;
    }
    const latest = history[history.length - 1];
    return latest?.answer.suggestions ?? [];
  }, [suggestionsProp, history]);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (disabled) {
      return;
    }
    onAsk();
  };

  const askSuggestion = (suggestion: Evidence) => {
    if (disabled || status === "requesting") {
      return;
    }
    const nextQuestion = questionForSuggestion(suggestion);
    if (onSuggestion !== undefined) {
      onSuggestion(nextQuestion);
      return;
    }
    onQuestionChange(nextQuestion);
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
          className={styles.input}
          value={question}
          maxLength={MAX_QUESTION_LENGTH}
          onChange={(_event, data) => onQuestionChange(data.value)}
          placeholder="¿Cuántas celdas vacías hay?"
          aria-label="Pregunta sobre la hoja"
        />
        <Button
          className={styles.submit}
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

      {history.length > 0 ? (
        <div className={styles.history} aria-label="Historial del chat">
          {history.map((turn, index) => (
            <div key={index} className={styles.turn}>
              <Text weight="semibold" className={styles.turnQuestion}>
                {turn.question}
              </Text>
              <Card className={styles.answer}>
                <Badge appearance="tint" color="brand">
                  {SOURCE_LABELS[turn.answer.source] ?? turn.answer.source}
                </Badge>
                <Text className={styles.turnQuestion}>{turn.answer.answer}</Text>
                {(turn.answer.figures ?? []).length > 0 ? (
                  <div className={styles.figures}>
                    {turn.answer.figures.map((figure) => (
                      <Badge key={figure.id} appearance="tint" color="informative">
                        {figure.label}: {figure.value}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </Card>
            </div>
          ))}
        </div>
      ) : null}

      {suggestions.length > 0 ? (
        <div className={styles.suggestions} aria-label="Sugerencias del chat">
          <Text className={styles.note}>Preguntas sugeridas</Text>
          <div className={styles.suggestionList}>
            {suggestions.map((suggestion) => (
              <Button
                key={suggestion.id}
                className={styles.suggestionButton}
                disabled={disabled || status === "requesting"}
                onClick={() => askSuggestion(suggestion)}
              >
                {suggestion.label}
              </Button>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
};

export default ChatSection;
