# Informe de revisión — DataPilot

> Estado anterior a las correcciones. Para el estado actual, véase el código y `docs/ARCHITECTURE.md`.

Fecha: 14 de diciembre de 2026
Alcance: proyecto completo (`backend/src/**`, `add-in/src/**`, `docs/**`, `README.md`, `manifest.xml`, `requirements.txt`, `.github/workflows/ci.yml`) y sondeo del motor determinista del chat con preguntas naturales.

---

## Resumen

El motor de cálculo y sus reglas de cifras (`backend/src/domain/insight_summary.py`) cubre los escenarios sondeados con pruebas en `backend/tests/test_insight_summary.py` (líneas 604–694) que verifican cada resultado devuelto por `figure_for_question` y `asks_multiple_figures`. Los problemas reales se concentran en dos sitios:

1. **La capa React del add-in**: un bucle de render (rompe el panel en runtime) y un reintento del chat que pierde la configuración de periodos.
2. **El mapeo pregunta → cifra del chat**: preguntas naturales razonables que no se resuelven o, en un caso, devuelven una cifra **equivocada con apariencia correcta**.

Se detallan a continuación por orden de gravedad, con evidencia (fichero:línea) y solución.

---

## 1. Errores del add-in (React)

### 🔴 1.1 — Bucle infinito de render al montar la sección de periodos

**Qué falla**: al mostrarse la sección «Comparación de periodos», el panel se queda en «Comparando periodos» y no se estabiliza (CPU al 100 %; puede terminar en «Maximum update depth exceeded»).

**Cadena que lo provoca**:

- `add-in/src/taskpane/components/App.tsx:220-223` — `usePeriods(comparePeriods, () => { insights.clear(); chat.clear(); })`: el callback `onChanged` es una función nueva en cada render.
- `add-in/src/taskpane/hooks/usePeriods.ts:18-54` — como `onChanged` cambia en cada render, `request` (useCallback con `[comparePeriods, onChanged]`) se recrea, y `usePeriods` devuelve un **objeto nuevo** en cada render.
- `add-in/src/taskpane/components/App.tsx:274-279` — `comparePeriodsSection` es `useCallback(..., [payload, periods])`; al ser `periods` un objeto nuevo, `comparePeriodsSection` también lo es.
- `add-in/src/taskpane/components/PeriodsSection.tsx:121-123`:
  ```tsx
  React.useEffect(() => {
    onCompare({ granularity, intervals: requestedIntervalsRef.current });
  }, [granularity, onCompare]);
  ```
  Como `onCompare` cambia de identidad en cada render, el efecto se ejecuta en cada render.

**Por qué no para**: cada ejecución llama a `periods.request`, que hace `setOptions(next)` con un objeto nuevo. `useState` compara por referencia (`Object.is`), así que un objeto nuevo siempre provoca re-render. Render → efecto → `setOptions(nuevo)` → render → … En paralelo, cada `request` incrementa `run.current` e invalida la petición anterior (`if (current !== run.current) return;`), así que el resultado async nunca se aplica.

**Por qué el CI no lo detecta**: solo hay tests de servicios/shared; no existen `App.test.tsx`, `PeriodsSection.test.tsx` ni `usePeriods.test.ts`, y el CI corre `lint`, `tsc`, `vitest` y `build`, sin montar componentes.

**Solución** (dos cambios; el segundo es el imprescindible):

1. Estabilizar `onChanged` en `App.tsx`:
   ```tsx
   const onPeriodsChanged = React.useCallback(() => {
     insights.clear();
     chat.clear();
   }, [insights, chat]);
   const periods = usePeriods(comparePeriods, onPeriodsChanged);
   ```
2. Que `comparePeriodsSection` dependa de `periods.request` (ya estable tras el paso 1) y no del objeto `periods`:
   ```tsx
   const { request: requestPeriods } = periods;
   const comparePeriodsSection = React.useCallback(
     (options) => { if (payload !== null) void requestPeriods(payload, options); },
     [payload, requestPeriods]
   );
   ```
   Alternativa mínima: en `PeriodsSection`, guardar `onCompare` en un `useRef` y que el efecto dependa solo de `[granularity]`.

---

### 🟠 1.2 — «Reintentar» del chat pierde la granularidad y los intervalos

**Qué falla**: tras un fallo en el chat, pulsar «Reintentar» rehace la pregunta con la granularidad por defecto (`month`) en vez de la seleccionada, y la respuesta puede ser distinta de la pedida.

**Evidencia**:
- `add-in/src/taskpane/components/App.tsx:518` → `onRetry={() => chat.retry(payload)}` (sin opciones).
- `add-in/src/taskpane/hooks/useChat.ts:52-57` → `retry` llama a `ask(payload, lastQuestion, undefined)`, que omite `granularity` y el backend responde con `month`.

Contraste: el reintento de insights **sí** pasa las opciones (`App.tsx:504` → `insights.request(payload, periods.options ?? undefined)`). El del chat es el único que no.

**Solución**:
```tsx
onRetry={() => chat.retry(payload, periods.options ?? undefined)}
```

---

### 🟡 1.3 — La documentación cita SciPy, pero no es dependencia ni se usa

**Qué falla**: `docs/ARCHITECTURE.md:39` y `docs/FASES.md:23` dicen «Pandas / NumPy / SciPy», pero `requirements.txt` no incluye `scipy` y ningún módulo lo importa (`pandas_column_statistics.py` solo usa numpy y pandas; `anomaly_rules.py` calcula las estadísticas a mano).

**Solución**: quitar la mención a SciPy de la documentación o, si se pretende usarlo, añadirlo a `requirements.txt`.

---

### 🟡 1.4 — `DATAPILOT_HOST` y `DATAPILOT_PORT` se leen pero no se usan

**Qué falla**: `backend/src/shared/config.py:63-64` los guarda en `Settings`, pero `main.py` nunca los consulta (uvicorn recibe `--host`/`--port`). Configuración muerta; el README ya lo advierte.

**Solución**: eliminarlos de `Settings` o documentar que son decorativos.

---

## 2. Huecos del chat (motor determinista)

Sondeo realizado contra el resumen real de la hoja de ventas de demostración. Valores de referencia: enero = 17 unidades, febrero = 6, marzo = 9, total hoja = 32, facturación total = 651,25.

### 🔴 2.1 — Los nombres de mes (o el año) devuelven una cifra equivocada

| Pregunta | Responde hoy | Debería responder |
|---|---|---|
| «¿Cuántas unidades se vendieron en marzo?» | `Suma de unidades en toda la hoja = 32` ❌ | 9 |
| «¿Cuántas unidades se vendieron en enero?» | 32 ❌ | 17 |
| «¿Cuántas unidades se vendieron en febrero?» | 32 ❌ | 6 |

Es el hueco más grave: no devuelve «no sé», devuelve una cifra equivocada con apariencia correcta.

**Causa**: el vocabulario de periodos solo reconoce `mes`, `trimestre`, `año`, `periodo`, `intervalo` (`_mentions_period`, `backend/src/domain/insight_summary.py:304-310`, y `_names_total_column`, líneas 371-390). «marzo», «enero» o «2026» no entran ahí, así que la pregunta se trata como si no mencionara periodo; el marcador «unidades» encaja con «Suma de unidades en toda la hoja» y la regla de total (`("total",)`, líneas 617-621) devuelve esa suma. El año en número («en 2026») cae en el mismo agujero. Nótese la inconsistencia: «¿Cuál es el total de marzo?» sí devuelve `None` (seguro), pero la variante con «unidades + vendieron» devuelve 32.

**Solución**: añadir los nombres de mes (y el año en número) al vocabulario que detecta referencia temporal. Si la pregunta nombra un mes/año concreto que el resumen no tiene, la respuesta debe ser `None` (o reconocer el mes), nunca la suma de toda la hoja.

---

### 🟠 2.2 — «facturó/vendió + en total» rompe una pregunta que sin «en total» sí funciona

| Pregunta | Hoy | Debería |
|---|---|---|
| «¿Cuánto se facturó?» | `651,25` ✅ | — |
| «¿Cuánto se facturó en total?» | `None` ❌ | 651,25 |
| «¿Cuánto facturamos en total?» | `None` ❌ | 651,25 |

**Causa**: la regla de «total» sin columna (`("total",)`, `insight_summary.py:617-621`) se evalúa antes que la regla específica de facturación (`_FACTURACION_VERBS`, líneas 665-671). Con «total» presente y dos columnas sumadas, el scoring queda a 0 («facturo» no encaja con «facturacion») y `figure_for_question` hace `return None` **sin pasar** a la siguiente regla (líneas 726-728). La regla de facturación nunca llega a ejecutarse.

**Solución**: que la regla de «total» no devuelva `None` de inmediato cuando la pregunta trae un verbo de venta/facturación; debe dejar paso a las reglas de venta, que sí desambiguan la columna.

---

### 🟠 2.3 — «vendió» no tiene respaldo de total, pero «facturó» sí

| Pregunta | Hoy | Debería |
|---|---|---|
| «¿Cuánto se facturó?» | `651,25` ✅ | — |
| «¿Cuánto se vendió?» | `None` ❌ | 32 (suma de unidades) |

**Causa**: hay una regla final de fallback para `_FACTURACION_VERBS` → «Suma de facturación» (`insight_summary.py:665-671`), pero no existe su equivalente para `_VENDER_VERBS` → «Suma de unidades». «vendió» solo se resuelve si va acompañado de periodo («el último mes»), nunca a secas.

**Solución**: añadir la regla simétrica de `_VENDER_VERBS` → total de la medida, con su guard de «sin periodo».

---

### 🟡 2.4 — El sustantivo «facturación» a secas no se reconoce

| Pregunta | Hoy | Debería |
|---|---|---|
| «¿Cuál es la facturación total?» | `651,25` ✅ | — |
| «¿Cuál fue la facturación?» | `None` ❌ | 651,25 (total) |

**Causa**: el motor reconoce el verbo («facturó») y el adjetivo («total»), pero no el sustantivo «facturación» solo. («¿Cuánto es la facturación media?» sí funciona porque cae en la regla de «media».)

**Solución**: mapear el sustantivo desnudo al total de la columna, de forma análoga a como se trata «total»/«suma».

---

### 🟡 2.5 — Detalles menores de fraseo natural

- **«el año pasado»** no se reconoce como «periodo anterior» (solo `anterior/previo/precedente`, `_names_previous`, `insight_summary.py:319-324`). «¿Cuánto se vendió el año pasado?» → `None`.
- **«media de unidades y de facturación»** (dos columnas, una estadística) devuelve solo una: `asks_multiple_figures` (`insight_summary.py:827-835`) cuenta tipos de estadística, no columnas, así que no lo detecta y responde solo la media de la primera columna.

---

## 3. Mejoras propuestas (chat y otras)

1. **Historial de preguntas/respuestas en el panel.** `ChatSection.tsx` solo muestra la última respuesta. Un historial en memoria (sin persistir; SQLite queda fuera de alcance) mejoraría la usabilidad sin enviar filas al modelo.
2. **Sugerencias clicables.** El backend ya sabe qué se puede preguntar (`headlines(summary)`). Mostrar chips con esas preguntas que rellenen el input al pulsarse reduce la fricción de descubrir el vocabulario que entiende el motor.
3. **Distinguir «no tengo esa cifra» de una respuesta normal.** Cuando no hay cifra determinista, `answer_question.py:105-118` responde con el listado de titulares, pero el panel lo pinta igual que una respuesta directa. Una insignia tipo «Sin cifra determinista» lo aclararía.
4. **No borrar la pregunta escrita al cambiar la granularidad.** `usePeriods.request` llama a `onChanged()`, que hace `chat.clear()` y `setQuestion("")`. Si el usuario escribió una pregunta sin enviar y cambia «Mes»→«Año», la pierde. Conviene invalidar solo la respuesta, conservando el texto.
5. **Endurecer la defensa ante inyección en la pregunta.** En `ollama_explainer.py:126-127` la pregunta entra al prompt solo con escape de `<`/`>` (`as_data_text`). La salida se valida (sin cifras nuevas ni causas), pero delimitar la pregunta igual que el bloque de datos sería más robusto (defensa en profundidad).
6. **Doble envío con Enter.** El botón se deshabilita en `requesting`, pero `Enter` en el formulario sigue llamando a `onAsk` (`ChatSection.tsx:61-64`). `useChat.ask` lo resuelve con `run.current`, pero genera una petición extra. Un guard de `status === "requesting"` en `submit` lo evitaría.
7. **Catálogos duplicados a mano** entre backend y add-in (`MAX_QUESTION_LENGTH`, `EVIDENCE_SOURCES`, `PERIOD_GRANULARITIES`, `QUALITY_ISSUE_TYPES`, `ANOMALY_METHODS`…). Están comentados con «cambiar los dos sitios a la vez»; un test de contrato o un origen único los blindaría.

---

## 4. Prioridad

| Nº | Problema | Gravedad | Tipo |
|---|---|---|---|
| 1.1 | Bucle infinito de render (periodos) | 🔴 crítica | rompe el panel |
| 2.1 | Nombres de mes/año → cifra equivocada | 🔴 crítica | cifra incorrecta |
| 1.2 | Reintento del chat pierde granularidad | 🟠 alta | cifra incorrecta |
| 2.2 | «facturó/vendió en total» → None | 🟠 alta | falso negativo |
| 2.3 | «vendió» sin respaldo de total | 🟠 alta | falso negativo |
| 2.4 | sustantivo «facturación» a secas | 🟡 media | falso negativo |
| 2.5 | «año pasado», media de dos columnas | 🟡 media | falso negativo / fraseo |
| 1.3 | Documentación cita SciPy | 🟡 baja | doc |
| 1.4 | `DATAPILOT_HOST`/`PORT` muertos | 🟡 baja | config |

Los dos críticos (1.1 y 2.1) son los que mienten o rompen: 1.1 deja el panel colgado y 2.1 devuelve una cifra errónea sin avisar. El resto son falsos negativos o pulido.

---

> **Nota:** todos los hallazgos de este informe se corrigieron. El análisis original se conserva como referencia; para el estado actual, véase el código y `docs/ARCHITECTURE.md`.
