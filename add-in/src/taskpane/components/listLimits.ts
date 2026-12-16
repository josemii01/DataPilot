import { formatNumber } from "./formatNumber";

export const MAX_ISSUES_SHOWN = 100;

// Texto del aviso cuando una tabla muestra solo parte de las incidencias.
export function capNotice(total: number): string {
  const remaining = total - MAX_ISSUES_SHOWN;
  return remaining > 0 ? `y ${formatNumber(remaining)} más` : "";
}
