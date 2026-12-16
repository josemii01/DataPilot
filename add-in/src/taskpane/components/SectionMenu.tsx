import * as React from "react";
import { Button, Image, makeStyles, Text, tokens } from "@fluentui/react-components";

export interface SectionMenuItem {
  id: string;
  label: string;
  enabled: boolean;
  hint?: string;
}

export interface SectionMenuProps {
  items: SectionMenuItem[];
  active: string;
  onSelect: (id: string) => void;
  logo?: string;
  title?: string;
  sheetName?: string;
}

const MAX_WIDTH = "1200px";

const useStyles = makeStyles({
  bar: {
    position: "sticky",
    top: 0,
    zIndex: 20,
    width: "100%",
    maxWidth: "100%",
    boxSizing: "border-box",
    padding: "6px 0",
    backgroundColor: tokens.colorNeutralBackground1,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  inner: {
    display: "flex",
    alignItems: "center",
    gap: "16px",
    width: "100%",
    maxWidth: MAX_WIDTH,
    margin: "0 auto",
    padding: "0 12px",
    boxSizing: "border-box",
  },
  brand: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    flexShrink: 0,
    minWidth: 0,
  },
  logo: {
    width: "36px",
    height: "36px",
    borderRadius: "50%",
    objectFit: "contain",
  },
  brandText: {
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
  },
  brandTitle: {
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
    whiteSpace: "nowrap",
  },
  brandSheet: {
    color: tokens.colorNeutralForeground3,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  tabs: {
    display: "flex",
    flexWrap: "nowrap",
    justifyContent: "center",
    flex: "1 1 auto",
    gap: "4px",
    minWidth: 0,
    overflowX: "auto",
    "@media (max-width: 350px)": {
      display: "none",
    },
  },
  narrow: {
    display: "none",
    justifyContent: "flex-end",
    flex: "1 1 auto",
    minWidth: 0,
    position: "relative",
    "@media (max-width: 350px)": {
      display: "flex",
    },
  },
  dropdown: {
    position: "absolute",
    top: "100%",
    right: 0,
    zIndex: 21,
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    minWidth: "180px",
    padding: "8px",
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: "8px",
  },
  tab: {
    whiteSpace: "nowrap",
  },
});

// Barra fija: marca a la izquierda y secciones centradas dentro del mismo
// ancho máximo que el contenido, para que sus bordes coincidan.
const SectionMenu: React.FC<SectionMenuProps> = (props: SectionMenuProps) => {
  const { items, active, onSelect, logo, title, sheetName } = props;
  const styles = useStyles();
  const [open, setOpen] = React.useState(false);

  const select = (id: string) => {
    onSelect(id);
    setOpen(false);
  };

  const renderItem = (item: SectionMenuItem) => (
    <span key={item.id} title={item.enabled ? undefined : item.hint}>
      <Button
        className={styles.tab}
        size="small"
        role="tab"
        aria-selected={active === item.id}
        disabled={!item.enabled}
        appearance={active === item.id ? "primary" : "subtle"}
        onClick={() => select(item.id)}
      >
        {item.label}
      </Button>
    </span>
  );

  return (
    <div className={styles.bar}>
      <div className={styles.inner}>
        <div className={styles.brand}>
          {logo !== undefined ? <Image className={styles.logo} src={logo} alt={title ?? ""} /> : null}
          <div className={styles.brandText}>
            {title !== undefined ? <Text className={styles.brandTitle}>{title}</Text> : null}
            {sheetName !== undefined && sheetName !== "" ? (
              <Text className={styles.brandSheet}>{sheetName}</Text>
            ) : null}
          </div>
        </div>
        <div className={styles.tabs} role="tablist" aria-label="Secciones del panel">
          {items.map(renderItem)}
        </div>
        <div className={styles.narrow}>
          <Button
            size="small"
            aria-expanded={open}
            aria-label="Menú de secciones"
            onClick={() => setOpen((value) => !value)}
          >
            Menú
          </Button>
          {open ? (
            <div className={styles.dropdown} role="tablist" aria-label="Secciones del panel">
              {items.map(renderItem)}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default SectionMenu;
