import * as React from "react";
import {
  makeStyles,
  mergeClasses,
  Table,
  TableBody,
  TableCell,
  TableCellLayout,
  TableHeader,
  TableRow,
  tokens,
} from "@fluentui/react-components";

export interface DataTableProps {
  label: string;
  headers: React.ReactNode[];
  rows: React.ReactNode[][];
  size?: "extra-small" | "small" | "medium";
  // Aumenta el padding horizontal de las celdas; también se activa solo con
  // cinco o más columnas (anomalías, calidad, periodos).
  roomy?: boolean;
  fixed?: boolean;
}

const MANY_COLUMNS_THRESHOLD = 5;

/** Celdas de datos cortas: una línea con elipsis si no caben. */
const COMPACT_HEADERS = new Set(["Tipo", "Columna", "Fila", "Valor", "Filas"]);

const WRAP_HEADERS = new Set(["Motivo"]);

const ACTION_HEADER = "Acción";

/** Reparto en % del ancho disponible; debe sumar 100 en cada plantilla. */
const WIDTH_BY_SIGNATURE: Record<string, string[]> = {
  "Método|Columna|Fila|Valor|Desviación|Motivo|Acción": [
    "13%",
    "12%",
    "6%",
    "8%",
    "10%",
    "36%",
    "15%",
  ],
  "Tipo|Columna|Fila|Motivo|Acción": ["13%", "13%", "7%", "48%", "19%"],
  "Comparación|Periodo actual|Valor|Filas|Periodo anterior|Valor|Filas|Variación|Variación %|Acción":
    ["13%", "13%", "8%", "6%", "14%", "8%", "6%", "9%", "9%", "14%"],
};

function headerLabel(header: React.ReactNode): string {
  if (typeof header === "string") {
    return header;
  }
  if (typeof header === "number") {
    return String(header);
  }
  return "";
}

type ColumnLayout = "compact" | "wrap" | "action";

function columnLayout(header: React.ReactNode): ColumnLayout {
  const text = headerLabel(header);
  if (text === ACTION_HEADER) {
    return "action";
  }
  if (WRAP_HEADERS.has(text)) {
    return "wrap";
  }
  if (COMPACT_HEADERS.has(text)) {
    return "compact";
  }
  return "wrap";
}

function headerSignature(headers: React.ReactNode[]): string {
  return headers.map((header) => headerLabel(header)).join("|");
}

function fallbackColumnWidths(headers: React.ReactNode[]): string[] {
  const labels = headers.map((header) => headerLabel(header));
  const motivoIndex = labels.indexOf("Motivo");
  const accionIndex = labels.indexOf("Acción");
  const motivoPct = motivoIndex >= 0 ? 38 : 0;
  const accionPct = accionIndex >= 0 ? 16 : 0;
  const reserved = motivoPct + accionPct;
  const otherCount = labels.length - (motivoIndex >= 0 ? 1 : 0) - (accionIndex >= 0 ? 1 : 0);
  const otherPct = otherCount > 0 ? (100 - reserved) / otherCount : 0;

  return labels.map((_, index) => {
    if (index === motivoIndex) {
      return `${motivoPct}%`;
    }
    if (index === accionIndex) {
      return `${accionPct}%`;
    }
    return `${otherPct}%`;
  });
}

function columnWidths(headers: React.ReactNode[]): string[] | null {
  if (headers.length < MANY_COLUMNS_THRESHOLD) {
    return null;
  }
  const preset = WIDTH_BY_SIGNATURE[headerSignature(headers)];
  return preset ?? fallbackColumnWidths(headers);
}

const useStyles = makeStyles({
  wrapper: {
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    boxSizing: "border-box",
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: "8px",
  },
  wrapperScroll: {
    overflowX: "auto",
  },
  table: {
    width: "100%",
    maxWidth: "100%",
    boxSizing: "border-box",
  },
  columnGutter: {
    paddingRight: "14px",
  },
  layoutFixed: {
    tableLayout: "fixed",
  },
  layoutAuto: {
    tableLayout: "auto",
  },
  headerCell: {
    backgroundColor: tokens.colorNeutralBackground3,
    borderBottom: `2px solid ${tokens.colorNeutralStroke2}`,
    color: tokens.colorNeutralForeground1,
    fontWeight: tokens.fontWeightSemibold,
    padding: "8px 12px",
    textAlign: "center",
    verticalAlign: "middle",
  },
  headerTitle: {
    whiteSpace: "normal",
    overflowWrap: "normal",
    wordBreak: "normal",
    hyphens: "manual",
    lineHeight: tokens.lineHeightBase300,
  },
  bodyCell: {
    height: "auto",
    minHeight: "2rem",
    minWidth: 0,
    boxSizing: "border-box",
    textAlign: "center",
    verticalAlign: "middle",
    paddingTop: "8px",
    paddingBottom: "8px",
    lineHeight: tokens.lineHeightBase300,
  },
  bodyCompact: {
    whiteSpace: "nowrap",
    overflowWrap: "normal",
    wordBreak: "normal",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  bodyWrap: {
    whiteSpace: "normal",
    overflowWrap: "break-word",
    wordBreak: "normal",
  },
  bodyAction: {
    overflow: "visible",
    whiteSpace: "normal",
    verticalAlign: "middle",
  },
  roomyCell: {
    paddingLeft: "10px",
    paddingRight: "10px",
  },
  cellLayout: {
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "stretch",
    height: "auto",
    minHeight: "unset",
    width: "100%",
    "& .fui-Badge": {
      height: "auto",
      minHeight: "24px",
      maxWidth: "100%",
      whiteSpace: "normal",
      lineHeight: tokens.lineHeightBase200,
      overflowWrap: "break-word",
      wordBreak: "normal",
    },
  },
  cellLayoutCompact: {
    flexWrap: "nowrap",
    overflow: "hidden",
    minWidth: 0,
  },
  cellLayoutWrap: {
    flexWrap: "wrap",
  },
  cellLayoutAction: {
    flexWrap: "wrap",
    overflow: "visible",
    justifyContent: "center",
    "& .fui-Button": {
      maxWidth: "100%",
      whiteSpace: "nowrap",
    },
  },
  row: {
    "&:nth-child(even)": {
      backgroundColor: tokens.colorNeutralBackground2,
    },
  },
});

// Tabla única del panel: cada valor va en su TableCell para que ninguna
// sección nueva pueda apilar los contenidos en una sola columna.
const DataTable: React.FC<DataTableProps> = (props: DataTableProps) => {
  const { label, headers, rows, size = "small", roomy = false, fixed = false } = props;
  const styles = useStyles();
  const manyColumns = headers.length >= MANY_COLUMNS_THRESHOLD;
  const isRoomy = roomy || manyColumns;
  const useFixedLayout = fixed || manyColumns;
  const columnLayouts = headers.map((header) => columnLayout(header));
  const widths = columnWidths(headers);

  const tableClassName = mergeClasses(
    styles.table,
    useFixedLayout ? styles.layoutFixed : styles.layoutAuto,
  );

  return (
    <div className={mergeClasses(styles.wrapper, styles.wrapperScroll)}>
      <Table className={tableClassName} size={size} aria-label={label}>
        {headers.length > 0 ? (
          <>
            {widths !== null ? (
              <colgroup>
                {widths.map((width, index) => (
                  <col key={index} style={{ width }} />
                ))}
              </colgroup>
            ) : null}
            <TableHeader>
              <TableRow>
                {headers.map((header, index) => (
                  <th
                    key={index}
                    className={mergeClasses(
                      styles.headerCell,
                      styles.headerTitle,
                      index < headers.length - 1 ? styles.columnGutter : "",
                    )}
                    scope="col"
                    title={typeof header === "string" ? header : undefined}
                  >
                    {header}
                  </th>
                ))}
              </TableRow>
            </TableHeader>
          </>
        ) : null}
        <TableBody>
          {rows.map((row, rowIndex) => (
            <TableRow key={rowIndex} className={styles.row}>
              {row.map((value, columnIndex) => {
                const layout = columnLayouts[columnIndex] ?? "wrap";
                const bodyClass =
                  layout === "compact"
                    ? styles.bodyCompact
                    : layout === "action"
                      ? styles.bodyAction
                      : styles.bodyWrap;
                const layoutClass =
                  layout === "compact"
                    ? styles.cellLayoutCompact
                    : layout === "action"
                      ? styles.cellLayoutAction
                      : styles.cellLayoutWrap;
                return (
                  <TableCell
                    key={columnIndex}
                    className={mergeClasses(
                      styles.bodyCell,
                      bodyClass,
                      isRoomy ? styles.roomyCell : "",
                      columnIndex < row.length - 1 ? styles.columnGutter : "",
                    )}
                  >
                    <TableCellLayout
                      className={mergeClasses(styles.cellLayout, layoutClass)}
                      title={typeof value === "string" || typeof value === "number" ? String(value) : undefined}
                    >
                      {value}
                    </TableCellLayout>
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};

export default DataTable;
