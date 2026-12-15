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

export type ChatAnswer = {
  question: string;
  answer: string;
  figures: Evidence[];
  source: InsightSource;
  suggestions?: Evidence[];
};

export type ChatTurn = {
  question: string;
  answer: ChatAnswer;
};
