import * as React from "react";
import { createRoot } from "react-dom/client";
import App from "./components/App";
import { FluentProvider, webLightTheme } from "@fluentui/react-components";
import { officeJsFindActiveSheet } from "../excel/officeJsFindActiveSheet";
import { httpProfileSheet } from "../excel/httpProfileSheet";
import { httpDiagnoseQuality } from "../excel/httpDiagnoseQuality";
import { httpDetectAnomalies } from "../excel/httpDetectAnomalies";
import { httpComparePeriods } from "../excel/httpComparePeriods";
import { httpExplainInsights } from "../excel/httpExplainInsights";
import { httpAskQuestion } from "../excel/httpAskQuestion";
import { findActiveSheet } from "../services/findActiveSheet";
import { profileSheet } from "../services/profileSheet";
import { diagnoseQuality } from "../services/diagnoseQuality";
import { detectAnomalies } from "../services/detectAnomalies";
import { comparePeriods } from "../services/comparePeriods";
import { explainInsights } from "../services/explainInsights";
import { askQuestion } from "../services/askQuestion";
import type { ComparePeriodsInput, ComparePeriodsOptions } from "../services/comparePeriods";
import type { DetectAnomaliesInput } from "../services/detectAnomalies";
import type { DiagnoseQualityRequest } from "../services/diagnoseQuality";
import type { ProfileSheetRequest } from "../services/profileSheet";
import type { SheetPayload } from "../shared/sheetPayload";

/* global document, Office, module, require, HTMLElement */

const title = "DataPilot";

const loadSheet = () => findActiveSheet(officeJsFindActiveSheet);

const requestProfile = (request: ProfileSheetRequest) => profileSheet(httpProfileSheet, request);

const requestQuality = (request: DiagnoseQualityRequest) =>
  diagnoseQuality(httpDiagnoseQuality, request);

const requestAnomalies = (input: DetectAnomaliesInput) =>
  detectAnomalies(httpDetectAnomalies, input);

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
  hasHeader = true
) =>
  askQuestion(
    httpAskQuestion,
    payload,
    question,
    options?.granularity,
    options?.intervals ?? null,
    hasHeader
  );

const rootElement: HTMLElement | null = document.getElementById("container");
const root = rootElement ? createRoot(rootElement) : undefined;

const render = (
  Component: React.FC<{
    title: string;
    loadSheet: typeof loadSheet;
    profileSheet: typeof requestProfile;
    diagnoseQuality: typeof requestQuality;
    detectAnomalies: typeof requestAnomalies;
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
        profileSheet={requestProfile}
        diagnoseQuality={requestQuality}
        detectAnomalies={requestAnomalies}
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
