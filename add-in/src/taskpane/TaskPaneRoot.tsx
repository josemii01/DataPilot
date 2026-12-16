import * as React from "react";
import App from "./components/App";
import { FluentProvider, webDarkTheme, webLightTheme } from "@fluentui/react-components";
import type { AnalyzeSheet } from "../services/analyzeSheet";
import type { ComparePeriodsInput } from "../services/comparePeriods";
import type { SheetPayload } from "../shared/sheetPayload";
import type { ChatAnswer, ChatQuestionContext } from "../shared/chat";
import type { ComparePeriodsOptions } from "../services/comparePeriods";
import type { SheetPeriodComparison } from "../shared/sheetPeriods";
import { loadThemeMode, saveThemeMode, toggleThemeMode, type ThemeMode } from "./themeMode";

export interface TaskPaneRootProps {
  title: string;
  loadSheet: () => Promise<SheetPayload>;
  analyzeSheet: AnalyzeSheet;
  comparePeriods: (input: ComparePeriodsInput) => Promise<SheetPeriodComparison>;
  askQuestion: (
    payload: SheetPayload,
    question: string,
    options?: ComparePeriodsOptions,
    hasHeader?: boolean,
    context?: ChatQuestionContext
  ) => Promise<ChatAnswer>;
}

const TaskPaneRoot: React.FC<TaskPaneRootProps> = (props: TaskPaneRootProps) => {
  const [themeMode, setThemeMode] = React.useState<ThemeMode>(() => loadThemeMode());

  const handleToggleTheme = () => {
    setThemeMode((current) => {
      const next = toggleThemeMode(current);
      saveThemeMode(next);
      return next;
    });
  };

  return (
    <FluentProvider theme={themeMode === "dark" ? webDarkTheme : webLightTheme}>
      <App {...props} themeMode={themeMode} onToggleTheme={handleToggleTheme} />
    </FluentProvider>
  );
};

export default TaskPaneRoot;
