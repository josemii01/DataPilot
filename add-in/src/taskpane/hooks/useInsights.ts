import * as React from "react";
import type { InsightsReport } from "../../shared/sheetInsights";
import type { InsightsStatus } from "../components/InsightsSection";
import { InsightsRequestError } from "../../services/insightsRequestError";

export type ExplainInsightsPort = (summaryReference: string) => Promise<InsightsReport>;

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
    async (summaryReference: string) => {
      const current = ++run.current;
      setReport(null);
      setStatus("requesting");
      try {
        const next = await explainInsights(summaryReference);
        if (current !== run.current) return;
        setReport(next);
        setStatus("ready");
      } catch (error) {
        if (current !== run.current) return;
        if (error instanceof InsightsRequestError && error.kind === "invalid-request") {
          setStatus("invalid-request");
        } else if (error instanceof InsightsRequestError && error.kind === "stale-summary") {
          setStatus("backend-unreachable");
        } else {
          setStatus("backend-unreachable");
        }
      }
    },
    [explainInsights]
  );

  return React.useMemo(
    () => ({ report, status, request, clear }),
    [report, status, request, clear]
  );
}
