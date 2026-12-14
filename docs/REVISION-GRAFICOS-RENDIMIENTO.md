# Revisión de gráficos, respuestas, bugs y rendimiento — DataPilot

Fecha: 14 de diciembre de 2026
Base revisada: rama `staging` en el commit `99f8192`.
Complementa a [REVISION.md](REVISION.md), que cubre el bucle de periodos y el chat de forma general. Este informe comprueba cuáles de sus hallazgos siguen vigentes y añade los de gráficos, rendimiento y bugs nuevos.

---

## Resumen

1. **El panel puede quedarse en un bucle de relectura de la hoja.** `readSheet` depende de objetos que los hooks recrean en cada render. Es el hallazgo más grave y no aparecía en el informe anterior.
2. **El chat sigue devolviendo cifras equivocadas con apariencia correcta.** «¿Cuántas unidades se vendieron en marzo?» responde 32 (la suma de toda la hoja); la respuesta correcta es 9.
3. **Los gráficos dibujan mal algunas series.** Las líneas no se ordenan por fecha, y en líneas y dispersión se pierde la parte final de la hoja. Las barras eligen una columna de identificadores si aparece antes que la categoría útil.
4. **El rendimiento escala mal.** Cada hoja se envía entera a seis peticiones, y el informe recalcula análisis que el panel ya tiene.

### Qué se ha verificado

| Comprobación | Resultado |
|---|---|
| Tests del backend (`pytest`, venv del proyecto) | 489 pasan |
| Sonda del chat con la hoja de ventas de la fixture y el explicador desconectado | Confirma los fallos de meses, «facturó» y «vendió» (sección 4) |
| Sonda de rendimiento con 20.000 filas × 5 columnas (≈2,1 MB de JSON) | Medidas en la sección 6 |
| Sonda de gráficos con Vitest sobre `generateChartData` y `recommendCharts` | Confirma la línea desordenada y la columna de IDs (sección 3) |
| Reproducción mínima del patrón de `App.tsx` con `react-dom` en jsdom | El proceso agota la memoria en 200 ms (sección 2) |

No se ha ejecutado el complemento dentro de Excel ni la suite de Vitest completa. El bucle de relectura está confirmado en su patrón, pero conviene confirmarlo en Excel antes de cerrar la issue.

---

## 1. Hallazgos por gravedad

| Nº | Problema | Gravedad | Área |
|---|---|---|---|
| 2.1 | Bucle de relectura de la hoja en `App.tsx` | 🔴 crítica | React |
| 2.2 | Bucle de render de periodos (ya en REVISION 1.1) | 🔴 crítica | React |
| 4.1 | Nombres de mes → suma de toda la hoja (ya en REVISION 2.1) | 🔴 crítica | Respuestas |
| 3.1 | Línea sin ordenar por fecha | 🟠 alta | Gráficos |
| 3.2 | Línea y dispersión muestran solo las primeras 200 filas | 🟠 alta | Gráficos |
| 3.3 | Barras con columna de identificadores | 🟠 alta | Gráficos |
| 4.2 | «facturó en total» y «vendió» sin cifra (REVISION 2.2 y 2.3) | 🟠 alta | Respuestas |
| 2.3 | El «Reintentar» del chat pierde la granularidad (REVISION 1.2) | 🟠 alta | React |
| 6.1 | Se envía la hoja entera en seis peticiones y se duplica el cálculo | 🟠 alta | Rendimiento |
| 6.2 | Lectura sin tope de tamaño de la hoja | 🟡 media | Rendimiento |
| 4.3 | Respuesta de respaldo etiquetada como «Cifra calculada por el motor» | 🟡 media | Respuestas |
| 4.4 | «media de unidades y de facturación» responde una sola cifra, sin aviso | 🟡 media | Respuestas |
| 2.4 | Cambiar la granularidad borra la pregunta escrita | 🟡 media | React |
| 6.3 | Caché del resumen de 8 hojas completas en memoria | 🟡 media | Rendimiento |
| 6.4 | `ChatOllama` y el grafo se crean en cada llamada | 🟢 baja | Rendimiento |
| 7.1 | `DATAPILOT_HOST` y `DATAPILOT_PORT` no se usan | 🟢 baja | Configuración |

---

## 2. Bucle de relectura y de render (React)

### 2.1 — `readSheet` se recrea en cada render y vuelve a leer la hoja 🔴

**Qué pasa**: `readSheet` (`add-in/src/taskpane/components/App.tsx:281-305`) lista como dependencias `insights`, `chat` y `periods`. Los tres hooks devuelven un objeto literal nuevo en cada llamada (`useChat.ts`, `useInsights.ts`, `usePeriods.ts`), así que `readSheet` cambia de identidad en cada render. El efecto `React.useEffect(() => { void readSheet(); }, [readSheet])` (`App.tsx:307-309`) se vuelve a ejecutar en cada render.

Cada ejecución hace `setStatus("reading")`, `setPayload(null)` y `loadSheet()`, y después lanza perfilado, calidad y anomalías. Cada cambio de estado provoca un render nuevo, y el ciclo no termina.

**Evidencia**: reproducción mínima con el mismo patrón (hook que devuelve objeto nuevo, `useCallback` que depende de él, `useEffect` que lo llama). En 200 ms el contador de lecturas crece sin límite y el proceso de pruebas se queda sin memoria (`FATAL ERROR: Ineffective mark-compacts near heap limit`).

**Por qué no lo detecta el CI**: no hay pruebas que monten `App`.

**Solución**: devolver objetos estables desde los hooks, o usar solo las funciones que hacen falta como dependencias.

```tsx
// useChat, useInsights y usePeriods: memorizar el objeto de retorno
return React.useMemo(
  () => ({ answer, status, question, setQuestion, ask, retry, clear }),
  [answer, status, question, ask, retry, clear]
);
```

Y en `App.tsx`, leer solo `clear` de cada hook:

```tsx
const { clear: clearInsights } = insights;
const { clear: clearChat } = chat;
const { clear: clearPeriods } = periods;
// ...dentro de readSheet, usar clearInsights(), clearChat(), clearPeriods()
// y en las dependencias: [loadSheet, requestAnomalies, requestProfile, requestQuality, clearInsights, clearChat, clearPeriods]
```

Hay que hacer lo mismo con `comparePeriodsSection` y `askChatSection`, que también dependen de objetos de hook.

### 2.2 — Bucle de render de periodos 🔴

Ya descrito en REVISION 1.1, sigue vigente con las mismas líneas:

- `App.tsx:274-279`: `comparePeriodsSection` depende de `periods`, que es un objeto nuevo en cada render.
- `PeriodsSection.tsx:122-123`: `useEffect(() => onCompare(...), [granularity, onCompare])` se ejecuta en cada render.

La solución de REVISION 1.1 sigue siendo válida y se puede aplicar junto con la de 2.1.

### 2.3 — «Reintentar» del chat pierde la granularidad 🟠

`App.tsx:518` sigue siendo `onRetry={() => chat.retry(payload)}`, sin `periods.options`. El reintento de insights sí pasa las opciones (`App.tsx:504`).

**Solución**: `onRetry={() => chat.retry(payload, periods.options ?? undefined)}`.

### 2.4 — Cambiar la granularidad borra la pregunta escrita 🟡

`usePeriods.ts:30` llama a `onChanged()`, que en `App.tsx:220-223` ejecuta `chat.clear()`. `useChat.clear` (`useChat.ts:17-23`) hace `setQuestion("")`. Si el usuario escribe una pregunta, cambia de «Mes» a «Año» y pulsa «Preguntar», la pregunta desaparece sin aviso.

**Solución**: que `clear` de la respuesta no toque `question`; el campo solo se limpia al enviar.

---

## 3. Gráficos

Los gráficos se generan en el add-in (`generateChartData.ts`, `recommendCharts.ts`, `ChartSection.tsx`) a partir de la rejilla de la hoja. No pasan por el backend.

### 3.1 — Línea sin ordenar por fecha 🟠

**Evidencia** (sonda con Vitest): una hoja con fechas `2026-03-01`, `2026-01-01`, `2026-02-01` produce los puntos en ese mismo orden. El gráfico sube y baja en vez de dibujar la evolución.

**Causa**: `buildLineData` (`generateChartData.ts:162-186`) recorre las filas en orden de aparición y no ordena por el valor de la fecha. Además, el eje X usa el texto de la celda (`displayText`), así que Recharts lo trata como eje de categorías con espaciado uniforme, aunque las fechas no estén espaciadas de forma uniforme.

**Solución**: ordenar por el valor temporal (número de serie de Excel o fecha ISO) antes de tomar los puntos, y usar un eje temporal o indicar que el eje es ordinal.

### 3.2 — Línea y dispersión muestran solo las primeras 200 filas 🟠

`generateChartData.ts:180` y `:299` hacen `points.slice(0, 200)`. En una serie temporal de 2.400 días, el gráfico enseña el inicio de la serie y oculta el final, que suele ser lo que interesa. El aviso «se muestran 200 de 2400 puntos» (`ChartSection.tsx:80-87`) no dice qué parte queda fuera.

**Solución**: muestrear uniformemente, o agregar por periodo cuando la columna sea temporal, y dejar claro en el aviso qué intervalo se muestra.

### 3.3 — Barras eligen una columna de identificadores 🟠

**Evidencia** (sonda con Vitest): una hoja con `cliente` (40 valores distintos), `producto` (2 valores) e `importe`. La recomendación elige `cliente` como categoría y el gráfico muestra los 10 mayores «clientes» de 40. La columna `producto` sería una comparación más útil.

**Causa**: `recommendCharts.ts:53` toma la primera columna categórica sin mirar su cardinalidad. La circular sí la limita (`findCategoryWithAtMost`, `PIE_MAX_CATEGORIES = 6`), pero las barras no.

**Solución**: preferir la categórica con cardinalidad moderada (por ejemplo, entre 2 y 50) y, si no hay ninguna, avisar. Un selector de columna dejaría elegir a la persona.

### 3.4 — Limitaciones menores 🟢

- `ChartSection.tsx` solo permite cambiar el tipo de gráfico, no la columna. La recomendación queda fija a la primera columna que cumpla el tipo.
- El aviso de recorte no aparece para la circular, aunque no tiene límite de categorías.

---

## 4. Respuestas (chat e informe)

Las respuestas salen de `answer_question.py`, `explain_results.py` e `insight_summary.py`. La sonda usó la hoja de ventas de la fixture (`backend/tests/conftest.py`) con el explicador desconectado, así que solo mide el motor determinista.

| Pregunta | Respuesta actual | Esperado | Estado |
|---|---|---|---|
| «¿Cuántas unidades se vendieron en marzo?» | `Suma de unidades en toda la hoja: 32` | 9 | ❌ cifra equivocada |
| «¿Cuántas unidades se vendieron en enero?» | 32 | 17 | ❌ cifra equivocada |
| «¿Cuánto se facturó en total?» | Listado genérico, sin cifra | 651,25 | ❌ falso negativo |
| «¿Cuánto se vendió?» | Listado genérico | 32 | ❌ falso negativo |
| «¿Cuál fue la facturación?» | Listado genérico | 651,25 | ❌ falso negativo |
| «¿Cuánto se vendió en 2026?» | Listado genérico | — | ❌ falso negativo |
| «¿Cuánto se vendió el año pasado?» | Listado genérico | — | ❌ falso negativo |
| «¿Cuál es la media de unidades y de facturación?» | `Media de unidades: 5.33` | Las dos medias | ❌ responde una sola, sin aviso |
| «¿Cuál es el total de marzo?» | Listado genérico | — | ✅ seguro, pero no responde |
| «¿Cuál es el total de unidades?» | `Suma de unidades en toda la hoja: 32` | 32 | ✅ |
| «¿Cuál es la mediana de facturación?» | `Mediana de facturación: 105.12` | 105,12 | ✅ |

### 4.1 — Nombres de mes y de año devuelven la suma de toda la hoja 🔴

Ya descrito en REVISION 2.1 y comprobado en esta revisión. «marzo» no está en el vocabulario de periodos (`_mentions_period`, `insight_summary.py:304-309`), así que la pregunta cae en la regla de total sin columna (`insight_summary.py:617-621`). Es el fallo que más afecta a la confianza: responde con una cifra segura y equivocada.

**Solución**: si la pregunta nombra un mes o un año que el resumen no tiene como periodo, devolver `None`. Con meses que sí existen, responder con su periodo.

### 4.2 — Verbos de venta y facturación sin respaldo 🟠

Confirmado para «facturó en total» (regla de total antes que la de facturación, `insight_summary.py:612-621` y `:665-671`), para «vendió» a secas (no hay regla de respaldo para `_VENDER_VERBS`) y para «facturación» como sustantivo.

**Solución**: como en REVISION 2.2-2.4. La regla de «total» no debe cortar la búsqueda cuando la pregunta trae un verbo de venta.

### 4.3 — Respuesta de respaldo etiquetada como cifra calculada 🟡

Cuando no hay cifra, `_from_summary(summary, question, None)` (`answer_question.py:68`) devuelve un listado de titulares con `source=resumen-calculado`. El panel lo muestra con la etiqueta «Cifra calculada por el motor» (`ChatSection.tsx`, `SOURCE_LABELS`), aunque no haya ninguna cifra.

**Solución**: añadir una fuente o un indicador de «sin cifra determinista», como sugiere REVISION 3.3.

### 4.4 — Varias estadísticas en una pregunta 🟡

`asks_multiple_figures` (`insight_summary.py:827-835`) cuenta tipos de estadística, no columnas. «la media de unidades y de facturación» tiene un solo tipo, así que responde solo la media de unidades, sin aviso.

**Solución**: contar también columnas nombradas, o detectar «y» entre columnas y avisar que solo se responde una.

### 4.5 — Informe y chat sin modelo 🟢

Sin Ollama, el informe y el chat se componen solo con el resumen, como se espera. No se ha encontrado un caso donde la salida del modelo llegue sin validar a la pantalla: `explain_results.py` y `answer_question.py` comprueban cifras, causas y evidencias antes de aceptarla.

---

## 5. Otros bugs

- **Respuesta de respaldo sin titulares**: si el resumen no tiene titulares, `_from_summary` (`answer_question.py`, rama sin cifra) produce «puedo responder con estas cifras: .». Se deduce del código; no se ha reproducido con una hoja real.
- Los bugs de hooks y de render están en la sección 2.

---

## 6. Rendimiento

### 6.1 — Medidas con 20.000 filas

Sonda con el backend en TestClient, Python 3.11 del venv del proyecto, hoja de 20.001 filas × 5 columnas, JSON de 2,1 MB, explicador desconectado.

| Petición | Tiempo |
|---|---|
| `/profile` | 1,09 s |
| `/quality` | 1,31 s |
| `/anomalies` | 1,22 s |
| `/periods` | 1,07 s |
| `/insights` (primera vez, calcula el resumen) | 4,66 s |
| `/chat` (con el resumen ya en caché) | 0,09 s |

Estos tiempos incluyen validación de Pydantic y serialización. No se han separado.

**Lectura**: un análisis tarda ~1 s con 20.000 filas. Al leer una hoja, el panel lanza perfilado, calidad y anomalías en paralelo, y después el informe recalcula perfilado, calidad, periodos y anomalías dentro de `summarize_sheet`. El trabajo se duplica.

### 6.2 — Cada petición envía la hoja entera 🟠

Las seis peticiones (`profile`, `diagnose`, `anomalies`, `periods`, `insights`, `chat`) mandan `values`, `formulas` y `text` completos. `formulas` solo se usa en calidad (`diagnose_quality.py:225`). Para perfil, periodos, anomalías, informe y chat es carga sin uso.

Además, `officeJsFindActiveSheet.ts:41` carga `values`, `text`, `formulas` y la dirección del rango usado completo, sin tope. Una hoja de 100.000 filas bloquea el panel durante la lectura y genera un JSON que el backend tiene que validar entero en cada petición.

**Solución**:

- Mandar `formulas` solo a `/quality`.
- Poner un tope de filas o celdas antes de leer, con un aviso claro, o leer un rango limitado y avisar de que la hoja se ha recortado.

### 6.3 — Caché del resumen en memoria 🟡

`main.py:91` usa `@lru_cache(maxsize=8)` sobre `summarize`, con `SheetPayload` como clave. Cada acierto compara la hoja completa por igualdad, y la caché retiene hasta ocho hojas enteras en memoria del proceso. Con hojas grandes, el proceso puede ocupar mucha RAM sin que se note.

**Solución**: clave con un hash de la rejilla (o del nombre, la dirección y las dimensiones), o bajar `maxsize` a 2. Las peticiones concurrentes con la misma clave también calculan dos veces; un cerrojo por clave lo evitaría.

### 6.4 — Cliente y grafo de Ollama por llamada 🟢

`ollama_explainer.py:138-164` crea `ChatOllama` y compila el `StateGraph` en cada llamada. Es un coste pequeño frente a la generación, pero se puede crear una vez en `__init__`.

---

## 7. Configuración y documentación

- **7.1** `DATAPILOT_HOST` y `DATAPILOT_PORT` se leen en `shared/config.py` y no se usan (REVISION 1.4 sigue vigente).
- REVISION 1.3 (SciPy en la documentación) no se ha reverificado en esta pasada.

---

## 8. Estado de los hallazgos de REVISION.md

| Hallazgo | Estado en `staging` |
|---|---|
| 1.1 Bucle de render de periodos | Vigente (`App.tsx:274-279`, `PeriodsSection.tsx:122-123`) |
| 1.2 Reintento del chat sin granularidad | Vigente (`App.tsx:518`) |
| 1.3 SciPy en la documentación | No reverificado |
| 1.4 `DATAPILOT_HOST`/`PORT` muertos | Vigente (`config.py`) |
| 2.1 Nombres de mes → suma de toda la hoja | Vigente (verificado) |
| 2.2 «facturó en total» → sin cifra | Vigente (verificado) |
| 2.3 «vendió» sin respaldo | Vigente (verificado) |
| 2.4 «facturación» a secas | Vigente (verificado con «¿Cuál fue la facturación?») |
| 2.5 «año pasado» y media de dos columnas | Vigente (verificado) |

El commit `1e5a2d5` menciona «answer sale and variation questions», pero las preguntas de venta y de facturación siguen sin cifra en esta revisión.

---

## 9. Prioridad propuesta

1. **Bucle de relectura y bucle de periodos (2.1, 2.2)**: sin esto el panel no es utilizable en Excel.
2. **Cifras equivocadas del chat (4.1)**: devolver `None` cuando el mes o el año no existe.
3. **Gráficos (3.1, 3.2, 3.3)**: ordenar líneas, muestrear de forma explícita y elegir bien la categoría de las barras.
4. **Rendimiento (6.1, 6.2)**: no duplicar cálculos y mandar solo lo necesario.
5. **Resto de bugs y mejoras**: 4.2 a 4.4, 2.3, 2.4, 6.3, 6.4 y 7.1.

---

## 10. Cómo reproducir

- Backend: `cd backend && .venv\Scripts\pytest` (489 pruebas).
- Chat: construir el resumen con `summarize_sheet` sobre la hoja de ventas de `backend/tests/conftest.py` y llamar a `answer_question` con un explicador que lance `ExplanationUnavailable`.
- Rendimiento: generar una hoja de 20.000 filas con fechas, categorías, cifras y enviarla a los endpoints con `TestClient`.
- Gráficos: `generateChartData` y `recommendCharts` con una hoja de fechas desordenadas, y otra con una columna de identificadores antes de la categoría.
- React: reproducir el patrón de hook con objeto nuevo en jsdom; el bucle aparece en el primer render.

Las pruebas auxiliares no se han añadido al repositorio.

---

> **Nota:** la mayoría de los hallazgos de este informe se corrigieron; el 6.1 sigue abierto solo en cuanto al envío de la hoja entera en varias peticiones (la reutilización de análisis previos por `/insights` ya está implementada). El análisis original se conserva como referencia; para el estado actual, véase el código y `docs/ARCHITECTURE.md`.
