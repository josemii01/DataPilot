import * as React from "react";
import { createRoot } from "react-dom/client";
import App from "./components/App";
import { FluentProvider, webLightTheme } from "@fluentui/react-components";
import { officeJsFindActiveSheet } from "../excel/officeJsFindActiveSheet";
import { httpProfileSheet } from "../excel/httpProfileSheet";
import { findActiveSheet } from "../services/findActiveSheet";
import { profileSheet } from "../services/profileSheet";
import type { SheetPayload } from "../shared/sheetPayload";

/* global document, Office, module, require, HTMLElement */

const title = "DataPilot";

const loadSheet = () => findActiveSheet(officeJsFindActiveSheet);

const requestProfile = (payload: SheetPayload) => profileSheet(httpProfileSheet, payload);

const rootElement: HTMLElement | null = document.getElementById("container");
const root = rootElement ? createRoot(rootElement) : undefined;

const render = (
  Component: React.FC<{
    title: string;
    loadSheet: typeof loadSheet;
    profileSheet: typeof requestProfile;
  }>
) => {
  root?.render(
    <FluentProvider theme={webLightTheme}>
      <Component title={title} loadSheet={loadSheet} profileSheet={requestProfile} />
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
