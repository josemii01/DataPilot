import * as React from "react";
import type { SheetPayload } from "../../shared/sheetPayload";
import type { InsightsReport } from "../../shared/sheetInsights";
import type { InsightsStatus } from "../components/InsightsSection";
import { InsightsRequestError } from "../../services/insightsRequestError";
import type { ComparePeriodsOptions } from "../../services/comparePeriods";

export type ExplainInsightsPort = (
  payload: SheetPayload,
  options?: ComparePeriodsOptions
) => Promise<InsightsReport>;

export function useInsights(explainInsights: ExplainInsightsPort) {
  const [report, setReport] = React.useState<InsightsReport | null>(null);
  const [status, setStatus] = React.useState<InsightsStatus>("idle");
  const run = React.useRef(0);

  const clear = React.useCallback(() => {
    run.current += 1;
    setReport(null);
    setStatus("idle");
  }, []);

  const request = React.useCallback(
    async (payload: SheetPayload, options?: ComparePeriodsOptions) => {
      const current = ++run.current;
      setReport(null);
      setStatus("requesting");
      try {
        const next = await explainInsights(payload, options);
        if (current !== run.current) return;
        setReport(next);
        setStatus("ready");
      } catch (error) {
        if (current !== run.current) return;
        setStatus(
          error instanceof InsightsRequestError && error.kind === "invalid-request"
            ? "invalid-request"
            : "backend-unreachable"
        );
      }
    },
    [explainInsights]
  );

  return React.useMemo(
    () => ({ report, status, request, clear }),
    [report, status, request, clear]
  );
}
