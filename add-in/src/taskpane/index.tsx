import * as React from "react";
import { createRoot } from "react-dom/client";
import App from "./components/App";
import { FluentProvider, webLightTheme } from "@fluentui/react-components";
import { officeJsFindActiveSheet } from "../excel/officeJsFindActiveSheet";
import { httpProfileSheet } from "../excel/httpProfileSheet";
import { httpDiagnoseQuality } from "../excel/httpDiagnoseQuality";
import { httpComparePeriods } from "../excel/httpComparePeriods";
import { findActiveSheet } from "../services/findActiveSheet";
import { profileSheet } from "../services/profileSheet";
import { diagnoseQuality } from "../services/diagnoseQuality";
import { comparePeriods } from "../services/comparePeriods";
import type { ComparePeriodsOptions } from "../services/comparePeriods";
import type { SheetPayload } from "../shared/sheetPayload";

/* global document, Office, module, require, HTMLElement */

const title = "DataPilot";

const loadSheet = () => findActiveSheet(officeJsFindActiveSheet);

const requestProfile = (payload: SheetPayload) => profileSheet(httpProfileSheet, payload);

const requestQuality = (payload: SheetPayload) => diagnoseQuality(httpDiagnoseQuality, payload);

const requestPeriods = (payload: SheetPayload, options: ComparePeriodsOptions) =>
  comparePeriods(httpComparePeriods, payload, options);

const rootElement: HTMLElement | null = document.getElementById("container");
const root = rootElement ? createRoot(rootElement) : undefined;

const render = (
  Component: React.FC<{
    title: string;
    loadSheet: typeof loadSheet;
    profileSheet: typeof requestProfile;
    diagnoseQuality: typeof requestQuality;
    comparePeriods: typeof requestPeriods;
  }>
) => {
  root?.render(
    <FluentProvider theme={webLightTheme}>
      <Component
        title={title}
        loadSheet={loadSheet}
        profileSheet={requestProfile}
        diagnoseQuality={requestQuality}
        comparePeriods={requestPeriods}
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
