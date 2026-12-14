import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PERIOD_COMPARISON_KINDS, PERIOD_GRANULARITIES } from "../../src/shared/sheetPeriods";

// Raíz del repositorio: este fichero vive en add-in/src/shared/.
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

// Catálogo como tupla de texto del dominio del backend: `NAME = ("a", "b")`.
function backendCatalog(name: string): string[] {
  const file = join(repoRoot, "backend", "src", "domain", "period_comparison.py");
  const source = readFileSync(file, "utf8");
  const match = source.match(new RegExp(`^${name}\\s*=\\s*\\(([^)]*)\\)`, "m"));
  if (!match) {
    throw new Error(`No se encontró ${name} en backend/src/domain/period_comparison.py`);
  }
  return match[1]
    .split(",")
    .map((entry) => entry.trim().replace(/^["']|["']$/g, ""))
    .filter((entry) => entry.length > 0);
}

describe("catálogos espejo de periodos", () => {
  it("PERIOD_GRANULARITIES coincide con el catálogo del backend, en el mismo orden", () => {
    expect(PERIOD_GRANULARITIES).toEqual(backendCatalog("PERIOD_GRANULARITIES"));
  });

  it("PERIOD_COMPARISON_KINDS coincide con el catálogo del backend, en el mismo orden", () => {
    expect(PERIOD_COMPARISON_KINDS).toEqual(backendCatalog("PERIOD_COMPARISON_KINDS"));
  });

  it("los catálogos no se repiten", () => {
    expect(new Set(PERIOD_GRANULARITIES).size).toBe(PERIOD_GRANULARITIES.length);
    expect(new Set(PERIOD_COMPARISON_KINDS).size).toBe(PERIOD_COMPARISON_KINDS.length);
  });
});
