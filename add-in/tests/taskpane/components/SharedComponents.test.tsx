import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import StatusCard from "../../../src/taskpane/components/StatusCard";
import AskAboutButton from "../../../src/taskpane/components/AskAboutButton";
import { capNotice, MAX_ISSUES_SHOWN } from "../../../src/taskpane/components/listLimits";

describe("componentes compartidos", () => {
  it("StatusCard muestra el aviso y ejecuta su acción", () => {
    const onAction = vi.fn();
    render(
      <StatusCard badge="Resumen caducado" color="warning" actionLabel="Analizar de nuevo" onAction={onAction}>
        El resumen ya no está.
      </StatusCard>
    );

    expect(screen.getByText("Resumen caducado")).toBeTruthy();
    expect(screen.getByText("El resumen ya no está.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Analizar de nuevo" }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("capNotice resume solo las incidencias que no se muestran", () => {
    expect(MAX_ISSUES_SHOWN).toBe(100);
    expect(capNotice(105)).toBe("y 5 más");
    expect(capNotice(100)).toBe("");
  });

  it("AskAboutButton envía la pregunta y la evidencia", () => {
    const onAskAbout = vi.fn();
    render(
      <AskAboutButton
        question="¿Qué productos hay?"
        evidenceId="quality.empty-cell"
        onAskAbout={onAskAbout}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Preguntar sobre esto" }));
    expect(onAskAbout).toHaveBeenCalledWith("¿Qué productos hay?", "quality.empty-cell");
  });
});
