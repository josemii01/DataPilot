import * as React from "react";
import StatusCard from "./StatusCard";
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
import type { ChatAnswer, ChatFallbackReason, ChatTurn } from "../../shared/chat";
import type { Evidence } from "../../shared/sheetInsights";
import { layoutSpacing } from "./layoutSpacing";

export type ChatStatus =
  | "idle"
  | "requesting"
  | "ready"
  | "backend-unreachable"
  | "invalid-request"
  | "stale-summary";

interface ChatSectionProps {
  answer?: ChatAnswer | null;
  turns?: ChatTurn[];
  suggestions?: Evidence[];
  columns?: string[];
  status: ChatStatus;
  question: string;
  disabled?: boolean;
  onQuestionChange: (question: string) => void;
  onAsk: () => void;
  onRetry: () => void;
  onReanalyze: () => void;
  onSuggestion?: (question: string) => void;
}

// Métricas habituales que reconoce el selector determinista del motor, además
// de los nombres de columna del perfil disponible.
const HABITUAL_METRICS: string[] = [
  "celdas vacías",
  "filas duplicadas",
  "errores de Excel",
  "tipos incorrectos",
  "categorías inconsistentes",
  "ingresos",
  "media",
  "mediana",
  "valores únicos",
  "anomalías",
];

// Preguntas que el selector determinista del motor puede responder sin depender
// de una respuesta previa: se ofrecen desde que se abre el chat.
const RECOMMENDED_QUESTIONS: string[] = [
  "¿Cuántas celdas vacías hay?",
  "¿Cuántas filas duplicadas hay?",
  "¿Cuántos errores de Excel hay?",
  "¿Cuántas anomalías hay?",
];

const WORD_END = /[A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ]+$/;
const WORD_ANY = /[A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ]/g;

// El motor normaliza estas formas al mismo canónico. Las columnas del perfil
// van primero: si ya cubren el concepto, no se ofrece la métrica equivalente.
const CANONICAL_METRICS: Record<string, string> = {
  facturacion: "facturacion",
  "facturación": "facturacion",
  ingreso: "facturacion",
  ingresos: "facturacion",
  "celdas vacías": "vacio",
  "valores nulos": "vacio",
  "filas duplicadas": "duplicado",
  "filas repetidas": "duplicado",
  "errores de excel": "error",
  fallos: "error",
  "tipos incorrectos": "incorrecto",
  "tipos erróneos": "incorrecto",
  "categorías inconsistentes": "inconsistente",
  incoherencias: "inconsistente",
  inconsistencias: "inconsistente",
};

function autocompleteOptions(columns: string[]): string[] {
  const options: string[] = [];
  const seen = new Set<string>();
  for (const candidate of [...columns, ...HABITUAL_METRICS]) {
    const value = candidate.trim();
    if (value === "") continue;
    const lower = value.toLowerCase();
    const key = CANONICAL_METRICS[lower] ?? lower;
    if (seen.has(key)) continue;
    seen.add(key);
    options.push(value);
  }
  return options;
}

function autocompleteQuery(question: string): string {
  const trimmed = question.trimEnd();
  if (trimmed === "") return "";
  const tokens = trimmed.split(/\s+/);
  const last = tokens[tokens.length - 1] ?? "";
  const word = WORD_END.exec(last);
  if (word !== null) return word[0].toLowerCase();
  return last.replace(WORD_ANY, "").toLowerCase();
}

function completeQuestion(question: string, option: string): string {
  const trimmed = question.trimEnd();
  const word = WORD_END.exec(trimmed);
  const completed =
    word !== null && option.toLowerCase().startsWith(word[0].toLowerCase())
      ? `${trimmed.slice(0, word.index)}${option}`
      : `${trimmed}${option}`;
  return completed.slice(0, MAX_QUESTION_LENGTH);
}

function formatTurnForClipboard(turn: ChatTurn): string {
  const lines = [`Pregunta: ${turn.question}`, `Respuesta: ${turn.answer.answer}`];
  const figures = turn.answer.figures ?? [];
  if (figures.length > 0) {
    lines.push("Cifras:");
    for (const figure of figures) {
      lines.push(`- ${figure.label}: ${figure.value}`);
    }
  }
  if (shouldShowSourceBadge(turn.answer)) {
    lines.push(`Fuente: ${turnLabel(turn.answer)} (${turn.answer.source})`);
  }
  return lines.join("\n");
}

function shouldShowSourceBadge(answer: ChatAnswer): boolean {
  const reason = answer.fallbackReason;
  if (
    answer.source === "resumen-calculado" &&
    (reason === undefined || reason === null)
  ) {
    return false;
  }
  return true;
}

const SOURCE_LABELS: Record<string, string> = {
  "modelo-local": "Explicado por el modelo local",
  "resumen-calculado": "Cifra calculada por el motor",
  "resumen-sin-cifra": "Sin cifra para esta pregunta",
};

const FALLBACK_REASON_LABELS: Record<ChatFallbackReason, string> = {
  "sin-cifra-determinista": "Sin cifra para esta pregunta",
  "modelo-no-disponible": "Respaldo del resumen: modelo local no disponible",
  "redaccion-rechazada": "Respaldo del resumen: redacción del modelo rechazada",
};

function turnLabel(answer: ChatAnswer): string {
  const reason = answer.fallbackReason;
  if (reason !== undefined && reason !== null) {
    return FALLBACK_REASON_LABELS[reason] ?? SOURCE_LABELS[answer.source] ?? answer.source;
  }
  return SOURCE_LABELS[answer.source] ?? answer.source;
}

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
  question: {
    display: "flex",
    gap: layoutSpacing.inline,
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
  shell: {
    display: "flex",
    flexDirection: "column",
    gap: layoutSpacing.stack,
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    boxSizing: "border-box",
    padding: `${layoutSpacing.cardInner} 14px`,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: "12px",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  history: {
    display: "flex",
    flexDirection: "column",
    gap: layoutSpacing.stack,
    width: "100%",
    minWidth: 0,
    maxHeight: "320px",
    overflowY: "auto",
    paddingRight: "4px",
  },
  composer: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    width: "100%",
    minWidth: 0,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
    paddingTop: layoutSpacing.stack,
    marginTop: layoutSpacing.stackTight,
  },
  turn: {
    display: "flex",
    flexDirection: "column",
    gap: layoutSpacing.stackTight,
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    boxSizing: "border-box",
  },
  turnQuestion: {
    overflowWrap: "anywhere",
    wordBreak: "break-word",
  },
  userBubble: {
    alignSelf: "flex-end",
    maxWidth: "85%",
    padding: "8px 12px",
    borderRadius: "12px 12px 4px 12px",
    backgroundColor: tokens.colorBrandBackground,
    color: tokens.colorNeutralForegroundInverted,
    overflowWrap: "anywhere",
    wordBreak: "break-word",
  },
  answer: {
    display: "flex",
    flexDirection: "column",
    gap: layoutSpacing.stackTight,
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    boxSizing: "border-box",
    overflowWrap: "anywhere",
    wordBreak: "break-word",
    borderRadius: "12px 12px 12px 4px",
    backgroundColor: tokens.colorNeutralBackground3,
    padding: "10px 12px",
  },
  suggestions: {
    display: "flex",
    flexDirection: "column",
    gap: layoutSpacing.stackTight,
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
  },
  suggestionList: {
    display: "flex",
    flexWrap: "wrap",
    gap: layoutSpacing.stackTight,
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
  autocomplete: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
  },
  turnActions: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "8px",
    minWidth: 0,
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
    columns = [],
    status,
    question,
    disabled = false,
    onQuestionChange,
    onAsk,
    onRetry,
    onReanalyze,
    onSuggestion,
  } = props;
  const [copyErrorTurn, setCopyErrorTurn] = React.useState<number | null>(null);
  const [copiedTurn, setCopiedTurn] = React.useState<number | null>(null);
  const historyRef = React.useRef<HTMLDivElement>(null);

  const history = React.useMemo<ChatTurn[]>(() => {
    if (turns !== undefined) {
      return turns;
    }
    if (status === "ready" && answer != null) {
      return [{ question: answer.question, answer }];
    }
    return [];
  }, [turns, status, answer]);

  // El historial crece hacia abajo: al llegar un turno nuevo se baja al final
  // y los anteriores van subiendo fuera del área visible.
  React.useEffect(() => {
    const node = historyRef.current;
    if (node !== null) node.scrollTop = node.scrollHeight;
  }, [history.length, status]);

  const suggestions = React.useMemo<Evidence[]>(() => {
    if (suggestionsProp !== undefined) {
      return suggestionsProp;
    }
    const latest = history[history.length - 1];
    return latest?.answer.suggestions ?? [];
  }, [suggestionsProp, history]);

  const options = React.useMemo<string[]>(() => autocompleteOptions(columns), [columns]);
  const query = autocompleteQuery(question);
  const matchingOptions = React.useMemo<string[]>(
    () =>
      query === ""
        ? []
        : options.filter((option) => option.toLowerCase().startsWith(query)),
    [options, query]
  );

  const changeQuestion = (value: string) => {
    onQuestionChange(value.slice(0, MAX_QUESTION_LENGTH));
  };

  const applyAutocomplete = (option: string) => {
    if (disabled) {
      return;
    }
    changeQuestion(completeQuestion(question, option));
  };

  const copyTurn = async (turn: ChatTurn, index: number) => {
    setCopyErrorTurn(null);
    setCopiedTurn(null);
    try {
      const clipboard = typeof navigator === "undefined" ? undefined : navigator.clipboard;
      if (clipboard === undefined || typeof clipboard.writeText !== "function") {
        throw new Error("El portapapeles no está disponible");
      }
      await clipboard.writeText(formatTurnForClipboard(turn));
      setCopiedTurn(index);
    } catch {
      setCopyErrorTurn(index);
    }
  };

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

  const askRecommendedQuestion = (nextQuestion: string) => {
    if (disabled || status === "requesting") {
      return;
    }
    if (onSuggestion !== undefined) {
      onSuggestion(nextQuestion);
      return;
    }
    onQuestionChange(nextQuestion);
    onAsk();
  };

  // Se detiene la propagación para que Office WebView no reenvíe el menú al
  // host (Excel), pero no se cancela: el menú del navegador sigue disponible
  // para copiar o inspeccionar.
  const keepFocusInPane = (event: React.MouseEvent) => {
    event.stopPropagation();
  };

  return (
    <section
      className={styles.root}
      aria-label="Chat sobre el resumen calculado"
      onContextMenu={keepFocusInPane}
    >
      <Text weight="semibold">Pregunta sobre la hoja</Text>
      <Text className={styles.note}>
        Las cifras salen del resumen calculado; el modelo solo las explica.
      </Text>


      <div className={styles.shell} onContextMenu={keepFocusInPane}>
        <div
          className={styles.history}
          ref={historyRef}
          aria-label="Historial del chat"
          onContextMenu={keepFocusInPane}
        >
      {status === "requesting" ? <Spinner label="Consultando el resumen" /> : null}

      {status === "backend-unreachable" ? (
        <StatusCard badge="Motor local no disponible" actionLabel="Reintentar" onAction={onRetry}>
          El motor local no responde. Vuelve a intentarlo cuando esté arrancado.
        </StatusCard>
      ) : null}

      {status === "invalid-request" ? (
        <StatusCard badge="Pregunta no válida" color="warning">
          El motor ha rechazado la pregunta. Revísala y vuelve a preguntar; el motor está
          arrancado.
        </StatusCard>
      ) : null}

      {status === "stale-summary" ? (
        <StatusCard
          badge="Resumen caducado"
          color="warning"
          actionLabel="Analizar de nuevo"
          onAction={onReanalyze}
        >
          El resumen ya no está en el motor; vuelve a analizar la hoja para obtener una
          referencia nueva.
        </StatusCard>
      ) : null}

      {history.length > 0 ? (
        <React.Fragment>
          {history.map((turn, index) => (
            <div key={index} className={styles.turn}>
              <div className={styles.userBubble}>
                <Text className={styles.turnQuestion}>{turn.question}</Text>
              </div>
              <Card className={styles.answer}>
                {shouldShowSourceBadge(turn.answer) ? (
                  <Badge appearance="tint" color="brand">
                    {turnLabel(turn.answer)}
                  </Badge>
                ) : null}
                <Text className={styles.turnQuestion}>{turn.answer.answer}</Text>
                <div className={styles.turnActions}>
                  <Button size="small" onClick={() => void copyTurn(turn, index)}>
                    Copiar
                  </Button>
                  {copiedTurn === index ? (
                    <Text className={styles.note} role="status">
                      Turno copiado.
                    </Text>
                  ) : null}
                </div>
                {copyErrorTurn === index ? (
                  <Text className={styles.note} role="alert">
                    No se pudo copiar el turno: el portapapeles no está disponible o rechazó la
                    escritura.
                  </Text>
                ) : null}
              </Card>
            </div>
          ))}
        </React.Fragment>
      ) : null}

        </div>
        <div className={styles.composer}>
      {matchingOptions.length > 0 ? (
        <div className={styles.autocomplete} aria-label="Sugerencias de autocompletado">
          <div className={styles.suggestionList}>
            {matchingOptions.map((option) => (
              <Button
                key={option}
                size="small"
                className={styles.suggestionButton}
                disabled={disabled}
                onClick={() => applyAutocomplete(option)}
              >
                {option}
              </Button>
            ))}
          </div>
        </div>
      ) : null}

      <form className={styles.question} onSubmit={submit}>
        <Input
          className={styles.input}
          value={question}
          maxLength={MAX_QUESTION_LENGTH}
          onChange={(_event, data) => changeQuestion(data.value)}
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
        </div>
      </div>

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
      ) : (
        <div className={styles.suggestions} aria-label="Preguntas recomendadas">
          <Text className={styles.note}>Preguntas recomendadas</Text>
          <div className={styles.suggestionList}>
            {RECOMMENDED_QUESTIONS.map((text) => (
              <Button
                key={text}
                className={styles.suggestionButton}
                disabled={disabled || status === "requesting"}
                onClick={() => askRecommendedQuestion(text)}
              >
                {text}
              </Button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};

export default ChatSection;
