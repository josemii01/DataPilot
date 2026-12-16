/* global localStorage */

const STORAGE_KEY = "datapilot-theme-mode";

export type ThemeMode = "light" | "dark";

export function loadThemeMode(): ThemeMode {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "dark" || stored === "light") {
      return stored;
    }
  } catch {
    // Office WebView puede bloquear almacenamiento local.
  }
  return "light";
}

export function saveThemeMode(mode: ThemeMode): void {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Sin persistencia si el almacenamiento no está disponible.
  }
}

export function toggleThemeMode(mode: ThemeMode): ThemeMode {
  return mode === "light" ? "dark" : "light";
}
