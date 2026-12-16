import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { InsightsReport } from "../../../src/shared/sheetInsights";
import { useInsights, type ExplainInsightsPort } from "../../../src/taskpane/hooks/useInsights";
import { InsightsRequestError } from "../../../src/services/insightsRequestError";

function makeReport(): InsightsReport {
  return {
    sheetName: "Ventas",
    address: "A1:C4",
    insights: [],
    evidence: [],
    source: "resumen-calculado",
  };
}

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

  it("request informa con la referencia y clear deja el estado inicial", async () => {
    const explainInsights: ExplainInsightsPort = vi.fn(async () => makeReport());
    const { result } = renderHook(() => useInsights(explainInsights));

    await act(async () => {
      await result.current.request("resumen-ventas");
    });

    expect(explainInsights).toHaveBeenCalledWith("resumen-ventas");
    expect(result.current.status).toBe("ready");
    expect(result.current.report).toEqual(makeReport());

    act(() => {
      result.current.clear();
    });

    expect(result.current.report).toBeNull();
    expect(result.current.status).toBe("idle");
  });

  it("clasifica una referencia caducada como stale-summary", async () => {
    const explainInsights: ExplainInsightsPort = vi.fn(async () => {
      throw new InsightsRequestError("stale-summary");
    });
    const { result } = renderHook(() => useInsights(explainInsights));

    await act(async () => {
      await result.current.request("resumen-caducado");
    });

    expect(result.current.status).toBe("stale-summary");
    expect(result.current.report).toBeNull();
  });
});
