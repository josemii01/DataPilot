import type { Evidence, InsightSource } from "./sheetInsights";

// Mismo tope que MAX_QUESTION_LENGTH en backend/src/presentation/chat_router.py.
export const MAX_QUESTION_LENGTH = 500;

// La petición lleva la referencia vigente del resumen cacheado, la pregunta y
// el contexto mínimo de conversación; nunca la rejilla ni el payload completo.
export type ChatRequest = {
  summaryReference: string;
  question: string;
  previousEvidenceId?: string;
  truncated?: boolean;
};

export type ChatQuestionContext = {
  summaryReference?: string | null;
  previousEvidenceId?: string | null;
  truncated?: boolean;
};

// Motivos del respaldo cuando la respuesta no es la redacción del modelo.
// Mismo catálogo que FALLBACK_REASON_* en
// backend/src/application/answer_question.py. Cambiar los dos sitios a la vez.
export const CHAT_FALLBACK_REASONS = [
  "sin-cifra-determinista",
  "modelo-no-disponible",
  "redaccion-rechazada",
] as const;
export type ChatFallbackReason = (typeof CHAT_FALLBACK_REASONS)[number];

export type ChatAnswer = {
  question: string;
  answer: string;
  figures: Evidence[];
  source: InsightSource;
  suggestions?: Evidence[];
  fallbackReason?: ChatFallbackReason | null;
};

export type ChatTurn = {
  question: string;
  answer: ChatAnswer;
};
