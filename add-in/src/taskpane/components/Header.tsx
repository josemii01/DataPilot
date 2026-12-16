import * as React from "react";
import { Image, Text, tokens, makeStyles } from "@fluentui/react-components";

export interface HeaderProps {
  title: string;
  logo: string;
  sheetName?: string;
}

const useStyles = makeStyles({
  welcome__header: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    paddingBottom: "30px",
    paddingTop: "32px",
    backgroundColor: tokens.colorNeutralBackground3,
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    boxSizing: "border-box",
    "@media (max-width: 350px)": {
      paddingTop: "16px",
      paddingBottom: "16px",
    },
  },
  logo: {
    borderRadius: "50%",
    objectFit: "contain",
  },
  title: {
    fontSize: tokens.fontSizeHero900,
    fontWeight: tokens.fontWeightRegular,
    color: tokens.colorNeutralForeground1,
    textAlign: "center",
    maxWidth: "100%",
    overflowWrap: "anywhere",
    wordBreak: "break-word",
    "@media (max-width: 350px)": {
      fontSize: tokens.fontSizeHero700,
    },
  },
  sheetName: {
    color: tokens.colorNeutralForeground2,
    maxWidth: "100%",
    overflowWrap: "anywhere",
    wordBreak: "break-word",
  },
});

const Header: React.FC<HeaderProps> = (props: HeaderProps) => {
  const { title, logo, sheetName } = props;
  const styles = useStyles();

  return (
    <section className={styles.welcome__header}>
      <Image className={styles.logo} width="90" height="90" src={logo} alt={title} />
      <h1 className={styles.title}>{title}</h1>
      {sheetName ? <Text className={styles.sheetName}>{sheetName}</Text> : null}
    </section>
  );
};

export default Header;
