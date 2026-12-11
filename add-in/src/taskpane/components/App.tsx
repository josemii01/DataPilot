import * as React from "react";
import Header from "./Header";
import {
  Badge,
  Button,
  Card,
  makeStyles,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableCellLayout,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Text,
  tokens,
} from "@fluentui/react-components";
import type { SheetPayload } from "../../shared/sheetPayload";
import { detectHeader } from "../../services/detectHeader";
import type { HeaderState } from "../../services/detectHeader";
import { findSheetTable } from "../../services/findSheetTable";
import { SheetReadError } from "../../services/sheetReadError";

interface AppProps {
  title: string;
  loadSheet: () => Promise<SheetPayload>;
}

type HeaderAnswer = "header" | "data" | null;

const useStyles = makeStyles({
  root: {
    minHeight: "100vh",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  content: {
    display: "flex",
    flexDirection: "column",
    gap: "16px",
    padding: "16px",
  },
  summary: {
    color: tokens.colorNeutralForeground2,
  },
  note: {
    color: tokens.colorNeutralForeground3,
  },
  question: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
  },
  actions: {
    display: "flex",
    gap: "8px",
    flexWrap: "wrap",
  },
  tableWrapper: {
    overflowX: "auto",
  },
});

const App: React.FC<AppProps> = (props: AppProps) => {
  const styles = useStyles();
  const { title, loadSheet } = props;
  const [status, setStatus] = React.useState<"reading" | "read" | "empty-sheet" | "invalid-range">(
    "reading"
  );
  const [payload, setPayload] = React.useState<SheetPayload | null>(null);
  const [headerAnswer, setHeaderAnswer] = React.useState<HeaderAnswer>(null);

  const readSheet = React.useCallback(async () => {
    setStatus("reading");
    setPayload(null);
    setHeaderAnswer(null);
    try {
      const nextPayload = await loadSheet();
      setPayload(nextPayload);
      setStatus("read");
    } catch (error) {
      setStatus(error instanceof SheetReadError ? error.kind : "invalid-range");
    }
  }, [loadSheet]);

  React.useEffect(() => {
    void readSheet();
  }, [readSheet]);

  const headerState = React.useMemo<HeaderState>(
    () => (payload ? detectHeader(payload) : "none"),
    [payload]
  );
  const showsHeader = headerState === "certain" || headerAnswer === "header";
  const table = React.useMemo(() => (payload ? findSheetTable(payload) : null), [payload]);
  const isTrimmed =
    payload !== null &&
    table !== null &&
    (table.shownRowCount < payload.rowCount || table.shownColumnCount < payload.columnCount);

  const headerRow = showsHeader && table ? table.rows[0] ?? [] : null;
  const bodyRows = table ? (showsHeader ? table.rows.slice(1) : table.rows) : [];

  return (
    <div className={styles.root}>
      <Header logo="assets/logo-filled.png" title={title} sheetName={payload?.sheetName} />
      <div className={styles.content}>
        {status === "reading" ? <Spinner label="Leyendo la hoja activa" /> : null}

        {status === "empty-sheet" ? (
          <Card>
            <Badge appearance="filled" color="warning">
              Hoja vacía
            </Badge>
            <Text>La hoja activa no tiene celdas usadas visibles.</Text>
            <Button appearance="primary" onClick={() => void readSheet()}>
              Leer de nuevo
            </Button>
          </Card>
        ) : null}

        {status === "invalid-range" ? (
          <Card>
            <Badge appearance="filled" color="danger">
              Rango ilegible
            </Badge>
            <Text>El rango de la hoja activa no se puede leer.</Text>
            <Button appearance="primary" onClick={() => void readSheet()}>
              Leer de nuevo
            </Button>
          </Card>
        ) : null}

        {status === "read" && payload && table ? (
          <>
            <Text className={styles.summary}>
              {payload.address} · {payload.rowCount} filas × {payload.columnCount} columnas
            </Text>

            {headerState === "ambiguous" && headerAnswer === null ? (
              <div className={styles.question}>
                <Text>¿La primera fila es encabezado?</Text>
                <div className={styles.actions}>
                  <Button appearance="primary" onClick={() => setHeaderAnswer("header")}>
                    Sí, es encabezado
                  </Button>
                  <Button onClick={() => setHeaderAnswer("data")}>No, es dato</Button>
                </div>
              </div>
            ) : null}

            {isTrimmed ? (
              <Text className={styles.note}>
                Mostrando {table.shownRowCount} de {payload.rowCount} filas y{" "}
                {table.shownColumnCount} de {payload.columnCount} columnas.
              </Text>
            ) : null}

            <div className={styles.tableWrapper}>
              <Table size="extra-small" aria-label="Vista previa de la hoja activa">
                {headerRow ? (
                  <TableHeader>
                    <TableRow>
                      {headerRow.map((cell, columnIndex) => (
                        <TableHeaderCell key={columnIndex}>{cell}</TableHeaderCell>
                      ))}
                    </TableRow>
                  </TableHeader>
                ) : null}
                <TableBody>
                  {bodyRows.map((row, rowIndex) => (
                    <TableRow key={rowIndex}>
                      {row.map((cell, columnIndex) => (
                        <TableCell key={columnIndex}>
                          <TableCellLayout>{cell}</TableCellLayout>
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
};

export default App;
