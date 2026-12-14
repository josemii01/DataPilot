import * as React from "react";
import type { ChatAnswer } from "../../shared/chat";
import type { SheetPayload } from "../../shared/sheetPayload";
import type { ChatStatus } from "../components/ChatSection";
import { ChatRequestError } from "../../services/chatRequestError";
import type { ComparePeriodsOptions } from "../../services/comparePeriods";

export type AskQuestionPort = (
  payload: SheetPayload,
  question: string,
  options?: ComparePeriodsOptions
) => Promise<ChatAnswer>;

export function useChat(askQuestion: AskQuestionPort) {
  const [answer, setAnswer] = React.useState<ChatAnswer | null>(null);
  const [status, setStatus] = React.useState<ChatStatus>("idle");
  const [question, setQuestion] = React.useState("");
  const [lastQuestion, setLastQuestion] = React.useState("");
  const run = React.useRef(0);

  // Descarta la respuesta pendiente; la pregunta escrita se conserva para que
  // cambiar la granularidad no vacíe el campo.
  const clear = React.useCallback(() => {
    run.current += 1;
    setAnswer(null);
    setStatus("idle");
    setLastQuestion("");
  }, []);

  const ask = React.useCallback(
    async (payload: SheetPayload, text: string, options?: ComparePeriodsOptions) => {
      const current = ++run.current;
      setLastQuestion(text);
      setAnswer(null);
      setStatus("requesting");
      try {
        const next = await askQuestion(payload, text, options);
        if (current !== run.current) return;
        setAnswer(next);
        setStatus("ready");
      } catch (error) {
        if (current !== run.current) return;
        setStatus(
          error instanceof ChatRequestError && error.kind === "invalid-request"
            ? "invalid-request"
            : "backend-unreachable"
        );
      }
    },
    [askQuestion]
  );

  const retry = React.useCallback(
    (payload: SheetPayload, options?: ComparePeriodsOptions) => {
      if (lastQuestion !== "") void ask(payload, lastQuestion, options);
    },
    [ask, lastQuestion]
  );

  return React.useMemo(
    () => ({ answer, status, question, setQuestion, ask, retry, clear }),
    [answer, status, question, ask, retry, clear]
  );
}
