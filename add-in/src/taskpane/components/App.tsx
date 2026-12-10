import * as React from "react";
import Header from "./Header";
import {
  Badge,
  Card,
  CardHeader,
  makeStyles,
  Text,
  Title3,
  tokens,
} from "@fluentui/react-components";
import { DataBarVertical24Regular } from "@fluentui/react-icons";

interface AppProps {
  title: string;
}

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
  intro: {
    color: tokens.colorNeutralForeground2,
    lineHeight: tokens.lineHeightBase300,
  },
});

const App: React.FC<AppProps> = (props: AppProps) => {
  const styles = useStyles();

  return (
    <div className={styles.root}>
      <Header logo="assets/logo-filled.png" title={props.title} message={props.title} />
      <div className={styles.content}>
        <Badge appearance="filled" color="success">
          Listo para analizar
        </Badge>
        <Text className={styles.intro}>
          DataPilot examinará la hoja activa con análisis estadístico y, más adelante, explicaciones en
          lenguaje natural. En esta versión solo se muestra el panel de bienvenida; no se leen datos ni se
          modifica el libro.
        </Text>
        <Card>
          <CardHeader
            image={<DataBarVertical24Regular />}
            header={<Title3>Próximo paso</Title3>}
            description="Lectura automática de la hoja activa (fase 2)."
          />
        </Card>
      </div>
    </div>
  );
};

export default App;