import { afterEach, describe, expect, it } from "vitest";
import { loadThemeMode, saveThemeMode, toggleThemeMode } from "../../src/taskpane/themeMode";

const STORAGE_KEY = "datapilot-theme-mode";

afterEach(() => {
  localStorage.removeItem(STORAGE_KEY);
});

describe("themeMode", () => {
  it("alterna entre claro y oscuro", () => {
    expect(toggleThemeMode("light")).toBe("dark");
    expect(toggleThemeMode("dark")).toBe("light");
  });

  it("persiste la preferencia en localStorage", () => {
    saveThemeMode("dark");
    expect(loadThemeMode()).toBe("dark");
  });
});
