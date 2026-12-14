import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Raíz del add-in: este fichero vive en add-in/tests/.
const addInRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function readJson(name: string): unknown {
  return JSON.parse(readFileSync(join(addInRoot, name), "utf8"));
}

interface PackageJson {
  scripts: Record<string, string>;
  browserslist?: string[];
}

interface TsConfig {
  compilerOptions: { strict?: boolean };
}

describe("scaffold del add-in", () => {
  it("el repositorio no tiene manifest.json y conserva manifest.xml", () => {
    expect(existsSync(join(addInRoot, "manifest.json"))).toBe(false);
    expect(existsSync(join(addInRoot, "manifest.xml"))).toBe(true);
  });

  it('browserslist sin "ie 11", script test presente, strict true', () => {
    const pkg = readJson("package.json") as PackageJson;
    expect(Array.isArray(pkg.browserslist)).toBe(true);
    expect(pkg.browserslist?.some((entry) => entry.includes("ie 11"))).toBe(false);
    expect(pkg.scripts).toHaveProperty("test");
    expect(pkg.scripts.test).toContain("vitest");

    const tsconfig = readJson("tsconfig.json") as TsConfig;
    expect(tsconfig.compilerOptions.strict).toBe(true);
  });
});
