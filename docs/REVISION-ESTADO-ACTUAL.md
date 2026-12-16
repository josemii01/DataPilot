# Revisión — estado actual (`main`)

Fecha: 16 de diciembre de 2026  
Commit: `5614db2` (`Merge pull request #42 from josemii01/staging`), alineado con `origin/main`.  
Sustituye el corte del 14 de diciembre de 2026. Complementa a [REVISION.md](REVISION.md) y [REVISION-GRAFICOS-RENDIMIENTO.md](REVISION-GRAFICOS-RENDIMIENTO.md). Esos informes cubren bucles de React, cifras del chat, orden y recorte de series, barras con identificadores, caché del resumen y envío de fórmulas; **aquí no se reiteran**.

Método: lectura del código en `main`; `pytest` y Vitest; sondas HTTP con Ollama (`qwen3.5-9b`) vía `backend/scripts/probe_revision_pending.py` (concurrencia de `/analyze` e `/insights`, calidad 2001×5, chat con referencia cacheada, `GET /health`); benchmark `JSON.stringify` en Node (50 000×5). Segunda pasada: caza de bugs **nuevos** en el código de #32/#36/#39 (chat cacheado, historial, copiar, comparación de meses), no solo reabrir la tabla del 14 de diciembre. Al empezar, Ollama no escuchaba en el puerto 11434; se arrancó `ollama serve` y el modelo por defecto del motor (`qwen3.5-9b`) estaba instalado.

**No se reabrió el task pane de Excel en esta pasada** (el escritorio no tenía el complemento visible). Lo que el 14 de diciembre se vio en vivo se contrasta con código, tests y sondas HTTP; el layout en WebView real queda como hueco explícito.

En `main` están fusionadas las issues **#29** (encabezado), **#30** (línea/eje), **#31** (payload y topes), **#32** (selector, historial, layout), **#36** (seguimientos y chat cacheado) y **#39** (alias, copiar, motivos de respaldo). Quedan abiertas **#37** (cierre de entrega) y lo residual que se lista abajo.

---

## Resumen

Los fallos críticos del informe del 14 de diciembre **ya no están en el código de `main`**: el encabezado viaja al motor y a los gráficos; hay un `POST /analyze`; las listas de incidencias se recortan en el panel; la línea agrega por fecha con eje temporal; el chat no reenvía la rejilla; el cero parafraseado se acepta.

Lo residual del 14 dic: `/insights` sigue mandando la hoja; periodos eligen la primera columna numérica; el JSON de calidad/anomalías sigue grande aunque la UI pinte 100 filas; el pane en Excel no se volvió a medir.

Bugs **nuevos** (caché del chat #36 e historial #32): un 404 de referencia caducada se pinta como «pregunta no válida»; el historial de otra hoja puede verse hasta la primera pregunta; «Copiar» pierde las cifras tras restaurar la sesión. La sonda «marzo vs abril» **no** es un bug: la fixture de ventas no tiene abril (marzo vs febrero).

Con el modelo local, marzo = 9, hoja = 32, facturación = 651,25. «¿Cuántas celdas vacías hay?» con evidencia 0 sale `modelo-local` («Hay 0 celdas vacías.»), no el respaldo.

---

## Hallazgos por gravedad

Estado respecto al corte del 14 de diciembre. 🟢 en la primera columna = cerrado en `main`.

| Nº | Problema | Gravedad entonces | Ahora |
|---|---|---|---|
| 1.1 | La confirmación de encabezado no llega al motor ni a los gráficos | 🟠 alta | **Cerrado (#29).** `hasHeader` obligatorio; no se llama a `/analyze` mientras el encabezado está `ambiguous`. |
| 1.2 | `generateChartData` ignora siempre la fila 0 | 🟡 media | **Cerrado (#29).** Recibe `hasHeader` y salta la fila 0 solo si hay cabecera. |
| 2.1 | La línea no agrega por fecha | 🟠 alta | **Cerrado (#30).** Suma la medida por instante y luego muestrea. |
| 2.2 | Eje X categórico e interpolación `monotone` | 🟡 media | **Cerrado (#30).** `XAxis type="number"` con `scale="time"` y trazo `linear`. |
| 2.3 | Primera columna numérica como Y / medida | 🟡 media | **Parcial.** Gráficos: heurística de cardinalidad + selector (#32). Periodos: sigue `_first_column_index(..., NUMERIC)`. |
| 2.4 | Circular = recuento de filas | 🟡 media | **Cerrado (#30/#32).** Suma la medida cuando hay columna numérica; selector de medida. |
| 2.5 | Parseo de fechas distinto en motor y gráfico | 🟡 media | **Parcial.** El gráfico rechaza seriales &lt; 61 y fechas imposibles; el texto `3/1/2026` sigue interpretándose día-primero. Locale EE. UU. no reprobado en Excel. |
| 3.1 | `values` y `text` se reenvían en 4–5 POST | 🟠 alta | **Parcial (#31/#36).** Lectura inicial: un `POST /analyze`. Chat: solo `summaryReference`. Insights: payload completo. |
| 3.2 | Calidad y anomalías sin tope de filas en la UI | 🟠 alta | **Cerrado en UI (#31).** Tope 100 + «y N más». El motor sigue devolviendo todas las incidencias (11 999 en la sonda). |
| 3.3 | Huella hashea toda la rejilla; dos hilos calculan dos veces | 🟡 media | **Cerrado el stampede (#31).** 12 `POST /analyze` en frío → **1** `profile_sheet`; 12 `/insights` → **1** `summarize`. La huella sigue siendo O(celdas) e incluye `address`. |
| 3.4 | `JSON.stringify` de la hoja en el hilo del panel | 🟡 media | **Mitigado (#31).** Worker `sheetJsonWorker`; si falla, el hilo del panel. Node: 50 000×5 ≈ **5 ms**, **1,20 MB**. |
| 3.5 | `address` del rango usado completo con datos recortados | 🟢 baja | **Cerrado.** Con recorte, `address` es el del rango recortado (`source.address`). |
| 4.3 | El modelo dice «no hay» sin el `0` y el chat cae al respaldo | 🟡 media | **Cerrado (#31 + sonda).** `_ZERO_SYNONYMS`; en vivo `modelo-local` con «Hay 0 celdas vacías.» |
| 4.4 | El add-in no es responsive | 🟡 media | **Código cerrado (#32); no revalidado en Excel.** Media queries, tablas recortadas, gráfico fluido. |
| 4.1 | Sin selector de columnas ni historial de chat | 🟢 baja | **Cerrado (#32).** |
| 4.2 | Catálogos duplicados add-in / backend | 🟢 baja | **Cerrado (#32).** Tests de contrato. |

Hallazgos **residuales** — cierre en código (16 dic 2026):

| Nº | Estado |
|---|---|
| 5.1 | **Cerrado.** `POST /insights` solo `summaryReference`; 404 si caduca. |
| 5.2 | **Cerrado.** Heurística de medida + selector en periodos; clave de caché con medida. |
| 5.4 | **Cerrado.** `issueCount` / `anomalyCount` y máximo 100 filas en JSON HTTP. |
| 5.5 | **Pendiente verificación manual en Excel** (pane ~320 px y ancho; chat, insights, periodos). |

Hallazgos **6.x** — cierre en código (16 dic 2026):

| Nº | Estado |
|---|---|
| 6.1 | **Cerrado.** 404 → `stale-summary`, «Analizar de nuevo», `SUMMARY_CACHE_SIZE=16`. |
| 6.2 | **Cerrado.** `syncSheet` al cargar la hoja. |
| 6.3 | **Cerrado.** `figures` del resumen en `sessionStorage` y Copiar. |

---

## 1. Encabezado y panel

### 1.1 — Encabezado hacia el análisis 🟢

`SheetPayloadRequest.hasHeader` es obligatorio. `App.tsx` no llama a `requestAnalyze` mientras `headerPending` (estado `ambiguous` y sin respuesta). Al responder, relanza `/analyze` con `hasHeader` y limpia informe, chat y periodos. `ChartSection` recibe el mismo flag.

**Solución aplicada (#29).** Contraste: tests de `App` (no perfilar hasta resolver; relanzar al cambiar la respuesta). No se repitió el pane en Excel.

### 1.2 — Gráficos respetan `hasHeader` 🟢

`generateChartData` usa `firstRow = hasHeader ? 1 : 0` en línea, barras, circular, histograma y dispersión.

---

## 2. Gráficos

Siguen generándose en el add-in (`recommendCharts.ts`, `generateChartData.ts`, `ChartSection.tsx`). Hay selector de tipo y de columnas X/Y/categoría/medida (#32). Tests de `ChartSection`.

### 2.1 — La línea agrega por fecha 🟢

`buildLineData` acumula `y` en un `Map` por `time` (suma) y después `sampleEvenly` (tope 200).

### 2.2 — Eje temporal y trazo lineal 🟢

`renderLineChart`: `type="number"`, `scale="time"`, `domain={["dataMin","dataMax"]}`, `Line type="linear"`.

### 2.3 — Medida: gráficos sí, periodos no 🟡

`recommendCharts` evita numéricas de cardinalidad extrema (identificadores). El usuario puede cambiar la medida en `ChartSection`.

`compare_periods.py` sigue tomando la primera columna `NUMERIC`. Una columna `id` delante de `unidades` sigue gobernando la comparación de periodos.

**Solución pendiente:** la misma heurística o el selector de periodos.

### 2.4 — Circular suma la medida 🟢

`buildPieData` suma la medida si hay columna numérica; el selector elige categoría y medida.

### 2.5 — Parseo de fechas más alineado, texto ambiguo igual 🟡

Gráfico: seriales &lt; 61 rechazados (`FIRST_TEMPORAL_SERIAL = 61`); `Date.UTC` se contrasta con año/mes/día para no aceptar 31/02. Texto: ISO o `dd/mm/yyyy` (día primero). Un `3/1/2026` escrito como texto sigue siendo 3 de enero. El locale de Windows EE. UU. **no** se reprobó en Excel.

### 2.6 — Limitaciones menores 🟢 / 🟡

- Selector de columnas: **hecho** (#32).
- Histograma: 20 intervalos, o tantos como valores distintos si hay ≤ 10 (`SMALL_HISTOGRAM_DISTINCT`).
- Dispersión: sigue muestreando por orden de puntos, no por densidad.
- Altura del gráfico: contenedor fluido en código; **no** se midió en el pane.
- Tests de `ChartSection`: **hechos**.

---

## 3. Rendimiento

### 3.1 — La rejilla ya no viaja 4–5 veces al leer 🟢 (insights 🟡)

Al leer: un `POST /analyze` (perfil, calidad, anomalías, periodos, `summaryReference`). Al cambiar granularidad: `POST /periods`. Chat: `POST /chat` con `summaryReference`, pregunta y contexto; **prohíbe** `values`/`text`/`formulas`.

`POST /insights` sigue aceptando el payload de siete campos (rejilla). Eso es el coste que queda para el informe.

**Dirección:** la misma referencia opaca que el chat, o reutilizar el resumen ya cacheado por `/analyze`.

### 3.2 — Tablas recortadas en UI; JSON completo en HTTP 🟢 / 🟢 baja

Panel: `MAX_ISSUES_SHOWN = 100` en calidad y anomalías, con «y N más».

Sonda: `POST /quality` **2 001×5** → **11 999** incidencias, `empty-cell=10 000`, **0,094 s**. El tope no está en el motor.

El freeze del DOM con decenas de miles de filas **sigue sin medirse** (el panel ya no pinta más de 100).

### 3.3 — Cálculo serializado por clave 🟢

`_reuse_or_compute` usa un candado por clave. Sonda: 12 hilos, caché fría, `POST /analyze` → **1** ejecución de `profile_sheet`, 12 HTTP 200. `POST /insights` → **1** `summarize_sheet`, 12 HTTP 200. Pytest de regresión: los cuatro análisis una vez.

La huella sigue hasheando nombre, `address`, `values`, `text`, dimensiones y `hasHeader`. Misma rejilla con `A1:E7` frente a `A1:E100000` → claves distintas.

### 3.4 — Serialización fuera del hilo de React (con respaldo) 🟢

`postJson` serializa en un Worker; si no hay Worker o falla, `JSON.stringify` en el hilo del panel. Timeout del fetch: 90 s.

**Medido:** 50 000×5 de enteros en Node ≈ **5 ms**, **1,20 MB** (el 14 dic, con celdas más pesadas, era ~9 ms / ~2,05 MB). No se inyectó `GrandeRecorte` en Excel.

### 3.5 — `address` del rango recortado 🟢

Si hay recorte, se carga `source.address` del rango redimensionado, no el `usedRange` completo. `rowCount` es el recortado; `truncation.usedRowCount` guarda el usado. Vitest de `officeJsFindActiveSheet` cubre recorte por filas y por celdas.

---

## 4. Chat con el modelo local

Sonda con `TestClient` y `create_app()` (el mismo `OllamaExplainer` que el servicio). Flujo actual: `POST /analyze` → `summaryReference` → `POST /chat` **sin** rejilla. Hoja de ventas de `backend/tests/conftest.py`. Cifras de referencia: marzo = 9 unidades, hoja = 32, facturación = 651,25.

| Pregunta | `source` | `fallbackReason` | Respuesta | Tiempo |
|---|---|---|---|---|
| «¿Cuántas unidades se vendieron en marzo?» | `modelo-local` | `null` | «Se vendieron 9 unidades en marzo.» | 11,58 s (primera; carga el modelo) |
| «¿Cuánto se facturó en total?» | `modelo-local` | `null` | 651,25 | 0,68 s |
| «¿Cuánto se vendió?» | `modelo-local` | `null` | 32 unidades | 0,52 s |
| «¿Cuál fue la facturación?» | `modelo-local` | `null` | 651,25 | 0,60 s |
| «¿Cuántas celdas vacías hay?» | `modelo-local` | `null` | «Hay 0 celdas vacías.» | 0,50 s |
| «¿De qué color es la hoja?» | `resumen-sin-cifra` | `sin-cifra-determinista` | titulares, sin modelo | 0,01 s |
| «¿Cuál es la media de unidades y de facturación?» | `resumen-calculado` | `null` | 5,33 y 108,54, sin modelo | 0,00 s |
| «¿Marzo vs abril en unidades?» | `resumen-sin-cifra` | `sin-cifra-determinista` | titulares, sin modelo | 0,01 s |

`GET /health` → 200. `POST /insights` en la misma hoja: `source=modelo-local` en 5,00 s, cinco conclusiones.

En el panel (#32/#36/#39): historial, chips, «Preguntar sobre esto», autocompletar columnas, copiar, `fallbackReason` (`sin-cifra-determinista` / `modelo-no-disponible` / `redaccion-rechazada`).

### 4.3 — Cero parafraseado 🟢

`figure_in_text` acepta `_ZERO_SYNONYMS` (`no hay`, `ninguna`, `cero`) cuando la evidencia es 0. La sonda con Qwen publicó «Hay 0 celdas vacías.» como `modelo-local`.

### 4.4 — Layout responsive en código, no revalidado en Excel 🟡

#32 añade `makeStyles` con contenedor a 100 %, `@media (max-width: 350px)` (pregunta y botones en columna), tope de filas en tablas. **No** se arrastró el pane en Excel el 16 de diciembre.

### 6.1 — Referencia caducada = «pregunta no válida» 🟠

`SUMMARY_CACHE_SIZE` es **4**. El quinto análisis distinto desaloja el resumen; `POST /chat` con la referencia vieja responde **404**. `postJson` trata todo 4xx como `invalid-request`. El pane muestra «Pregunta no válida» / «El motor ha rechazado la pregunta», no «vuelve a analizar». El detalle 404 del backend no llega a la UI.

**Solución:** mapear 404 de `/chat` a un estado propio (reanalizar) o agrandar/documentar la caché; no reutilizar el mensaje de validación de la pregunta.

### 6.2 — Historial de otra hoja hasta la primera pregunta 🟡

`useChat` restaura `sessionStorage` por `datapilot.chat.active-sheet`. `clear()` al leer de nuevo **no borra** turnos si `askedInPane` es falso (para no perder el historial al reabrir el pane). Si Excel tiene otra hoja activa, el texto del chat sigue siendo el de la hoja anterior hasta que se envía una pregunta (entonces sí se limpia por `sheetName`).

**Solución:** al cambiar `payload.sheetName`, descartar turnos que no coincidan, aunque aún no se haya preguntado en este montaje.

### 6.3 — Copiar sin cifras tras restaurar 🟢

`toStoredTurn` no guarda `figures` (a propósito: no persistir valores). Tras recargar el pane, las insignias desaparecen y `formatTurnForClipboard` omite el bloque «Cifras:». El texto de la respuesta sí se copia.

### 5.3 — «marzo vs abril» no es un fallo del «vs» 

La fixture `sales_payload` solo tiene ene–mar; el último periodo es **2026-03 vs 2026-02**. `_month_references` sí ve marzo y abril; `_compare_two_months` devuelve vacío porque **no hay evidencia de abril**. Los tests de #39 exigen exactamente eso (`abril y marzo` → `()`). En una hoja con abril, la frase especial sigue siendo el hueco de producto de #39 si no hay variación `latest` que cubra esos dos meses.

---

## 5. Mejoras

Hechas respecto al apartado 5 del 14 de diciembre:

1. Selector de columna X/Y/categoría/medida (#32).
2. Historial de chat y sugerencias (#32, persistencia en sesión).
3. Tests de contrato de catálogos (#32).
4. Tests de `ChartSection` (#32).
5. `GET /health` (#32).
6. Layout fluido en código (#32); falta la pasada visual en Excel.

Huecos que siguen (producto, no entrega #37):

1. Tratar el 404 de `/chat` como referencia caducada, no como pregunta inválida (6.1).
2. `/insights` con `summaryReference` como el chat (5.1).
3. Periodos: no usar la primera numérica si parece identificador (5.2).
4. No mostrar historial de otra hoja (6.2); Copiar con cifras tras restaurar (6.3).
5. Tope de incidencias en el JSON del motor (5.4) y revalidar el pane en Excel (5.5).

La entrega incluye bases documentales orientativas, Docker opcional, catálogo de la hoja demo y trazas locales del ciclo con Phoenix en `127.0.0.1`.

---

## 6. Prioridad propuesta

1. 404 de chat / caché de 4 resúmenes (6.1): el usuario cree que la pregunta está mal.
2. Historial cruzado de hojas (6.2).
3. Insights sin rejilla (5.1) y medida de periodos (5.2).
4. Revalidar el pane en Excel (5.5 / 4.4).
5. Cierre de entrega #37 (fuera del motor).

---

## 7. Qué se ha ejecutado

| Comprobación | Resultado |
|---|---|
| `git` `origin/main` | `5614db2`, 16 dic 2026 00:27 +0100 |
| Backend `pytest -q` | **583** pasan (14 dic: 519) |
| Add-in `npm test` (Vitest) | **350** pasan en **37** ficheros (14 dic: 225 / 28) |
| Vitest `officeJsFindActiveSheet` | incluido en la suite (recorte y `address` recortado) |
| `probe_revision_pending.py` | concurrencia `/analyze` e `/insights`, calidad 2001×5, chat+health+insights (sección 9) |
| Node `JSON.stringify` 50 000×5 | ~5 ms, ~1,20 MB |
| Ollama `qwen3.5-9b` | sección 4 (arrancado `ollama serve`; al inicio el puerto 11434 estaba cerrado) |
| Excel task pane | **no** (hueco 5.5) |

### Qué se sostiene (contraste hallazgo a hallazgo)

| Nº | ¿Se sostiene? | Cómo |
|---|---|---|
| 1.1 / 1.2 | **No como bug.** Código y tests del panel. Excel no reabierto. | `App.tsx`, `generateChartData`, Vitest |
| 2.1 | **No como bug.** Agregación por `time`. | `generateChartData.ts` + Vitest |
| 2.2 | **No como bug.** Eje temporal + `linear`. | `ChartSection.tsx` |
| 2.3 | **Parcial.** Gráficos cerrados; periodos abiertos. | `recommendCharts.ts`, `compare_periods.py` |
| 2.4 | **No como bug.** | `buildPieData` |
| 2.5 | **Parcial.** Seriales &lt; 61 alineados; texto `d/m/yyyy` día-primero. Locale EE. UU. sin Excel. | `temporalTime` |
| 3.1 | **Parcial.** Un `/analyze` + chat cacheado; insights con hoja. | routers + sonda |
| 3.2 | **UI no.** Motor sí envía 11 999. | sonda + `MAX_ISSUES_SHOWN` |
| 3.3 | **No como stampede.** 1 cálculo / 12 peticiones. Huella sigue O(celdas)+`address`. | sonda + `test_main.py` |
| 3.4 | **Mitigado en código.** Worker. Node ~5 ms. Sin `GrandeRecorte` en Excel. | `postJson.ts` + Node |
| 3.5 | **No como bug.** `address` recortado. | `officeJsFindActiveSheet.ts` |
| 4.3 | **No como bug.** Sonda `modelo-local` con 0. | Ollama + `_ZERO_SYNONYMS` |
| 4.1 / 4.2 | **Cerrados como producto.** | #32 |
| 4.4 | **Código sí, Excel no.** | #32 + hueco 5.5 |
| 5.3 | **No es bug** en la fixture (no hay abril). | Python `figures_for_question` |
| 6.1 | **Sí, en código.** 404 → `invalid-request`. | `postJson.ts`, `chat_router.py`, `SUMMARY_CACHE_SIZE=4` |
| 6.2 | **Sí, en código.** `clear()` no borra si `askedInPane` es falso. | `useChat.ts` |
| 6.3 | **Sí, en código.** `toStoredTurn` omite `figures`. | `useChat.ts`, `ChatSection.tsx` |

---

## 8. Task pane en Excel (16 dic 2026)

No hay sesión nueva del complemento. El 14 de diciembre el pane mostraba encabezado desfasado, cuatro POST, línea sobre `id`, circular por filas y layout roto. Eso **ya no es el código de `main`**. Hasta que alguien abra Excel con este commit, no se afirma que el WebView se lea bien a ~320 px.

Arranque esperado (sin reprobar): webpack `:3000`, motor `https://127.0.0.1:8000`, Ollama `qwen3.5-9b`; diálogo de depuración WebView al `npm start`.

---

## 9. Sondas de cierre (16 dic 2026)

### Concurrencia de caché (3.3)

`backend/scripts/probe_revision_pending.py` con un solo `create_app()` y 12 hilos (`UnavailableExplain` en analyze/insights concurrentes; chat con el explicador real):

| Ruta | Veces que corre el cálculo | HTTP 200 |
|---|---|---|
| `POST /analyze` (misma hoja, caché fría) | **1** `profile_sheet` | 12 |
| `POST /insights` (misma hoja, caché fría) | **1** `summarize_sheet` | 12 |

Interpretación: el stampede del 14 de diciembre (12 perfiles en frío) **no se reproduce**. El candado por clave espera al primer cálculo.

La huella incluye `address`: misma rejilla con `A1:E7` frente a `A1:E100000` → claves distintas.

### Calidad y rendimiento de payload (3.2 / 3.4)

- `POST /quality` con **2 001×5** (10 000 celdas vacías): **11 999** incidencias, resumen `empty-cell=10 000`, **0,094 s** (motor).
- Node: cuerpo **50 000×5** de enteros → `JSON.stringify` **~5 ms**, **~1,20 MB**.

### Chat cacheado y cero vacías (4.3, #36, #39)

Tras `POST /analyze`, las preguntas de la sección 4 **no** llevan `values`/`text`. Vacías = 0 → `modelo-local`. Dos cifras (media unidades y facturación) → `resumen-calculado` sin modelo. «marzo vs abril» → `sin-cifra-determinista` porque la fixture **no tiene abril** (último periodo 2026-03 vs 2026-02), no porque falle el token `vs`.

### Excel: `VentasLimpia` y `GrandeRecorte`

**No repetido.** El 14 dic: `GrandeRecorte` recortada a 5 000×100; análisis inicial a menudo «Motor local no disponible»; el chat no bloqueaba Excel. Con `/analyze` único y Worker, el fallo de timeout **puede** haber mejorado; no está medido.

### Límite explícito que queda fuera

- **Task pane real** en este commit (layout, encabezado, `GrandeRecorte`).
- **Freeze del DOM** con listas sin tope (la UI ya recorta a 100; el JSON sigue grande).
- **Locale regional de Windows** en EE. UU.
- **#37** (compliance, Docker, demo documentada, métricas de agentes).
