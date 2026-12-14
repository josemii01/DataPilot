import { EVIDENCE_SOURCES } from "../shared/sheetInsights";
import type { Evidence, EvidenceSource } from "../shared/sheetInsights";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isEvidenceSource(value: unknown): value is EvidenceSource {
  return typeof value === "string" && EVIDENCE_SOURCES.includes(value as EvidenceSource);
}

export function isEvidence(value: unknown): value is Evidence {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.id === "string" &&
    isEvidenceSource(value.source) &&
    typeof value.label === "string" &&
    typeof value.value === "string" &&
    (value.number === null || typeof value.number === "number")
  );
}
