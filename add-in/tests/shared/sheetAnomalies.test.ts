import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ANOMALY_METHODS } from "../../src/shared/sheetAnomalies";

// Raíz del repositorio: este fichero vive en add-in/src/shared/.
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

// Catálogo como tupla de texto del dominio del backend: `NAME = ("a", "b")`.
function backendCatalog(name: string): string[] {
  const file = join(repoRoot, "backend", "src", "domain", "anomaly_rules.py");
  const source = readFileSync(file, "utf8");
  const match = source.match(new RegExp(`^${name}\\s*=\\s*\\(([^)]*)\\)`, "m"));
  if (!match) {
    throw new Error(`No se encontró ${name} en backend/src/domain/anomaly_rules.py`);
  }
  return match[1]
    .split(",")
    .map((entry) => entry.trim().replace(/^["']|["']$/g, ""))
    .filter((entry) => entry.length > 0);
}

describe("catálogo espejo de anomalías", () => {
  it("ANOMALY_METHODS coincide con el catálogo del backend, en el mismo orden", () => {
    expect(ANOMALY_METHODS).toEqual(backendCatalog("ANOMALY_METHODS"));
  });

  it("los catálogos no se repiten", () => {
    expect(new Set(ANOMALY_METHODS).size).toBe(ANOMALY_METHODS.length);
    const backendMethods = backendCatalog("ANOMALY_METHODS");
    expect(new Set(backendMethods).size).toBe(backendMethods.length);
  });
});
