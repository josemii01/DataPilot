import * as React from "react";
import {
  makeStyles,
  Table,
  TableBody,
  TableCell,
  TableCellLayout,
  TableHeader,
  TableHeaderCell,
  TableRow,
} from "@fluentui/react-components";

export interface DataTableProps {
  label: string;
  headers: React.ReactNode[];
  rows: React.ReactNode[][];
  size?: "extra-small" | "small" | "medium";
}

const useStyles = makeStyles({
  wrapper: {
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    overflowX: "auto",
    boxSizing: "border-box",
  },
  table: {
    width: "100%",
    tableLayout: "fixed",
  },
  cell: {
    overflowWrap: "anywhere",
    wordBreak: "break-word",
    whiteSpace: "normal",
    minWidth: 0,
    verticalAlign: "top",
  },
});

// Tabla única del panel: cada valor va en su TableCell para que ninguna
// sección nueva pueda apilar los contenidos en una sola columna.
const DataTable: React.FC<DataTableProps> = (props: DataTableProps) => {
  const { label, headers, rows, size = "extra-small" } = props;
  const styles = useStyles();

  return (
    <div className={styles.wrapper}>
      <Table className={styles.table} size={size} aria-label={label}>
        {headers.length > 0 ? (
          <TableHeader>
            <TableRow>
              {headers.map((header, index) => (
                <TableHeaderCell key={index} className={styles.cell}>
                  {header}
                </TableHeaderCell>
              ))}
            </TableRow>
          </TableHeader>
        ) : null}
        <TableBody>
          {rows.map((row, rowIndex) => (
            <TableRow key={rowIndex}>
              {row.map((value, columnIndex) => (
                <TableCell key={columnIndex} className={styles.cell}>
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
