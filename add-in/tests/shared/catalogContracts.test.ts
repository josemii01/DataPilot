import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { MAX_QUESTION_LENGTH } from "../../src/shared/chat";
import { EVIDENCE_SOURCES, INSIGHT_SOURCES } from "../../src/shared/sheetInsights";
import { PERIOD_GRANULARITIES } from "../../src/shared/sheetPeriods";

// Raíz del repositorio: este fichero vive en add-in/tests/shared/.
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

function backendSource(relative: string): string {
  return readFileSync(join(repoRoot, "backend", ...relative.split("/")), "utf8");
}

// Constante de texto del backend: `NAME = "valor"`.
function backendString(source: string, name: string): string {
  const match = source.match(new RegExp(`^${name}\\s*=\\s*["']([^"']+)["']`, "m"));
  if (!match) {
    throw new Error(`No se encontró ${name} como texto en el backend`);
  }
  return match[1];
}
function backendCatalog(source: string, name: string): string[] {
  const match = source.match(new RegExp(`^${name}\\s*=\\s*\\(([^)]*)\\)`, "m"));
  if (!match) {
    throw new Error(`No se encontró ${name} como tupla en el backend`);
  }
  return match[1]
    .split(",")
    .map((entry) => entry.trim().replace(/^["']|["']$/g, ""))
    .filter((entry) => entry.length > 0);
}

// Constante numérica del backend: `NAME = 500`.
function backendInt(source: string, name: string): number {
  const match = source.match(new RegExp(`^${name}\\s*=\\s*(\\d+)`, "m"));
  if (!match) {
    throw new Error(`No se encontró ${name} como número en el backend`);
  }
  return Number(match[1]);
}

const chatRouter = backendSource("src/presentation/chat_router.py");
const periodComparison = backendSource("src/domain/period_comparison.py");
const insightSummary = backendSource("src/domain/insight_summary.py");

describe("contrato de catálogos duplicados entre add-in y backend", () => {
  it("MAX_QUESTION_LENGTH coincide con el tope del backend", () => {
    expect(MAX_QUESTION_LENGTH).toBe(backendInt(chatRouter, "MAX_QUESTION_LENGTH"));
  });

  it("PERIOD_GRANULARITIES coincide con el catálogo del backend, en el mismo orden", () => {
    expect(PERIOD_GRANULARITIES).toEqual(
      backendCatalog(periodComparison, "PERIOD_GRANULARITIES")
    );
  });

  it("EVIDENCE_SOURCES coincide con el catálogo del backend, en el mismo orden", () => {
    expect(EVIDENCE_SOURCES).toEqual(backendCatalog(insightSummary, "EVIDENCE_SOURCES"));
  });

  it("INSIGHT_SOURCES coincide con las procedencias del backend, en el mismo orden", () => {
    const backendSources = [
      backendString(insightSummary, "SOURCE_MODEL"),
      backendString(insightSummary, "SOURCE_SUMMARY"),
      backendString(insightSummary, "SOURCE_SUMMARY_WITHOUT_FIGURE"),
    ];
    expect(INSIGHT_SOURCES).toEqual(backendSources);
  });

  it("ningún catálogo duplicado tiene valores repetidos", () => {
    expect(new Set(PERIOD_GRANULARITIES).size).toBe(PERIOD_GRANULARITIES.length);
    expect(new Set(EVIDENCE_SOURCES).size).toBe(EVIDENCE_SOURCES.length);
    expect(new Set(INSIGHT_SOURCES).size).toBe(INSIGHT_SOURCES.length);
  });
});
