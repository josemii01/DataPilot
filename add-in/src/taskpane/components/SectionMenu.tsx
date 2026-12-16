import * as React from "react";
import { Button, Image, makeStyles, Text, tokens } from "@fluentui/react-components";
import { WeatherMoonRegular, WeatherSunnyRegular } from "@fluentui/react-icons";
import type { ThemeMode } from "../themeMode";
import { layoutSpacing } from "./layoutSpacing";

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
  themeMode?: ThemeMode;
  onToggleTheme?: () => void;
}

const useStyles = makeStyles({
  bar: {
    position: "sticky",
    top: 0,
    zIndex: 20,
    width: "100%",
    maxWidth: "100%",
    boxSizing: "border-box",
    padding: "10px 0 12px",
    backgroundColor: tokens.colorNeutralBackground1,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  inner: {
    position: "relative",
    display: "flex",
    alignItems: "center",
    width: "100%",
    maxWidth: "100%",
    minHeight: "44px",
    padding: `0 ${layoutSpacing.pagePadding}`,
    boxSizing: "border-box",
  },
  brand: {
    position: "relative",
    zIndex: 2,
    display: "flex",
    alignItems: "center",
    gap: "8px",
    flexShrink: 0,
    minWidth: 0,
    paddingRight: "8px",
    backgroundColor: tokens.colorNeutralBackground1,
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
    position: "absolute",
    left: layoutSpacing.pagePadding,
    right: "52px",
    display: "flex",
    flexWrap: "nowrap",
    justifyContent: "center",
    gap: layoutSpacing.stackTight,
    minWidth: 0,
    overflowX: "auto",
    paddingBottom: "2px",
    pointerEvents: "none",
    zIndex: 1,
    "@media (max-width: 350px)": {
      display: "none",
    },
  },
  tabWrap: {
    pointerEvents: "auto",
  },
  rightCluster: {
    position: "absolute",
    top: "50%",
    right: 0,
    zIndex: 2,
    display: "flex",
    alignItems: "center",
    gap: layoutSpacing.stackTight,
    transform: "translateY(-50%)",
    paddingRight: layoutSpacing.pagePadding,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  narrow: {
    display: "none",
    position: "relative",
    minWidth: 0,
    "@media (max-width: 350px)": {
      display: "block",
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

// Barra fija: marca a la izquierda; pestañas centradas respecto al ancho del panel.
const SectionMenu: React.FC<SectionMenuProps> = (props: SectionMenuProps) => {
  const {
    items,
    active,
    onSelect,
    logo,
    title,
    sheetName,
    themeMode = "light",
    onToggleTheme = () => undefined,
  } = props;
  const styles = useStyles();
  const [open, setOpen] = React.useState(false);

  const select = (id: string) => {
    onSelect(id);
    setOpen(false);
  };

  const renderItem = (item: SectionMenuItem) => (
    <span key={item.id} className={styles.tabWrap} title={item.enabled ? undefined : item.hint}>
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
        <div className={styles.rightCluster}>
          <Button
            size="small"
            appearance="subtle"
            aria-label={themeMode === "dark" ? "Activar modo día" : "Activar modo noche"}
            title={themeMode === "dark" ? "Modo día" : "Modo noche"}
            icon={themeMode === "dark" ? <WeatherSunnyRegular /> : <WeatherMoonRegular />}
            onClick={onToggleTheme}
          />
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
    </div>
  );
};

export default SectionMenu;
