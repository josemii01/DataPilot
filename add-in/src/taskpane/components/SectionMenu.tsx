import * as React from "react";
import { Button, makeStyles, tokens } from "@fluentui/react-components";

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
}

const useStyles = makeStyles({
  bar: {
    position: "sticky",
    top: 0,
    zIndex: 20,
    display: "flex",
    alignItems: "center",
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    boxSizing: "border-box",
    padding: "8px 0",
    backgroundColor: tokens.colorNeutralBackground1,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  tabs: {
    display: "flex",
    flexWrap: "nowrap",
    justifyContent: "center",
    gap: "4px",
    width: "100%",
    overflowX: "auto",
    "@media (max-width: 350px)": {
      display: "none",
    },
  },
  narrow: {
    display: "none",
    justifyContent: "center",
    width: "100%",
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

const SectionMenu: React.FC<SectionMenuProps> = (props: SectionMenuProps) => {
  const { items, active, onSelect } = props;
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
  );
};

export default SectionMenu;
