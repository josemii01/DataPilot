# DataPilot — complemento Excel

Task Pane de Excel (Office Add-in) con React, TypeScript, Fluent UI y Recharts. Manifiesto XML; orientado a Excel de escritorio en Windows.

## Requisitos

- Node.js 20 LTS o superior.
- Microsoft Excel de escritorio (Windows).
- Cuenta Microsoft 365 o licencia de Office con complementos.

## Instalación

```bash
npm install
```

Si `npm` falla por certificados TLS en tu red, prueba:

```bash
set NODE_OPTIONS=--use-system-ca
npm install
```

## Certificado HTTPS de desarrollo

El servidor de desarrollo usa `https://localhost:3000`. La primera vez, instala y confía el certificado local:

```bash
npx office-addin-dev-certs install
```

Acepta instalar el certificado en el almacén de confianza cuando Windows lo pida.

## Ejecutar en Excel

```bash
npm start
```

Esto arranca el servidor webpack y registra el complemento para depuración en Excel. En la pestaña **Inicio**, abre el grupo **DataPilot** y pulsa **Abrir panel**.

Para detener la depuración:

```bash
npm stop
```

Solo servidor (sin lanzar Excel):

```bash
npm run dev-server
```

## Validar manifiesto

```bash
npm run validate
```

## Build de producción

```bash
npm run build
```

## Pruebas

Las pruebas viven en `tests/`, con la misma organización que `src/`.

```bash
npm test
```

## Estructura (`docs/ARCHITECTURE.md`)

- `src/taskpane/components/` — presentación (Fluent UI; Recharts en `ChartSection.tsx`; comparación de periodos en `PeriodsSection.tsx`; anomalías potenciales en `AnomaliesSection.tsx`; insights en `InsightsSection.tsx`; chat en `ChatSection.tsx`; formato numérico compartido en `formatNumber.ts`). No importa Office.js.
- `src/services/` — casos de uso ligeros (`findActiveSheet.ts`, `analyzeSheet.ts`, `profileSheet.ts`, `diagnoseQuality.ts`, `comparePeriods.ts`, `detectAnomalies.ts`, `explainInsights.ts`, `askQuestion.ts`), errores tipados (`sheetReadError.ts`, `analyzeRequestError.ts`, `profileRequestError.ts`, `qualityRequestError.ts`, `periodsRequestError.ts`, `anomaliesRequestError.ts`, `insightsRequestError.ts` y `chatRequestError.ts`, los siete últimos con `kind: "backend-unreachable"` y todos ellos también `"invalid-request"` cuando el motor devuelve un 4xx), validación compartida de evidencias (`insightResponse.ts`), reglas de lectura (`detectHeader.ts`, `findSheetTable.ts`) y reglas de gráficos (`recommendCharts.ts`, `generateChartData.ts`).
- `src/excel/` — adaptador Office.js (solo lectura) y clientes HTTP del backend (`httpAnalyze.ts`, `httpProfileSheet.ts`, `httpDiagnoseQuality.ts`, `httpComparePeriods.ts`, `httpDetectAnomalies.ts`, `httpExplainInsights.ts`, `httpAskQuestion.ts`).
- `src/shared/` — tipos del payload de la hoja (`sheetPayload.ts`), del análisis agrupado (`sheetAnalyze.ts`), del perfil (`sheetProfile.ts`), del diagnóstico de calidad (`sheetQuality.ts`), de la comparación de periodos (`sheetPeriods.ts`), de las anomalías (`sheetAnomalies.ts`), del informe y sus evidencias (`sheetInsights.ts`) y del chat (`chat.ts`).
- `src/taskpane/index.tsx` — raíz de composición.
- `tests/` — pruebas de Vitest (`*.test.ts` y `*.test.tsx`), con la misma organización que `src/` (`services/`, `excel/`, `shared/`, `taskpane/components/`, `taskpane/hooks/`) y `scaffold.test.ts` en la raíz. No se empaquetan en el build.

## Alcance actual

- El panel muestra un menú fijo arriba, con el logo y el nombre de la aplicación a la izquierda y siete secciones —Hoja, Perfil, Calidad, Anomalías, Periodos, Gráficos y Chat—. Las pestañas se centran respecto al ancho del panel; la barra ocupa el ancho completo, mientras que el contenido se limita a 800 px y queda centrado. Un botón luna/sol alterna entre modo claro y modo noche: la preferencia se guarda en `localStorage` con la clave `datapilot-theme-mode` y se conserva al reabrir el panel. Solo se muestra una sección a la vez y se conserva el estado de las demás. Las entradas que aún no están listas aparecen atenuadas. Con el pane estrecho (unos 320 px) la barra se sustituye por un botón «Menú» que despliega las mismas secciones.
- Las tablas de hoja, calidad, anomalías y periodos tienen encabezados con fondo, borde y negrita y filas alternas, con el texto de celdas y acciones centrado; las columnas se ajustan a su contenido. Solo la tabla de periodos usa columnas fijas y más padding para que no aparezca la barra horizontal. El espaciado de las filas se conserva. Periodos y gráficos dejan más espacio entre controles y resultados.
- En la sección de chat, los insights van debajo del chat. El chat ofrece preguntas recomendadas desde el inicio, antes de la primera respuesta; al pulsarlas pregunta con ese texto. Cuando el backend devuelve titulares, esas preguntas sugeridas sustituyen a las recomendadas.
- Los gráficos permiten elegir columnas X, Y, categoría y medida entre las compatibles con el perfil de la hoja y el tipo de gráfico.
- El chat conserva el historial durante la sesión del panel, presenta sugerencias derivadas del resumen como acciones separadas de las respuestas y admite seguimientos. Consulta valores categóricos con recuentos, fechas distintas, rankings, conteo de columnas, rango temporal, titulares y tres cifras derivadas del resumen: porcentaje de celdas vacías, periodo con mayor valor y suma de totales numéricos. Las listas muestran hasta 20 valores y avisan «y N más» cuando corresponde; las fechas no llevan recuentos. El modelo recibe evidencias seleccionadas, no filas de la hoja. Las acciones «Preguntar sobre esto» abren una pregunta prellenada desde una evidencia.
- El task pane se adapta al ancho disponible y evita el scroll horizontal; las tablas controlan su desbordamiento o envuelven sus celdas. Se comprueba con el panel estrecho, de unos 320 px, y al arrastrarlo a más ancho. Por debajo de unos 350 px, los botones y los inputs se apilan en una columna.
- Panel lateral que lee la hoja activa al abrirse con un tope de 50.000 filas o 500.000 celdas: muestra el rango con sus recuentos, una vista previa de la tabla (hasta 50 filas × 20 columnas) y la pregunta de encabezado cuando no hay certeza; si la hoja supera ese límite, el panel muestra «Hoja recortada» y trabaja con la parte leída; en hoja vacía o rango ilegible ofrece «Leer de nuevo».
- Permiso `ReadDocument`; no se escribe en la hoja.
- Con el backend arrancado (`https://localhost:8000`), la hoja leída se envía a `POST /analyze` —una sola petición con el payload completo (`values`, `text` y `formulas`) que devuelve perfil, calidad, anomalías y periodos—; las peticiones que envían datos de la hoja incluyen `hasHeader` (booleano que indica si la primera fila es encabezado): el panel pinta el perfil por columna (tipo, únicos y estadísticas) y el diagnóstico de calidad (resumen por tipo y tabla de incidencias con tipo, columna, fila y motivo, con un tope de 100 incidencias y «y N más» cuando hay más); «Reanalizar» vuelve a leer la hoja y repite el análisis; con el motor caído, muestra el aviso «Motor local no disponible» con «Reintentar».
- La sección de anomalías potenciales pide la detección al motor al leer la hoja, junto al perfil y la calidad: la calcula el backend y el panel solo pinta la respuesta. La tabla muestra de cada hallazgo el método como insignia, la columna («—» cuando va vacía), la fila, el valor, la desviación y el motivo, con un tope de 100 hallazgos y «y N más» cuando hay más; sin hallazgos, muestra el mensaje «La hoja no tiene anomalías potenciales.»; con el motor caído, la sección muestra el aviso «Motor local no disponible» con «Reintentar».
- La comparación de periodos llega en la respuesta de `POST /analyze` junto con perfil, calidad y anomalías: la calcula el motor y el panel solo pinta la respuesta. La medida por defecto usa la misma heurística que los gráficos (numérica de cardinalidad moderada); el selector «Medida» permite cambiar la columna y «Comparar con esta medida» llama a `POST /periods` con `measureColumnIndex`. Al leer la hoja, el periodo más reciente frente al anterior se muestra con la granularidad del selector (mes por defecto; también trimestre y año). El panel llama a `POST /periods` cuando el usuario cambia la granularidad o elige intervalos con «Comparar intervalos»; en ese caso recalcula con la nueva granularidad o los dos intervalos elegidos. La tabla muestra cada comparación con sus periodos, valores, filas y variaciones absoluta y porcentual, junto a las columnas de fecha y medida usadas; una hoja sin columna temporal válida o sin columna numérica no muestra comparaciones, y con ambas la comparación del periodo más reciente está siempre, con valor nulo y cero filas cuando ninguna fila aporta una cifra; con el motor caído, la sección muestra el aviso «Motor local no disponible» con «Reintentar».
- Con el perfil listo, la sección de gráficos recomienda un tipo según las columnas de la hoja y permite elegir entre los aplicables, por orden de prioridad: líneas, barras, circular, histograma y dispersión. Las series se calculan en el panel con `generateChartData.ts`, que ajusta la fila inicial de datos según `hasHeader` (fila 1 si hay encabezado, fila 0 si no): las líneas agregan por día sumando la medida antes de muestrear, y el eje X usa un eje temporal proporcional (`type="number"` con `scale="time"`) y un trazo `linear`; la dispersión aplica un muestreo uniforme que conserva el primero y el último punto; las barras prefieren una categoría de cardinalidad moderada (entre 2 y 50 valores) antes que una columna de identificadores; la heurística de medida prefiere una columna numérica con cardinalidad moderada (2–50) y, si ninguna cumple, cae a la primera numérica; el histograma usa un intervalo por valor distinto cuando hay 10 o menos valores únicos, y 20 intervalos por encima; el circular suma la medida por categoría en lugar de contar filas y solo se ofrece cuando hay una categórica con hasta 6 valores únicos. Recharts dibuja las series ya calculadas. El área de dibujo reserva margen derecho para que la última fecha del eje X no quede cortada. Cambiar de gráfico no pide nada al backend ni toca la hoja.
- La sección de insights envía solo `summaryReference` a `POST /insights` cuando se pulsa «Explicar resultados» (la misma referencia vigente que el chat): el motor devuelve conclusiones con las evidencias calculadas y el panel pinta cada frase con sus datos y una insignia que indica si la redacción vino del modelo local o del resumen. El chat envía a `POST /chat` la pregunta, la referencia vigente del resumen y, para los seguimientos, el contexto mínimo `previousEvidenceId` y `truncated`; no envía la rejilla ni el historial completo. `/analyze` devuelve una referencia inicial y `/periods` devuelve otra para la granularidad e intervalos solicitados. El panel bloquea el chat hasta disponer de la referencia vigente para la configuración activa, incluso al cambiar granularidad o intervalos. Las acciones «Preguntar sobre esto» prellenan la pregunta con una evidencia y la respuesta conserva el contexto de esa evidencia. El motor calcula de forma determinista todas las cifras disponibles que pide la pregunta; reconoce alias y compara dos meses nombrados solo si el resumen contiene evidencia coincidente. Las respuestas del modelo y las de respaldo siguen la misma plantilla —cifra con su etiqueta, fuente y hoja—, también cuando no hay cifra determinista: entonces se indican las cifras disponibles con esa misma forma. La plantilla se aplica al texto que se muestra, no solo a la instrucción enviada al modelo. El campo admite autocompletado de columnas del perfil y métricas soportadas, con un tope de 500 caracteres. La respuesta avisa si la hoja se leyó recortada. Ni `/insights` ni `/chat` reciben `formulas`: solo `POST /analyze` y `POST /quality` las usan. El chat acepta tres fuentes de respuesta: `modelo-local` (redactada por Ollama), `resumen-calculado` (cifras deterministas del motor) y `resumen-sin-cifra` (respaldo sin cifra determinista, etiquetada «Respuesta sin cifra determinista»). `fallbackReason` diferencia `sin-cifra-determinista`, `modelo-no-disponible` y `redaccion-rechazada`; el panel muestra etiquetas distintas para cada motivo y permite copiar la pregunta, respuesta, cifras y fuente del turno elegido. El modelo recibe para el chat solo las evidencias seleccionadas y como máximo dos titulares pertinentes; este límite del contexto del modelo no limita cuántas cifras disponibles puede responder el motor. Ni el informe ni el chat contienen las filas del libro. Con el motor caído, ambas secciones ofrecen «Reintentar», y si el motor rechaza la petición (por ejemplo, una pregunta de más de 500 caracteres, tope que el propio panel aplica) muestran «Petición no válida» o «Pregunta no válida» sin reintentos.

Basado en la plantilla [Office-Addin-TaskPane-React](https://github.com/OfficeDev/Office-Addin-TaskPane-React).
