import * as React from "react";
import {
  makeStyles,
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
  // Las tablas con muchas columnas fuerzan el ancho de columnas y agrandan
  // el padding; el resto conserva el espaciado que ya tenía Fluent.
  roomy?: boolean;
  fixed?: boolean;
}

const useStyles = makeStyles({
  wrapper: {
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    overflowX: "auto",
    boxSizing: "border-box",
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: "8px",
  },
  table: {
    width: "100%",
    maxWidth: "100%",
    boxSizing: "border-box",
  },
  fixed: {
    tableLayout: "fixed",
  },
  headerCell: {
    backgroundColor: tokens.colorNeutralBackground3,
    borderBottom: `2px solid ${tokens.colorNeutralStroke2}`,
    color: tokens.colorNeutralForeground1,
    fontWeight: tokens.fontWeightSemibold,
    padding: "8px 12px",
    textAlign: "left",
    whiteSpace: "normal",
    overflowWrap: "anywhere",
  },
  cell: {
    overflowWrap: "anywhere",
    wordBreak: "break-word",
    whiteSpace: "normal",
    minWidth: 0,
    boxSizing: "border-box",
    verticalAlign: "top",
  },
  roomyCell: {
    padding: "8px 10px",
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
  const { label, headers, rows, size = "extra-small", roomy = false, fixed = false } = props;
  const styles = useStyles();

  return (
    <div className={styles.wrapper}>
      <Table
        className={`${styles.table}${fixed ? ` ${styles.fixed}` : ""}`}
        size={size}
        aria-label={label}
      >
        {headers.length > 0 ? (
          <TableHeader>
            <TableRow>
              {headers.map((header, index) => (
                <th key={index} className={styles.headerCell} scope="col">
                  {header}
                </th>
              ))}
            </TableRow>
          </TableHeader>
        ) : null}
        <TableBody>
          {rows.map((row, rowIndex) => (
            <TableRow key={rowIndex} className={styles.row}>
              {row.map((value, columnIndex) => (
                <TableCell
                  key={columnIndex}
                  className={roomy ? `${styles.cell} ${styles.roomyCell}` : styles.cell}
                >
                  <TableCellLayout className={styles.cell}>{value}</TableCellLayout>
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};

export default DataTable;
