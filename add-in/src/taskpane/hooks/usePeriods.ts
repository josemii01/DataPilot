import * as React from "react";
import type { SheetPayload } from "../../shared/sheetPayload";
import type { SheetPeriodComparison } from "../../shared/sheetPeriods";
import type { ComparePeriodsOptions } from "../../services/comparePeriods";
import { PeriodsRequestError } from "../../services/periodsRequestError";
import type { PeriodsStatus } from "../components/PeriodsSection";

export type ComparePeriodsPort = (
  payload: SheetPayload,
  options: ComparePeriodsOptions
) => Promise<SheetPeriodComparison>;

export function usePeriods(comparePeriods: ComparePeriodsPort, onChanged: () => void) {
  const [comparison, setComparison] = React.useState<SheetPeriodComparison | null>(null);
  const [status, setStatus] = React.useState<PeriodsStatus>("idle");
  const [options, setOptions] = React.useState<ComparePeriodsOptions | null>(null);
  const run = React.useRef(0);

  const clear = React.useCallback(() => {
    run.current += 1;
    setComparison(null);
    setStatus("idle");
    setOptions(null);
  }, []);

  const request = React.useCallback(
    async (payload: SheetPayload, next: ComparePeriodsOptions) => {
      const current = ++run.current;
      setOptions(next);
      // Granularidad o intervalos nuevos invalidan informe y chat.
      onChanged();
      setComparison(null);
      setStatus("requesting");
      try {
        const result = await comparePeriods(payload, next);
        if (current !== run.current) return;
        setComparison(result);
        setStatus("ready");
      } catch (error) {
        if (current !== run.current) return;
        setStatus(
          error instanceof PeriodsRequestError && error.kind === "invalid-request"
            ? "invalid-request"
            : "backend-unreachable"
        );
      }
    },
    [comparePeriods, onChanged]
  );

  const retry = React.useCallback(
    (payload: SheetPayload) => {
      if (options !== null) void request(payload, options);
    },
    [options, request]
  );

  return React.useMemo(
    () => ({ comparison, status, options, request, retry, clear }),
    [comparison, status, options, request, retry, clear]
  );
}
