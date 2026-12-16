import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import SectionMenu, { type SectionMenuItem } from "../../../src/taskpane/components/SectionMenu";

const items: SectionMenuItem[] = [
  { id: "hoja", label: "Hoja", enabled: true },
  { id: "perfil", label: "Perfil", enabled: true },
  { id: "calidad", label: "Calidad", enabled: false, hint: "Disponible tras analizar la hoja" },
];

afterEach(cleanup);

describe("SectionMenu", () => {
  it("muestra las siete entradas con la activa seleccionada", () => {
    const onSelect = vi.fn();
    render(<SectionMenu items={items} active="hoja" onSelect={onSelect} />);

    expect(screen.getAllByRole("tab")).toHaveLength(3);
    expect(screen.getByRole("tab", { name: "Hoja" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("tab", { name: "Perfil" }));
    expect(onSelect).toHaveBeenCalledWith("perfil");
  });

  it("deja las entradas no disponibles atenuadas y sin selección", () => {
    const onSelect = vi.fn();
    render(<SectionMenu items={items} active="hoja" onSelect={onSelect} />);

    const disabled = screen.getByRole("tab", { name: "Calidad" });
    expect(disabled).toBeDisabled();
    fireEvent.click(disabled);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("muestra la marca a la izquierda del menú", () => {
    render(
      <SectionMenu
        items={items}
        active="hoja"
        onSelect={vi.fn()}
        logo="assets/logo-round.png"
        title="DataPilot"
        sheetName="Ventas"
      />
    );

    expect(screen.getByText("DataPilot")).toBeTruthy();
    expect(screen.getByText("Ventas")).toBeTruthy();
    expect(screen.getByRole("img", { name: "DataPilot" })).toBeTruthy();
  });

  it("cambia entre modo noche y modo día", () => {
    const onToggleTheme = vi.fn();
    render(
      <SectionMenu items={items} active="hoja" onSelect={vi.fn()} onToggleTheme={onToggleTheme} />
    );

    fireEvent.click(screen.getByRole("button", { name: "Activar modo noche" }));
    expect(onToggleTheme).toHaveBeenCalledTimes(1);
  });

  it("abre el menú estrecho con las mismas entradas", () => {
    render(<SectionMenu items={items} active="hoja" onSelect={vi.fn()} />);

    const button = screen.getByText("Menú");
    expect(button).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByText("Hoja")).toHaveLength(2);
  });
});
