import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { SheetPayload } from "../../../src/shared/sheetPayload";
import type { InsightsReport } from "../../../src/shared/sheetInsights";
import type { ComparePeriodsOptions } from "../../../src/services/comparePeriods";
import { useInsights, type ExplainInsightsPort } from "../../../src/taskpane/hooks/useInsights";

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

function makeReport(): InsightsReport {
  return {
    sheetName: "Ventas",
    address: "A1:C4",
    insights: [],
    evidence: [],
    source: "resumen-calculado",
  };
}

const options: ComparePeriodsOptions = { granularity: "month", intervals: null };

afterEach(cleanup);

describe("useInsights", () => {
  it("devuelve un objeto con identidad estable entre renders sin cambios de estado", () => {
    const explainInsights = vi.fn();
    const { result, rerender } = renderHook(() => useInsights(explainInsights));

    const first = result.current;
    rerender();
    rerender();

    expect(result.current).toBe(first);
  });

  it("request informa con opciones y clear deja el estado inicial", async () => {
    const explainInsights: ExplainInsightsPort = vi.fn(async () => makeReport());
    const { result } = renderHook(() => useInsights(explainInsights));

    await act(async () => {
      await result.current.request(makePayload(), options);
    });

    expect(explainInsights).toHaveBeenCalledWith(makePayload(), options);
    expect(result.current.status).toBe("ready");
    expect(result.current.report).toEqual(makeReport());

    act(() => {
      result.current.clear();
    });

    expect(result.current.report).toBeNull();
    expect(result.current.status).toBe("idle");
  });
});
