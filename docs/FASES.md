# Fases del MVP DataPilot

Documento de trabajo para el producto mínimo viable. No hay calendario: cada fase se cierra cuando se cumple su criterio de hecho.

**DataPilot** es un complemento de Microsoft Excel (Task Pane) que analiza la hoja activa con cálculo estadístico en Python y explicaciones de un LLM local (Ollama). El usuario no sale de Excel, no exporta archivos y no escribe código.

## Principios

- **Python calcula; el LLM explica.** Porcentajes, medias, duplicados y desviaciones los calcula siempre código determinista. El modelo no decide por sí solo qué es anormal ni inventa cifras.
- Una hoja activa por análisis.
- Solo lectura: DataPilot no modifica el libro.
- Datos del libro: Office.js los lee y el backend local los procesa. El LLM recibe un resumen estructurado de resultados, no todas las filas.
- El chat responde solo desde ese resumen: si la pregunta pide una cifra, la calcula código determinista, no el modelo.
- Gráficos en el panel: **Recharts** (React + Fluent UI). No Plotly.

## Arquitectura (MVP)

```text
Excel (Add-in Task Pane)
  Office.js → payload { sheetName, address, values, formulas, text, rowCount, columnCount }
       ↓ HTTPS + CORS
FastAPI (Pydantic)
       ↓
Pandas / NumPy / SciPy  → perfil, calidad, periodos, anomalías
       ↓ resumen estructurado
LangGraph + Ollama (Qwen 4B o 9B)
       ↓ JSON validado + evidencias
Panel React (Fluent UI + Recharts)
```

El chat reutiliza el mismo camino: la pregunta entra por FastAPI y se responde con el resumen ya calculado. Una cifra la produce código determinista sobre el resumen; solo el texto lo redacta Ollama.

Plataforma: Excel de escritorio en Windows. Manifiesto XML tradicional.

## Fuera de este MVP

- Corregir datos o escribir en el libro.
- Resaltar celdas o insertar gráficos en las hojas.
- Varias hojas o varios libros a la vez.
- Informes exportables y cambio de modelo local desde la UI.
- Excel en la web, Mac y distribución comercial.
- Docker es opcional en el README; no es criterio de cierre de una fase.

## Orden de trabajo

Camino crítico: **Fase 1 → 2 → 3** (HTTPS, certificado y CORS se resuelven aquí, no más adelante).

- La fase 4 vive en el mismo motor que la 3.
- La 5 necesita el perfil (fase 3).
- Las 6 y 7 necesitan el motor.
- La 8 solo cuando hay resultados reales que explicar.
- La 9 se alimenta de fixtures desde la fase 4.

Al implementar, abrir la tarea con `/delivery-workflow`: título en inglés, cuerpo en español. Una tarea por fase o por lote de fases, según convenga.

---

## Fase 1 — Complemento en Excel

| | |
|---|---|
| Entregable | Add-in abierto en Excel de escritorio Windows |

- Scaffold Office Add-in (manifiesto XML tradicional), React, TypeScript, Fluent UI.
- Task Pane desde la cinta de opciones.
- HTTPS de desarrollo y certificado de confianza.

**Criterio de hecho:** el panel lateral se ve al activar DataPilot en Excel de escritorio en Windows.

## Fase 2 — Lectura de la hoja activa

| | |
|---|---|
| Entregable | Lectura automática de la hoja activa, sin backend |

- Office.js: nombre de hoja, `usedRange`, `values`, `text`, `formulas`, dirección, `rowCount`, `columnCount`.
- Confirmación del usuario si no hay certeza sobre la fila de encabezados.
- Estados para hoja vacía o rango inválido.

**Criterio de hecho:** el panel muestra el nombre de la hoja, el rango y una tabla o JSON de las celdas leídas, sin llamar al backend.

## Fase 3 — Backend de perfilado

| | |
|---|---|
| Entregable | Perfil del dataset (columnas, tipos, únicos, estadísticas) |

- FastAPI + Pydantic + CORS hacia el add-in.
- Pandas / NumPy.
- Endpoint mínimo de análisis: columnas, tipos (numéricas, categóricas, temporales), valores únicos y estadísticas descriptivas.

**Criterio de hecho:** el add-in envía el payload y pinta el perfil. CORS y HTTPS están resueltos antes de pasar a la fase 4.

## Fase 4 — Calidad de datos

| | |
|---|---|
| Entregable | Diagnóstico de incidencias por columna y fila |

- Nulos, duplicados, errores de Excel (`#N/A`, `#VALUE!`, `#DIV/0!` y equivalentes), tipos incorrectos, inconsistencias categóricas (p. ej. «Ciudad Real» / «CIUDAD REAL» / «C. Real»).
- Botón de reanálisis tras cambiar el libro.

**Criterio de hecho:** con hojas de fixture, se detectan 10 celdas vacías, 5 filas duplicadas y celdas `#N/A` según los casos de la propuesta.

## Fase 5 — Visualizaciones

| | |
|---|---|
| Entregable | Gráficos interactivos en el panel |

- Recomendar y generar barras, líneas, circular, histograma y dispersión.
- Render con Recharts en el Task Pane (no se insertan gráficos en la hoja).

**Criterio de hecho:** al menos un gráfico interactivo coherente con el perfil de la hoja de ventas de demostración.

## Fase 6 — Periodos

| | |
|---|---|
| Entregable | Variaciones entre periodos |

- Detectar columna temporal.
- Comparar mes, trimestre o año actual frente al anterior, o dos intervalos seleccionados.
- Si no hay fecha válida: no inventar comparaciones; mostrar solo lo que sí aplique.

**Criterio de hecho:** variación correcta en una hoja con fechas y ventas; una hoja sin columna temporal no muestra comparaciones de periodo.

## Fase 7 — Anomalías

| | |
|---|---|
| Entregable | Anomalías potenciales con método y columna |

- IQR, Z-Score / Modified Z-Score, medias móviles.
- Un atípico no es un error: se señala como anomalía potencial.

**Criterio de hecho:** valores atípicos conocidos se detectan; el método y la columna son visibles en el panel.

## Fase 8 — Insights de IA y chat

| | |
|---|---|
| Entregable | Informe en lenguaje natural con evidencias y chat sobre el resumen calculado |

- LangGraph + Ollama (Qwen 4B o 9B según hardware).
- El modelo recibe solo el resumen estructurado ya calculado.
- Salida JSON con esquema, validada con Pydantic.
- Cada conclusión incluye evidencias (métricas, periodos, columnas).
- El contenido de las celdas se trata como datos, no como instrucciones.
- Chat sobre el resumen: el modelo no ve las filas. Si la pregunta pide una cifra, la obtiene código determinista sobre el resumen y el modelo solo la explica; no se ejecuta código generado por el modelo.

**Criterio de hecho:** las cifras del texto coinciden con el backend y no hay cantidades ni causas inventadas; el chat responde con la cifra calculada y su fuente, y no responde con nada que no esté en el resumen.

## Fase 9 — Cierre de MVP

| | |
|---|---|
| Entregable | Proyecto demostrable: tests, fixtures, README, demo |

- Pytest del motor de análisis y Vitest de la interfaz.
- Libros de Excel de demostración con problemas conocidos y resultados esperados (ventas ficticias: fecha, producto, provincia, unidades, facturación).
- README de instalación y ejecución: add-in, FastAPI, Ollama. Docker del backend, si se documenta, es opcional.
- Demo de punta a punta sobre el caso de ventas, sin salir de Excel.

**Criterio de hecho:** un tercero puede seguir el README, abrir el complemento, analizar la hoja de demo y ver perfil, calidad, gráficos, periodos o anomalías según los datos, e insights con evidencias.

## Fases y funcionalidad

| Fase | Funcionalidad |
|---|---|
| 1 | Inicializar el proyecto Office Add-in |
| 2 | Conectar Excel con la interfaz; implementar el lector de hojas |
| 3 | Crear el backend de análisis |
| 4 | Implementar el detector de calidad |
| 5 | Crear el generador de gráficos |
| 6 | Implementar la comparación temporal |
| 7 | Incorporar detección de anomalías |
| 8 | Integrar Ollama, LangGraph y el chat sobre el resumen |
| 9 | Evaluación, pruebas y entrega |

Este fichero es la fuente para abrir con `/delivery-workflow` la fase que se pida como tarea nueva.
