import * as React from "react";
import { createRoot } from "react-dom/client";
import App from "./components/App";
import { FluentProvider, webLightTheme } from "@fluentui/react-components";
import { officeJsFindActiveSheet } from "../excel/officeJsFindActiveSheet";
import { httpAnalyze } from "../excel/httpAnalyze";
import { httpComparePeriods } from "../excel/httpComparePeriods";
import { httpExplainInsights } from "../excel/httpExplainInsights";
import { httpAskQuestion } from "../excel/httpAskQuestion";
import { findActiveSheet } from "../services/findActiveSheet";
import { analyzeSheet } from "../services/analyzeSheet";
import { comparePeriods } from "../services/comparePeriods";
import { explainInsights } from "../services/explainInsights";
import { askQuestion } from "../services/askQuestion";
import type { AnalyzeSheetRequest } from "../services/analyzeSheet";
import type { ComparePeriodsInput, ComparePeriodsOptions } from "../services/comparePeriods";
import type { SheetPayload } from "../shared/sheetPayload";
import type { ChatQuestionContext } from "../shared/chat";

/* global document, Office, module, require, HTMLElement */

const title = "DataPilot";

const loadSheet = () => findActiveSheet(officeJsFindActiveSheet);

const requestAnalyze = (request: AnalyzeSheetRequest) => analyzeSheet(httpAnalyze, request);

const requestPeriods = (input: ComparePeriodsInput) => comparePeriods(httpComparePeriods, input);

const requestInsights = (
  payload: SheetPayload,
  options?: ComparePeriodsOptions,
  hasHeader = true
) =>
  explainInsights(
    httpExplainInsights,
    payload,
    options?.granularity,
    options?.intervals ?? null,
    hasHeader
  );

const requestChat = (
  payload: SheetPayload,
  question: string,
  options?: ComparePeriodsOptions,
  hasHeader = true,
  context?: ChatQuestionContext
) =>
  askQuestion(
    httpAskQuestion,
    payload,
    question,
    options?.granularity,
    options?.intervals ?? null,
    hasHeader,
    context
  );

const rootElement: HTMLElement | null = document.getElementById("container");
const root = rootElement ? createRoot(rootElement) : undefined;

const render = (
  Component: React.FC<{
    title: string;
    loadSheet: typeof loadSheet;
    analyzeSheet: typeof requestAnalyze;
    comparePeriods: typeof requestPeriods;
    explainInsights: typeof requestInsights;
    askQuestion: typeof requestChat;
  }>
) => {
  root?.render(
    <FluentProvider theme={webLightTheme}>
      <Component
        title={title}
        loadSheet={loadSheet}
        analyzeSheet={requestAnalyze}
        comparePeriods={requestPeriods}
        explainInsights={requestInsights}
        askQuestion={requestChat}
      />
    </FluentProvider>
  );
};

/* Render application after Office initializes */
Office.onReady(() => {
  render(App);
});

if ((module as any).hot) {
  (module as any).hot.accept("./components/App", () => {
    const NextApp = require("./components/App").default;
    render(NextApp);
  });
}
