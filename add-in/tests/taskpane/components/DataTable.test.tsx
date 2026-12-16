import * as React from "react";
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import DataTable from "../../../src/taskpane/components/DataTable";

describe("DataTable", () => {
  it("pone cada valor en su propia celda", () => {
    render(<DataTable label="Tabla de prueba" headers={["A", "B"]} rows={[["uno", "dos"]]} />);

    const table = screen.getByRole("table", { name: "Tabla de prueba" });
    const rows = within(table).getAllByRole("row");

    expect(rows).toHaveLength(2);
    expect(rows[0].children).toHaveLength(2);
    expect(rows[1].children).toHaveLength(2);
    expect(within(rows[1]).getByText("uno")).toBeTruthy();
    expect(within(rows[1]).getByText("dos")).toBeTruthy();
  });

  it("omite la cabecera cuando no hay nombres", () => {
    render(<DataTable label="Sin cabecera" headers={[]} rows={[["único"]]} />);

    const table = screen.getByRole("table", { name: "Sin cabecera" });
    expect(within(table).getAllByRole("row")).toHaveLength(1);
  });
});
