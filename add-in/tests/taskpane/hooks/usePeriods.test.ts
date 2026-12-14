import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { SheetPayload } from "../../../src/shared/sheetPayload";
import type { SheetPeriodComparison } from "../../../src/shared/sheetPeriods";
import type { ComparePeriodsOptions } from "../../../src/services/comparePeriods";
import { usePeriods, type ComparePeriodsPort } from "../../../src/taskpane/hooks/usePeriods";

function makePayload(): SheetPayload {
  return {
    sheetName: "Ventas",
    address: "A1:C4",
    values: [
      ["fecha", "unidades"],
      ["2026-02-01", 6],
      ["2026-03-01", 9],
    ],
    formulas: [[], [], []],
    text: [
      ["fecha", "unidades"],
      ["2026-02-01", "6"],
      ["2026-03-01", "9"],
    ],
    rowCount: 3,
    columnCount: 2,
  };
}

function makeComparison(): SheetPeriodComparison {
  return {
    sheetName: "Ventas",
    address: "A1:C4",
    dateColumn: "fecha",
    measureColumn: "unidades",
    comparisons: [],
  };
}

const options: ComparePeriodsOptions = { granularity: "month", intervals: null };

afterEach(cleanup);

describe("usePeriods", () => {
  it("devuelve un objeto con identidad estable entre renders sin cambios de estado", () => {
    const comparePeriods = vi.fn();
    const onChanged = vi.fn();
    const { result, rerender } = renderHook(() => usePeriods(comparePeriods, onChanged));

    const first = result.current;
    rerender();
    rerender();

    expect(result.current).toBe(first);
  });

  it("request guarda las opciones y avisa al padre; clear las vacía", async () => {
    const comparePeriods: ComparePeriodsPort = vi.fn(async () => makeComparison());
    const onChanged = vi.fn();
    const { result } = renderHook(() => usePeriods(comparePeriods, onChanged));

    await act(async () => {
      await result.current.request(makePayload(), options);
    });

    expect(comparePeriods).toHaveBeenCalledWith(makePayload(), options);
    expect(result.current.options).toEqual(options);
    expect(result.current.status).toBe("ready");
    expect(onChanged).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.clear();
    });

    expect(result.current.comparison).toBeNull();
    expect(result.current.options).toBeNull();
    expect(result.current.status).toBe("idle");
  });
});
