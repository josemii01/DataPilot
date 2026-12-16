# Mapa de capas

Estas rutas son la única referencia válida para ubicar archivos. La plantilla se adapta al proyecto, nunca al revés.

Este fichero recoge decisiones estables y transversales del proyecto. Se escribe al crearlo y después solo cambia la parte afectada cuando una tarea cambia una de estas decisiones. Los detalles de cada tarea (nombres de operaciones, ficheros que toca, pasos de implementación) van en el plan de su issue.

DataPilot tiene **dos partes** que no se importan entre sí: el complemento Excel (`add-in/`) y el motor Python (`backend/`). Se comunican solo por HTTP JSON. La serialización del cuerpo JSON se delega a un worker (`add-in/src/excel/sheetJsonWorker.ts`, que recibe el cuerpo por `postMessage` y devuelve el texto); si el worker no está disponible o falla, `postJson.ts` respalda la serialización en el hilo del panel sin cambiar el `AbortController`, el plazo de 90 s ni el contrato HTTP. El contrato interno de lectura de la hoja es `{ sheetName, address, values, formulas, text, rowCount, columnCount, truncation? }`, leído con `getUsedRangeOrNullObject(true)`: celdas con valor del rango usado, con un tope de 50.000 filas o 500.000 celdas; si la hoja supera ese límite, el campo `truncation` indica el recorte y el panel muestra «Hoja recortada». Cuando la hoja se recorta (`add-in/src/excel/officeJsFindActiveSheet.ts`), `address` describe el rango realmente leído (`source.address`), `rowCount` es `keptRowCount` y `truncation.usedRowCount` conserva el total de filas de la hoja. `formulas` es obligatoria en el `SheetPayload` que lee el add-in, y `POST /analyze` (perfil + calidad + anomalías + periodos en una sola petición) la recibe junto con `text` y devuelve `summaryReference`; los clientes HTTP individuales la omiten salvo `POST /quality` (que también las necesita); `/profile`, `/periods`, `/anomalies` e `/insights` reciben payload HTTP sin fórmulas. `/periods` devuelve `summaryReference` para la granularidad e intervalos solicitados. `/chat` exige esa referencia y recibe la pregunta y contexto mínimo de evidencia opcional (`previousEvidenceId`, `truncated`), sin rejilla; devuelve 422 si falta la referencia o se combina con datos de hoja, y 404 si la referencia ya no está vigente. Las peticiones que incluyen datos de la hoja llevan `hasHeader` (booleano) para indicar si la primera fila es encabezado; cuando es `false`, el backend genera los nombres de columna como «Columna 1», «Columna 2», etc. El add-in se sirve por HTTPS; FastAPI habilita CORS. No hay base vectorial. SQLite (historial) queda fuera de este mapa en el MVP.

Principio de producto (no es una capa): **Python calcula; el LLM explica.** El modelo no decide qué es anormal, no cambia cifras y no responde con una cifra que Python no haya calculado, tampoco en el chat. Las celdas se tratan como datos, no como instrucciones. Una hoja activa por análisis. El libro no se modifica.

El alcance y los principios son los de [CONSTITUTION.md](CONSTITUTION.md); este documento no los reescribe, solo dice dónde va cada pieza.

Fases de producto: [FASES.md](FASES.md).

## Mapa de capas — add-in

Raíz de esta parte: `add-in/`. Intensidad **ligera**: presentación e infraestructura separadas; aplicación y dominio viven juntos en servicios.

| Rol | Ruta o glob | Notas |
| --- | --- | --- |
| Presentación | `add-in/src/taskpane/components/**`, `add-in/src/taskpane/taskpane.html`, `add-in/src/commands/**` | Task Pane, Fluent UI y Recharts. Confirmación de encabezados. Gráficos en sección propia tras el diagnóstico, con datos del perfil: tipo recomendado y los demás a petición del usuario. Comparación de periodos en sección propia (`PeriodsSection.tsx`): selector de granularidad e intervalos; pinta la tabla que devuelve el motor. Anomalías potenciales en sección propia (`AnomaliesSection.tsx`): pinta la tabla de hallazgos que devuelve el motor, con el método como insignia. Insights en sección propia (`InsightsSection.tsx`): botón «Explicar resultados», conclusiones con sus evidencias y procedencia de la redacción. Chat en sección propia (`ChatSection.tsx`): interfaz de pregunta y respuesta con preguntas recomendadas desde el inicio y sugerencias del resumen; el texto y la cifra los produce la aplicación. Los insights de `InsightsSection.tsx` se pintan debajo del chat. Formato numérico compartido en `formatNumber.ts`. No Office.js ni `fetch` al backend aquí. |
| Aplicación | `add-in/src/services/**` | Variante ligera: orquesta «leer hoja» (`findActiveSheet.ts`), «analizar hoja» (`analyzeSheet.ts` — perfil, calidad, anomalías y periodos en una sola petición `POST /analyze`), «perfilar hoja» (`profileSheet.ts`), «diagnosticar calidad» (`diagnoseQuality.ts`), «comparar periodos» (`comparePeriods.ts`), «detectar anomalías» (`detectAnomalies.ts`), «explicar resultados» (`explainInsights.ts`) y «responder pregunta» (`askQuestion.ts`); errores tipados `sheetReadError.ts`, `analyzeRequestError.ts`, `profileRequestError.ts`, `qualityRequestError.ts`, `periodsRequestError.ts`, `anomaliesRequestError.ts`, `insightsRequestError.ts` y `chatRequestError.ts` (los siete últimos con `kind: "backend-unreachable"` y todos ellos también `"invalid-request"` cuando el motor devuelve un 4xx); validación compartida de evidencias en `insightResponse.ts`; reglas de lectura `detectHeader.ts`, `findSheetTable.ts`; reglas de gráficos `recommendCharts.ts` y `generateChartData.ts`. Fusionada con dominio. |
| Dominio | `add-in/src/services/**` | Sin capa de dominio propia. El add-in no calcula calidad, periodos ni anomalías. |
| Infraestructura | `add-in/src/excel/**` | Adaptador Office.js (`Excel.run`, `usedRange`). Serialización de la rejilla en un worker dedicado (`sheetJsonWorker.ts`, que recibe el cuerpo por `postMessage` y devuelve el texto) con respaldo en el hilo del panel desde `postJson.ts` cuando `Worker` no existe o falla; `AbortController`, plazo de 90 s y contrato HTTP sin cambios. Clientes HTTP del backend (`httpAnalyze.ts`, `POST https://localhost:8000/analyze`; `httpProfileSheet.ts`, `POST https://localhost:8000/profile`; `httpDiagnoseQuality.ts`, `POST https://localhost:8000/quality`; `httpComparePeriods.ts`, `POST https://localhost:8000/periods`; `httpDetectAnomalies.ts`, `POST https://localhost:8000/anomalies`; `httpExplainInsights.ts`, `POST https://localhost:8000/insights`; `httpAskQuestion.ts`, `POST https://localhost:8000/chat`). No en `App.tsx`. |
| Shared | `add-in/src/shared/**` | Tipos del payload (`sheetPayload.ts`), del análisis agrupado (`sheetAnalyze.ts`), del perfil (`sheetProfile.ts`), del diagnóstico de calidad (`sheetQuality.ts`), de la comparación de periodos (`sheetPeriods.ts`), de las anomalías (`sheetAnomalies.ts`), del informe y sus evidencias (`sheetInsights.ts`) y del chat (`chat.ts`). Sin negocio. |
| Platform | `add-in/manifest.xml`, `add-in/webpack.config.js`, `add-in/babel.config.json` | Manifiesto XML, webpack, certificado HTTPS de desarrollo. |
| Raíz de composición | `add-in/src/taskpane/index.tsx` | `Office.onReady` y montaje de React. |
| Pruebas | `add-in/tests/**/*.test.ts`, `add-in/tests/**/*.test.tsx` | Vitest en entorno `jsdom` desde la fase de cierre: la lógica se prueba sin DOM y las pruebas de componente montan las secciones (`PeriodsSection`, `ChatSection`, `ChartSection`, `AnomaliesSection`) con `@testing-library/react`. Los tests viven en `add-in/tests/`, replicando las carpetas de `src`, y no junto al código de producción. |

## Mapa de capas — backend

Raíz de esta parte: `backend/`, ya creado en la fase 3 con las capas de la tabla. Intensidad **completa**. `backend/src/platform/**` queda vacío a propósito: no hay ajustes de proceso.

| Rol | Ruta o glob | Notas |
| --- | --- | --- |
| Presentación | `backend/src/presentation/**` | Routers FastAPI (`/analyze`, `/profile`, `/quality`, `/periods`, `/anomalies`, `/insights`, `/chat`), CORS, Pydantic de forma HTTP. `/analyze` recibe el payload completo (con `formulas` y `text`) y devuelve perfil, calidad, anomalías, periodos y `summaryReference` en una sola respuesta; acepta `measureColumnIndex` opcional. `/quality` y `/anomalies` devuelven resumen completo y listan como mucho 100 incidencias o anomalías con `issueCount` / `anomalyCount`. `/insights` exige solo `summaryReference` (404 si caduca). `/periods` devuelve `summaryReference` para granularidad, intervalos y medida; `/chat` exige `summaryReference` y recibe pregunta y contexto opcional (`previousEvidenceId`, `truncated`) sin rejilla; devuelve 422 si falta la referencia o se combina con datos de hoja, y 404 si ya no está vigente; sin Pandas ni Ollama. |
| Aplicación | `backend/src/application/**` | Orquesta: perfilar → calidad → periodos/anomalías → resumir (`summarize_sheet.py`, `build_summary.py`) → explicar (`explain_results.py`) o responder pregunta (`answer_question.py`). El resumen publica valores categóricos con recuentos, muestras de fechas y tres cifras derivadas —porcentaje de celdas vacías, periodo con mayor valor y suma de totales numéricos— usando datos ya calculados; limita las listas a 20 valores. Explicar es opcional si Ollama no está. El chat selecciona determinísticamente evidencias para valores, fechas, rankings, conteos, rangos, titulares y cifras derivadas, incluidas preguntas de seguimiento; Ollama redacta solo sobre las evidencias elegidas. Sin Ollama o si la redacción añade valores o cifras ajenos a ellas, el chat usa el resumen calculado. La plantilla compartida de `response_template.py` da la misma forma a la redacción del modelo y al respaldo, también sin cifra determinista. |
| Dominio | `backend/src/domain/**` | Reglas de calidad y anomalías; no inventar periodos sin columna temporal; atípico ≠ error; catálogo de errores; evidencias y reglas del resumen (`insight_summary.py`): cifras permitidas, lenguaje causal, selección determinista de las evidencias solicitadas y validación de valores, fechas, recuentos y cifras frente a las evidencias; puerto de explicación (`explanation.py`). |
| Infraestructura | `backend/src/infrastructure/**` | Pandas / NumPy. Adaptador LangGraph + Ollama (Qwen), el mismo para el informe y el chat: recibe el resumen estructurado para el informe y las evidencias elegidas y hasta dos titulares pertinentes para el chat (`ollama_explainer.py`); valida la salida con Pydantic y traduce fallos a `ExplanationUnavailable`. Un semáforo del adaptador limita las generaciones simultáneas por proceso según la configuración compartida. |
| Shared | `backend/src/shared/**` | Configuración tipada al arrancar: orígenes CORS, modelo/base URL de Ollama y `DATAPILOT_OLLAMA_MAX_CONCURRENT` (entero positivo; predeterminado 1 por proceso). Sin negocio. |
| Platform | `backend/src/platform/**` | Ajustes de proceso (logging de arranque). Vacío hasta que haga falta. |
| Raíz de composición | `backend/src/main.py` | Crea FastAPI, conecta casos de uso y adaptadores; registra métricas locales de `/insights` y `/chat`: `ollama_called` (llamada a Ollama), `ollama_responded` (Ollama respondió) y `explanation_accepted` (explicación aceptada), además de `num_predict`, duración y respaldo, sin incluir pregunta ni filas de la hoja. |
| Pruebas | `backend/tests/**` | Pytest. |

Python no importa Office.js. El add-in no importa Pandas.

## Framework

| Ruta impuesta | Rol | Restricción |
| --- | --- | --- |
| `add-in/manifest.xml` | Platform | Solo declaración del complemento (cinta, Task Pane, `ReadDocument`). Sin lógica. |
| `add-in/webpack.config.js` | Platform | Empaquetado y HTTPS local. Sin negocio. |
| `add-in/src/taskpane/index.tsx` | Raíz de composición | Delgado: `Office.onReady`, composición de adaptadores y casos de uso, y `render`. Sin lógica de negocio ni UI. |
| `add-in/src/taskpane/taskpane.html` | Presentación | Contenedor del panel. |
| `add-in/src/commands/**` | Presentación | Comandos de cinta; sin escribir en el libro. |
| `backend/src/main.py` | Raíz de composición | Arranque FastAPI e inyección. |
| `backend/src/presentation/**` | Presentación | Rutas HTTP delgadas: validar forma, un caso de uso, traducir error a JSON. |

React, Fluent UI y Recharts solo en presentación del add-in. FastAPI y Pydantic de transporte solo en presentación del backend. Office.js solo en `add-in/src/excel/**`. LangGraph y Ollama solo en infraestructura del backend.

## Intensidad y organización

- Intensidad:
  - add-in: ligera
  - backend: completa
- Organización: un solo dominio, solo por capa. Sin carpeta `modules/`.
- Nombres de archivo: concepto u operación de negocio (p. ej. `profile_sheet.py`), no `utils` ni `helpers` genéricos.
- Unidades por archivo: un caso de uso por archivo en aplicación; en presentación, un handler por operación.

## Estilo de los casos de uso

Funciones (una función o fábrica por caso de uso), el mismo estilo en add-in y backend (R-PAR-08).

## Vocabulario de operaciones

Casos de uso, métodos, rutas y clientes de API se nombran con verbos del negocio, sin nombres genéricos de CRUD ni verbos del protocolo cuando el negocio tiene un término propio (R-EST-09). El término de cada operación se toma de las que ya existen en el código; uno nuevo se fija en el plan de su tarea, no aquí (R-EST-10).

Intenciones de producto (referencia; los nombres exactos salen en cada issue): perfilar hoja, diagnosticar calidad, comparar periodos, detectar anomalías, resumir hoja, explicar resultados, reanalizar, responder pregunta sobre el resumen (chat). El informe y el chat no crean módulo ni carpeta: interfaz en presentación, caso de uso en aplicación, mismo adaptador Ollama en infraestructura; el informe entrega el resumen al modelo y el chat solo las evidencias elegidas y hasta dos titulares pertinentes.

- Verbo de lectura: `find`

## Errores de dominio

- Cómo se entregan (excepciones o valores de error): excepciones en Python (mecanismo natural del lenguaje). El adaptador del modelo lanza `ExplanationUnavailable` (`backend/src/domain/explanation.py`) cuando Ollama no responde o la salida no tiene la forma acordada; los casos de uso responden entonces solo con el resumen calculado. El add-in no calcula negocio; su adaptador de lectura lanza `SheetReadError` con los códigos `empty-sheet` (hoja vacía) e `invalid-range` (rango ilegible), y el panel los presenta.
- Dónde vive el catálogo: el catálogo de esta sección es el del backend, `backend/src/domain/errors`, que aún no existe; la excepción del explicador vive junto a su puerto en `backend/src/domain/explanation.py`. El add-in tiene los errores tipados de lectura, análisis agrupado, perfilado, diagnóstico de calidad, comparación de periodos, detección de anomalías, informe y chat en `add-in/src/services/`: `SheetReadError`, `AnalyzeRequestError`, `ProfileRequestError`, `QualityRequestError`, `PeriodsRequestError`, `AnomaliesRequestError`, `InsightsRequestError` y `ChatRequestError`; los siete últimos llevan `kind: "backend-unreachable"` y todos ellos también `"invalid-request"` para las respuestas 4xx del motor.
- `kind` además de VALIDATION, NOT_FOUND y CONFLICT: hoja vacía y rango ilegible como VALIDATION o NOT_FOUND; `"backend-unreachable"` e `"invalid-request"` en los siete clientes HTTP (análisis agrupado, perfilado, diagnóstico de calidad, comparación de periodos, detección de anomalías, informe y chat).
- Qué se hace fuera del dominio (protocolo, logs, trazabilidad): HTTP y cuerpo JSON de error solo en `backend/src/presentation/**`. Los logs no llevan secretos ni el contenido completo de la hoja. La causa se conserva al traducir (R-ERR-03). El cliente no recibe trazas internas (R-ERR-12).

Una sola forma en todos los módulos (R-ERR-05).

## Verificación de fronteras

### add-in

- Herramienta: ESLint `no-restricted-imports` en `add-in/.eslintrc.json` (presentación no importa `excel/`; shared no importa otras capas). El lint del add-in sigue siendo `office-addin-lint`.
- Comando: `npm run lint` desde `add-in/`.
- Instalación: ninguna extra; `no-restricted-imports` es una regla de ESLint y su configuración vive en `add-in/.eslintrc.json`. No se usa `eslint-plugin-import`.

### backend

- Herramienta: import-linter, contratos sobre `backend/src/**` definidos en `backend/.importlinter`.
- Comando: `cd backend && lint-imports`.
- Instalación: ya incluida en `backend/requirements.txt`.

El comando se ejecuta en verde desde la fase 3; la CI de fronteras entra en la fase de cierre (DP-10).

## Excepciones y decisiones

| Fecha | Regla | Decisión | Motivo |
| --- | --- | --- | --- |
| 2026-12-10 | R-GEN-05 | Add-in en variante ligera (servicios = aplicación + dominio). | El panel no contiene reglas de calidad ni anomalías; solo lee y muestra. |
| 2026-12-10 | R-EST-08 | `index.tsx` es raíz de composición y punto de arranque Office/React. | Lo impone el template de Office Add-in; el fichero se mantiene delgado. |
| 2026-12-10 | R-PRE-04 | El cliente HTTP del backend vive en infraestructura (`add-in/src/excel` o equivalente), no en componentes. | Evitar que la presentación importe transporte. |
| 2026-12-10 | R-DOM-01 | Pandas, LangGraph y Ollama no se importan desde dominio ni presentación. | Cálculo e I/O en infraestructura; el LLM no es dominio. |
| 2026-12-10 | R-EST-06 | Fronteras documentadas; CI más adelante. | El backend aún no existe; DP-10 cierra pruebas y verificación. |
| 2026-12-10 | — | SQLite y Docker fuera de este mapa. | Opcionales en la propuesta; no son capas del MVP. |
| 2026-12-10 | — | Gráficos con Recharts en el Task Pane. | La propuesta cita Plotly y Recharts; FASES.md fija Recharts. |
| 2026-12-10 | — | Gráficos recomendados en el diagnóstico y a petición del usuario. | La constitución pide ambos; Recharts los cubre sin capa nueva. |
| 2026-12-10 | — | El chat no crea módulo ni carpeta: interfaz en presentación, caso de uso en aplicación, mismo adaptador Ollama en infraestructura. | La constitución lo incluye como parte del alcance y no cambia las capas. |
| 2026-12-11 | R-EST-06 | `backend/` ya existe con sus capas; sus fronteras se verifican con `lint-imports` en verde. | La CI de fronteras sigue pendiente para la fase de cierre (DP-10). |
| 2026-12-12 | R-DOM-01 | El informe y el chat solo reciben el resumen estructurado; LangGraph y Ollama quedan en infraestructura con importación diferida. | El modelo nunca ve las filas y las librerías del modelo no son necesarias para calcular ni para probar el motor. |
| 2026-12-15 | — | El chat selecciona evidencias con `figures_for_question` sobre el resumen; las preguntas de seguimiento usan la evidencia anterior y las cifras solicitadas se resuelven sin modelo cuando están disponibles. Ollama redacta solo con las evidencias seleccionadas y su texto se valida antes de aceptarse. | Ninguna cantidad ni causa puede venir del modelo; sin Ollama la respuesta se compone desde las cifras calculadas y sus fuentes. |
| 2026-12-15 | — | `/analyze` calcula y cachea perfil, calidad, periodos, anomalías y resumen; devuelve `summaryReference`, que identifica la huella de la rejilla, la granularidad y los intervalos. `/periods` calcula y cachea el resumen para la granularidad e intervalos solicitados y devuelve su referencia. `/chat` resuelve una referencia vigente sin recibir ni reconstruir la rejilla; devuelve 422 si falta la referencia o se combina con datos de hoja y 404 si la referencia ya no está vigente. `/insights` reutiliza los resultados cacheados y reconstruye el resumen desde el payload sin fórmulas solo cuando falta en caché. La calidad cacheada conserva `reads_formulas`: si se calculó sin fórmulas y llega una petición con fórmulas se recalcula; si se calculó con fórmulas se reutiliza. | La caché guarda hasta 4 entradas con acceso serializado por clave; la referencia no expone la rejilla ni acepta cifras manipuladas por el cliente. No hay historial (SQLite queda fuera de alcance). |
| 2026-12-15 | — | La granularidad y los intervalos forman parte de la clave y la referencia del resumen; `/insights` los recibe con valores por defecto `month` y nulos, y `/chat` responde solo con la configuración representada por la referencia vigente. El panel espera una referencia de `/analyze` o `/periods` al cambiar la configuración antes de permitir otra consulta. La cifra de una conclusión se valida contra sus propias evidencias, las palabras clave se comparan por palabra completa y una pregunta que no nombra evidencia no elige columna arbitraria. | El informe y el chat coinciden con la tabla de periodos del panel, no atribuyen cifras de otras evidencias ni confunden media y mediana ni fechas con números. |
| 2026-12-16 | — | El adaptador de Ollama limita generaciones concurrentes por proceso con `DATAPILOT_OLLAMA_MAX_CONCURRENT` (predeterminado 1). La raíz de composición registra métricas locales de `/insights` y `/chat` sin contenido de preguntas ni filas. | Evitar concurrencia no acotada dentro de un proceso y poder observar el uso, la duración y el respaldo sin registrar contenido de la hoja. |
| 2026-12-12 | — | Modelo local por defecto `qwen3.5-9b`, importado en Ollama desde su GGUF. | Sustituye al `qwen2.5:7b` propuesto antes; se mantiene `DATAPILOT_OLLAMA_MODEL` para elegir otro. |
| 2026-12-12 | — | La cifra del chat sale de reglas por tipo de dato y por columna nombrada; las etiquetas de periodos llevan la medida y solo su parte generada por el motor puede respaldar cifras; el informe conserva las conclusiones válidas del modelo y su respaldo es un subconjunto representativo; un 4xx del motor llega al panel como petición no válida, no como motor caído. | Las preguntas ambiguas no devuelven columnas arbitrarias, un encabezado numérico no puede inyectar cifras permitidas y una conclusión inválida no tira el informe entero. |
| 2026-12-12 | — | Fechas y periodos nunca cuentan como cifras; el total de una pregunta nombra columna o se responde con lo disponible; un «total» sin más responde la suma de la hoja solo si hay una única columna sumada, y si no, el respaldo lista los totales. | La fecha escrita en dd/mm/aaaa no se rechaza como cifra inventada y el chat no responde una columna con la suma de otra. |
| 2026-12-12 | — | Las etiquetas de trimestre y año no generan cifras permitidas; la cifra del chat se compara numéricamente con el valor mostrado (coma o punto, ceros de relleno); el perfil añade la suma de cada columna numérica para el total por columna; los titulares del respaldo eligen la estadística representativa de cada origen. | El modelo no puede colar el número de trimestre ni el año, y la redacción del chat no se tumba por el formato de la cifra. |
| 2026-12-12 | — | Una pregunta que nombra algo sin respaldo en el resumen no recibe cifra; los métodos de anomalía tienen regla propia antes que la media; las palabras genéricas de las etiquetas no deciden recuentos por posición. | «Total de columnas» no se responde con la suma de unidades, «anomalías por IQR» da las del método y «valores únicos» sin columna no elige una al azar. |
| 2026-12-13 | — | Las reglas de suma por periodo comprueban la columna nombrada y reconocen el vocabulario del selector de granularidad (mes, trimestre, año); la variación absoluta y los tipos y categorías de calidad tienen regla y aparecen en el respaldo. | Una suma por periodo no se responde con otra columna ni con la de toda la hoja, y el chat alcanza todas las cifras que el panel enseña. |
| 2026-12-13 | — | La regla específica de modified z-score va antes que la genérica, el vocabulario de periodos se normaliza sin acentos (`ano`), las palabras de alcance no bloquean una cifra y el filtro causal cubre las construcciones habituales; el respaldo del chat no muestra la dirección del rango. | El chat no confunde métodos, responde por año y filas de toda la hoja, y no acepta causas redactadas por el modelo. |
| 2026-12-13 | — | El texto del modelo no puede invertir la dirección de una variación; sin cifra determinista el chat responde desde el resumen en vez de publicar una opinión; el respaldo lista los totales por columna y el informe exige la cifra de la evidencia citada. | Ni el chat ni el informe muestran afirmaciones que las cifras calculadas contradigan o que no estén respaldadas por ellas. |
| 2026-12-13 | — | «Último mes/trimestre/año» gana sobre el intervalo cuando ambos están en el resumen; un «total» sin columna ni periodo da la suma única de la hoja o deja que el respaldo liste las sumas; la granularidad nombrada que el resumen no tiene se responde sin cifra, con las alternativas visibles. | El chat no contradice la tabla de periodos ni inventa una granularidad que el resumen no calculó. |
| 2026-12-13 | — | El texto de fecha se parsea con `strptime` en vez de `pd.to_datetime` por celda; el resumen se cachea por huella de la rejilla, decisión de encabezado, granularidad e intervalos (4 entradas); el chat no llama al modelo sin cifra y registra por qué cae al respaldo; las preguntas toleran sinónimos y plurales; `profile.row-count` cuenta filas de datos; el panel separa peticiones en hooks y descarta respuestas tardías; los clientes HTTP comparten `postJson`; CI ejecuta pytest, lint, fronteras, Vitest, typecheck y build. | Hojas de 10.000 filas se resumen en ~1,8 s y una segunda pregunta sobre la misma hoja tarda ~70 ms; el panel no mezcla respuestas de hojas o configuraciones distintas. El chat acepta tres fuentes: `modelo-local`, `resumen-calculado` y `resumen-sin-cifra` (esta última se etiqueta «Respuesta sin cifra determinista»). |
| 2026-12-13 | — | El chat reconoce las voces de venta («se vendieron», «facturó») para las cifras por periodo y la suma de la hoja, y acepta «varió» como «cambió»; la variación exige la granularidad nombrada y el respaldo ofrece cifras sin afirmar que faltan. | Las preguntas naturales de venta no se quedan sin cifra cuando el resumen la tiene, y el chat no responde con una granularidad que no calculó. |
| 2026-12-14 | — | Los nombres de mes y el año en número cuentan como periodo: si el resumen no tiene ese periodo, la pregunta se queda sin cifra en vez de responder la suma de la hoja; «facturación» y «se vendió» sin periodo responden el total de su columna. | El chat no responde con la hoja entera a una pregunta por un mes concreto ni confunde el total de una columna con el de otra. |
| 2026-12-14 | — | `Settings` no incluye host ni puerto: uvicorn los recibe por línea de comandos y ninguna variable de entorno los cambia. | Eran campos que nadie consultaba y prometían un arranque que no cambiaban. |
| 2026-12-14 | R-EST-06 | Vitest con entorno `jsdom` y glob `*.test.tsx` para pruebas de componente del add-in. | Las pruebas de `PeriodsSection`, `ChatSection` y `ChartSection` montan componentes React y necesitan un DOM mínimo; `jsdom` lo provee sin salir del entorno Vitest. |
| 2026-12-14 | — | Un mes nombrado junto al año exige que coincidan los dos en la etiqueta del periodo. | «Marzo de 2025» no se responde con la cifra de marzo de 2026: una cifra de otro año no es la pedida. |
| 2026-12-16 | — | `/insights` solo por `summaryReference`; calidad y anomalías limitan el JSON a 100 filas; la medida de periodos usa heurística alineada con gráficos y entra en la clave del resumen; la caché de resúmenes admite 16 entradas. El panel distingue referencia caducada en el chat y persiste cifras del resumen en la sesión. | Cierra hallazgos 5.1, 5.2, 5.4 y 6.1–6.3 de la revisión del 16 dic. |
| 2026-12-14 | — | Los tests del add-in se mueven a `add-in/tests/**`, replicando las carpetas de `src`, en vez de vivir junto al código; Vitest los descubre ahí. | Una carpeta única de pruebas, como `backend/tests`, separa el código de producción del de verificación y deja el `include` de Vitest en un solo glob. |
| 2026-12-16 | — | El resumen expone listas acotadas de valores categóricos y fechas, además de tres evidencias derivadas (porcentaje de celdas vacías, periodo con mayor valor y suma de totales numéricos); el chat selecciona valores, rankings, conteos, rangos, titulares y cifras calculadas, y valida la redacción frente a las evidencias. | El chat consulta solo el resumen calculado: no envía filas al modelo ni permite añadir valores o cifras sin respaldo. |
