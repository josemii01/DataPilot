/* global globalThis */
import * as React from "react";
import { CHAT_FALLBACK_REASONS } from "../../shared/chat";
import type {
  ChatAnswer,
  ChatFallbackReason,
  ChatQuestionContext,
  ChatTurn,
} from "../../shared/chat";
import type { SheetPayload } from "../../shared/sheetPayload";
import { INSIGHT_SOURCES } from "../../shared/sheetInsights";
import type { Evidence, EvidenceSource, InsightSource } from "../../shared/sheetInsights";
import { EVIDENCE_SOURCES } from "../../shared/sheetInsights";
import type { ChatStatus } from "../components/ChatSection";
import { ChatRequestError } from "../../services/chatRequestError";
import type { ComparePeriodsOptions } from "../../services/comparePeriods";

export type AskQuestionPort = (
  payload: SheetPayload,
  question: string,
  options?: ComparePeriodsOptions,
  context?: ChatQuestionContext
) => Promise<ChatAnswer>;

const ACTIVE_SHEET_STORAGE_KEY = "datapilot.chat.active-sheet";
const TURNS_STORAGE_PREFIX = "datapilot.chat.turns.";
const EVIDENCE_STORAGE_PREFIX = "datapilot.chat.evidence.";

type StoredFigure = {
  id: string;
  label: string;
  value: string;
  source: EvidenceSource;
};

type StoredTurn = {
  question: string;
  answer: {
    question: string;
    answer: string;
    source: InsightSource;
    figures?: StoredFigure[];
    fallbackReason?: ChatFallbackReason | null;
  };
};

type StoredHistory = {
  sheetName: string;
  turns: ChatTurn[];
  previousEvidenceId: string | null;
};

function turnsStorageKey(sheetName: string): string {
  return `${TURNS_STORAGE_PREFIX}${sheetName}`;
}

function evidenceStorageKey(sheetName: string): string {
  return `${EVIDENCE_STORAGE_PREFIX}${sheetName}`;
}

function getSessionStorage() {
  try {
    if (typeof globalThis.sessionStorage === "undefined") return null;
    return globalThis.sessionStorage;
  } catch {
    return null;
  }
}

// Se guardan la pregunta, la respuesta, las cifras del resumen (no la rejilla)
// y el motivo del respaldo; nunca el payload de la hoja.
function toStoredTurn(turn: ChatTurn): StoredTurn {
  const storedAnswer: StoredTurn["answer"] = {
    question: turn.answer.question,
    answer: turn.answer.answer,
    source: turn.answer.source,
  };
  const figures = turn.answer.figures ?? [];
  if (figures.length > 0) {
    storedAnswer.figures = figures.map((figure) => ({
      id: figure.id,
      label: figure.label,
      value: figure.value,
      source: figure.source,
    }));
  }
  if (turn.answer.fallbackReason !== undefined && turn.answer.fallbackReason !== null) {
    storedAnswer.fallbackReason = turn.answer.fallbackReason;
  }
  return {
    question: turn.question,
    answer: storedAnswer,
  };
}

function isInsightSource(value: unknown): value is InsightSource {
  return typeof value === "string" && (INSIGHT_SOURCES as readonly string[]).includes(value);
}

function isChatFallbackReason(value: unknown): value is ChatFallbackReason {
  return typeof value === "string" && (CHAT_FALLBACK_REASONS as readonly string[]).includes(value);
}

function isEvidenceSource(value: unknown): value is EvidenceSource {
  return typeof value === "string" && (EVIDENCE_SOURCES as readonly string[]).includes(value);
}

function isStoredFigure(value: unknown): value is StoredFigure {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.label === "string" &&
    typeof record.value === "string" &&
    isEvidenceSource(record.source)
  );
}

function fromStoredTurn(value: unknown): ChatTurn | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const question = record.question;
  const answer = record.answer;
  if (typeof question !== "string" || typeof answer !== "object" || answer === null) return null;
  const answerRecord = answer as Record<string, unknown>;
  if (
    typeof answerRecord.question !== "string" ||
    typeof answerRecord.answer !== "string" ||
    !isInsightSource(answerRecord.source)
  ) {
    return null;
  }
  const fallbackReason = answerRecord.fallbackReason;
  const storedFigures = answerRecord.figures;
  const figures: Evidence[] = [];
  if (Array.isArray(storedFigures)) {
    for (const item of storedFigures) {
      if (isStoredFigure(item)) {
        figures.push({
          id: item.id,
          label: item.label,
          value: item.value,
          source: item.source,
          number: null,
        });
      }
    }
  }
  const restoredAnswer: ChatAnswer = {
    question: answerRecord.question,
    answer: answerRecord.answer,
    figures,
    source: answerRecord.source,
  };
  // Un motivo futuro que este panel no conoce no descarta el turno: se
  // restaura sin motivo y la etiqueta vuelve a la de la fuente.
  if (isChatFallbackReason(fallbackReason)) {
    restoredAnswer.fallbackReason = fallbackReason;
  }
  return {
    question,
    answer: restoredAnswer,
  };
}

function readHistoryForSheet(sheetName: string): StoredHistory {
  const storage = getSessionStorage();
  if (storage === null) return { sheetName, turns: [], previousEvidenceId: null };
  try {
    const raw = storage.getItem(turnsStorageKey(sheetName));
    if (raw === null) return { sheetName, turns: [], previousEvidenceId: null };
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return { sheetName, turns: [], previousEvidenceId: null };
    }
    const turns: ChatTurn[] = [];
    for (const item of parsed) {
      const turn = fromStoredTurn(item);
      if (turn !== null) turns.push(turn);
    }
    const storedEvidence = storage.getItem(evidenceStorageKey(sheetName));
    const previousEvidenceId =
      turns.length > 0 && storedEvidence !== null && storedEvidence.trim() !== ""
        ? storedEvidence.trim()
        : null;
    return { sheetName, turns, previousEvidenceId };
  } catch {
    return { sheetName, turns: [], previousEvidenceId: null };
  }
}

function readStoredHistory(): StoredHistory | null {
  const storage = getSessionStorage();
  if (storage === null) return null;
  try {
    const sheetName = storage.getItem(ACTIVE_SHEET_STORAGE_KEY);
    if (sheetName === null || sheetName === "") return null;
    const raw = storage.getItem(turnsStorageKey(sheetName));
    if (raw === null) return { sheetName, turns: [], previousEvidenceId: null };
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return { sheetName, turns: [], previousEvidenceId: null };
    }
    const turns: ChatTurn[] = [];
    for (const item of parsed) {
      const turn = fromStoredTurn(item);
      if (turn !== null) turns.push(turn);
    }
    // Solo el identificador de la última evidencia: la rejilla y sus valores
    // nunca se guardan en la sesión.
    const storedEvidence = storage.getItem(evidenceStorageKey(sheetName));
    const previousEvidenceId =
      turns.length > 0 && storedEvidence !== null && storedEvidence.trim() !== ""
        ? storedEvidence.trim()
        : null;
    return { sheetName, turns, previousEvidenceId };
  } catch {
    return null;
  }
}

function writeStoredHistory(
  sheetName: string,
  turns: ChatTurn[],
  previousEvidenceId: string | null
): void {
  const storage = getSessionStorage();
  if (storage === null) return;
  try {
    storage.setItem(ACTIVE_SHEET_STORAGE_KEY, sheetName);
    storage.setItem(turnsStorageKey(sheetName), JSON.stringify(turns.map(toStoredTurn)));
    if (previousEvidenceId !== null && previousEvidenceId !== "") {
      storage.setItem(evidenceStorageKey(sheetName), previousEvidenceId);
    } else {
      storage.removeItem(evidenceStorageKey(sheetName));
    }
  } catch {
    // El host puede denegar el almacenamiento de sesión; el chat sigue en memoria.
  }
}

function removeStoredHistory(sheetName: string): void {
  const storage = getSessionStorage();
  if (storage === null) return;
  try {
    storage.removeItem(turnsStorageKey(sheetName));
    storage.removeItem(evidenceStorageKey(sheetName));
    if (storage.getItem(ACTIVE_SHEET_STORAGE_KEY) === sheetName) {
      storage.removeItem(ACTIVE_SHEET_STORAGE_KEY);
    }
  } catch {
    // El host puede denegar el almacenamiento de sesión; el chat sigue en memoria.
  }
}

export function useChat(askQuestion: AskQuestionPort) {
  const initialRef = React.useRef<StoredHistory | null | undefined>(undefined);
  if (initialRef.current === undefined) {
    initialRef.current = readStoredHistory();
  }
  const storedInitial = initialRef.current ?? null;
  const [turns, setTurns] = React.useState<ChatTurn[]>(() => storedInitial?.turns ?? []);
  const [answer, setAnswer] = React.useState<ChatAnswer | null>(null);
  const [status, setStatus] = React.useState<ChatStatus>("idle");
  const [question, setQuestionState] = React.useState("");
  const [lastQuestion, setLastQuestion] = React.useState("");
  const run = React.useRef(0);
  const activeSheet = React.useRef<string | null>(storedInitial?.sheetName ?? null);
  const askedInPane = React.useRef(false);
  // Evidencia de la última cifra respondida y evidencia elegida al pulsar
  // «Preguntar sobre esto»; se envía como `previousEvidenceId` en la pregunta.
  const previousEvidenceId = React.useRef<string | null>(storedInitial?.previousEvidenceId ?? null);
  const pendingEvidenceId = React.useRef<string | null>(null);

  React.useEffect(() => {
    const sheetName = activeSheet.current;
    if (sheetName === null) return;
    if (turns.length === 0) {
      removeStoredHistory(sheetName);
    } else {
      writeStoredHistory(sheetName, turns, previousEvidenceId.current);
    }
  }, [turns]);

  const setQuestion = React.useCallback((value: string) => {
    pendingEvidenceId.current = null;
    setQuestionState(value);
  }, []);

  const prefill = React.useCallback((value: string, evidenceId?: string | null) => {
    pendingEvidenceId.current = evidenceId ?? null;
    setQuestionState(value);
  }, []);

  // Descarta la respuesta pendiente; la pregunta escrita se conserva para que
  // cambiar la granularidad no vacíe el campo. Al reabrir el panel, la lectura
  // inicial de la hoja llama a clear() antes de mostrarla y no debe borrar el
  // historial restaurado de la sesión ni su última evidencia.
  const clear = React.useCallback(() => {
    run.current += 1;
    setAnswer(null);
    setStatus("idle");
    setLastQuestion("");
    pendingEvidenceId.current = null;
    if (!askedInPane.current) return;
    previousEvidenceId.current = null;
    setTurns([]);
    const sheetName = activeSheet.current;
    if (sheetName !== null) removeStoredHistory(sheetName);
  }, []);

  const ask = React.useCallback(
    async (
      payload: SheetPayload,
      text: string,
      options?: ComparePeriodsOptions,
      context: ChatQuestionContext = {}
    ) => {
      const current = ++run.current;
      askedInPane.current = true;
      if (activeSheet.current !== null && activeSheet.current !== payload.sheetName) {
        removeStoredHistory(activeSheet.current);
        setTurns([]);
        previousEvidenceId.current = null;
      }
      activeSheet.current = payload.sheetName;
      const evidenceForQuestion = pendingEvidenceId.current ?? previousEvidenceId.current;
      pendingEvidenceId.current = null;
      previousEvidenceId.current = evidenceForQuestion;
      const requestContext: ChatQuestionContext = { ...context };
      if (evidenceForQuestion !== null) {
        requestContext.previousEvidenceId = evidenceForQuestion;
      }
      if (payload.truncation !== undefined) {
        requestContext.truncated = true;
      }
      const hasContext = Object.keys(requestContext).length > 0;
      setLastQuestion(text);
      setAnswer(null);
      setStatus("requesting");
      try {
        const next = hasContext
          ? await askQuestion(payload, text, options, requestContext)
          : await askQuestion(payload, text, options);
        if (current !== run.current) return;
        setAnswer(next);
        setTurns((previous) => [...previous, { question: next.question || text, answer: next }]);
        const nextEvidenceId = next.figures?.[0]?.id;
        if (nextEvidenceId !== undefined && nextEvidenceId !== "") {
          previousEvidenceId.current = nextEvidenceId;
        }
        setStatus("ready");
      } catch (error) {
        if (current !== run.current) return;
        if (error instanceof ChatRequestError && error.kind === "invalid-request") {
          setStatus("invalid-request");
        } else if (error instanceof ChatRequestError && error.kind === "stale-summary") {
          setStatus("stale-summary");
        } else {
          setStatus("backend-unreachable");
        }
      }
    },
    [askQuestion]
  );

  const retry = React.useCallback(
    (payload: SheetPayload, options?: ComparePeriodsOptions, context?: ChatQuestionContext) => {
      if (lastQuestion !== "") void ask(payload, lastQuestion, options, context);
    },
    [ask, lastQuestion]
  );

  const syncSheet = React.useCallback((sheetName: string) => {
    if (activeSheet.current === sheetName) return;
    const restored = readHistoryForSheet(sheetName);
    activeSheet.current = sheetName;
    askedInPane.current = false;
    setTurns(restored.turns);
    previousEvidenceId.current = restored.previousEvidenceId;
    setAnswer(null);
    setStatus("idle");
    setLastQuestion("");
    pendingEvidenceId.current = null;
  }, []);

  // Limpia el estado de la petición sin borrar el historial: se usa al
  // reanalizar la hoja, cuando la referencia anterior ha caducado.
  const resetStatus = React.useCallback(() => {
    run.current += 1;
    setStatus("idle");
    setAnswer(null);
    pendingEvidenceId.current = null;
  }, []);

  return React.useMemo(
    () => ({
      answer,
      turns,
      status,
      question,
      setQuestion,
      prefill,
      ask,
      retry,
      clear,
      resetStatus,
      syncSheet,
    }),
    [
      answer,
      turns,
      status,
      question,
      setQuestion,
      prefill,
      ask,
      retry,
      clear,
      resetStatus,
      syncSheet,
    ]
  );
}
