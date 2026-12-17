# Fases del MVP DataPilot

Documento de trabajo para el producto mínimo viable. No hay calendario: cada fase se cierra cuando se cumple su criterio de hecho.

**DataPilot** es un complemento de Microsoft Excel (Task Pane) que analiza la hoja activa con cálculo estadístico en Python y explicaciones de un LLM local (Ollama). El usuario no sale de Excel, no exporta archivos y no escribe código.

## Principios

- **Python calcula; el LLM explica.** Porcentajes, medias, duplicados y desviaciones los calcula siempre código determinista. El modelo no decide por sí solo qué es anormal ni inventa cifras.
- Una hoja activa por análisis.
- Solo lectura: DataPilot no modifica el libro.
- Datos del libro: Office.js los lee y el backend local los procesa. El LLM recibe un resumen estructurado de resultados, no todas las filas.
- El chat responde solo desde ese resumen: si la pregunta pide una cifra, la calcula código determinista, no el modelo.
- `/insights` y `/chat` no llaman a Ollama si falta una cifra determinista; el adaptador limita por defecto a una generación simultánea por proceso y registra métricas locales sin pregunta ni filas.
- Gráficos en el panel: **Recharts** (React + Fluent UI). No Plotly.

## Arquitectura (MVP)

```text
Excel (Add-in Task Pane)
  Office.js → payload { sheetName, address, values, formulas?, text, rowCount, columnCount, truncation? }
       (formulas van a POST /analyze y POST /quality; tope de 50.000 filas o 500.000 celdas con «Hoja recortada»)
        Las peticiones que envían datos de la hoja incluyen hasHeader.
       ↓ HTTPS + CORS
FastAPI (Pydantic)
       ↓
Pandas / NumPy  → perfil, calidad, periodos, anomalías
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

Al implementar, abrir issues con `/delivery-workflow`: título en inglés, cuerpo en español. Una issue por fase o por identificador DP, según convenga el lote.

---

## Fase 1 — Complemento en Excel

| | |
|---|---|
| Issue | DP-01 |
| Entregable | Add-in abierto en Excel de escritorio Windows |

- Scaffold Office Add-in (manifiesto XML tradicional), React, TypeScript, Fluent UI.
- Task Pane desde la cinta de opciones.
- HTTPS de desarrollo y certificado de confianza.

**Criterio de hecho:** el panel lateral se ve al activar DataPilot en Excel de escritorio en Windows.

## Fase 2 — Lectura de la hoja activa

| | |
|---|---|
| Issue | DP-02, DP-03 |
| Entregable | Lectura automática de la hoja activa, sin backend |

- Office.js: nombre de hoja, `usedRange`, `values`, `text`, `formulas` (para `POST /analyze` y `POST /quality`), dirección, `rowCount`, `columnCount`. Lectura con tope de 50.000 filas o 500.000 celdas; si se supera, el payload lleva `truncation` y el panel muestra «Hoja recortada». Las peticiones que envían datos de la hoja incluyen `hasHeader` al enviarse al backend.
- Confirmación del usuario si no hay certeza sobre la fila de encabezados.
- Estados para hoja vacía o rango inválido.

**Criterio de hecho:** el panel muestra el nombre de la hoja, el rango y una tabla o JSON de las celdas leídas, sin llamar al backend.

## Fase 3 — Backend de perfilado

| | |
|---|---|
| Issue | DP-04 |
| Entregable | Perfil del dataset (columnas, tipos, únicos, estadísticas) |

- FastAPI + Pydantic + CORS hacia el add-in.
- Pandas / NumPy.
- Endpoint mínimo de análisis: columnas, tipos (numéricas, categóricas, temporales), valores únicos y estadísticas descriptivas.

**Criterio de hecho:** el add-in envía el payload y pinta el perfil. CORS y HTTPS están resueltos antes de pasar a la fase 4.

## Fase 4 — Calidad de datos

| | |
|---|---|
| Issue | DP-05 |
| Entregable | Diagnóstico de incidencias por columna y fila |

- Nulos, duplicados, errores de Excel (`#N/A`, `#VALUE!`, `#DIV/0!` y equivalentes), tipos incorrectos, inconsistencias categóricas (p. ej. «Ciudad Real» / «CIUDAD REAL» / «C. Real»).
- Botón de reanálisis tras cambiar el libro.

**Criterio de hecho:** los resultados de `demo-datapilot.xlsx` y `hoja-prueba.xlsx` coinciden con el catálogo verificado del README; los libros de demo contienen datos sintéticos.

## Fase 5 — Visualizaciones

| | |
|---|---|
| Issue | DP-06 |
| Entregable | Gráficos interactivos en el panel |

- Recomendar y generar barras, líneas, circular, histograma y dispersión.
- Render con Recharts en el Task Pane (no se insertan gráficos en la hoja).

**Criterio de hecho:** al menos un gráfico interactivo coherente con el perfil de la hoja de ventas de demostración.

## Fase 6 — Periodos

| | |
|---|---|
| Issue | DP-07 |
| Entregable | Variaciones entre periodos |

- Detectar columna temporal.
- Comparar mes, trimestre o año actual frente al anterior, o dos intervalos seleccionados.
- Si no hay fecha válida: no inventar comparaciones; mostrar solo lo que sí aplique.

**Criterio de hecho:** variación correcta en una hoja con fechas y ventas; una hoja sin columna temporal no muestra comparaciones de periodo.

## Fase 7 — Anomalías

| | |
|---|---|
| Issue | DP-08 |
| Entregable | Anomalías potenciales con método y columna |

- IQR, Z-Score / Modified Z-Score, medias móviles.
- Un atípico no es un error: se señala como anomalía potencial.

**Criterio de hecho:** valores atípicos conocidos se detectan; el método y la columna son visibles en el panel.

## Fase 8 — Insights de IA y chat

| | |
|---|---|
| Issue | DP-09 |
| Entregable | Informe en lenguaje natural con evidencias y chat sobre el resumen calculado |

- LangGraph + Ollama (Qwen 4B o 9B según hardware).
- El informe usa el resumen estructurado ya calculado; el chat exige la referencia vigente de ese resumen y no reenvía la rejilla. `/analyze` devuelve la referencia inicial y `/periods` devuelve la referencia correspondiente a la granularidad e intervalos solicitados.
- Salida JSON con esquema, validada con Pydantic.
- Cada conclusión incluye evidencias (métricas, periodos, columnas).
- El contenido de las celdas se trata como datos, no como instrucciones.
- Si el resumen no contiene una cifra determinista, `/insights` y `/chat` responden desde el resumen sin llamar a Ollama. El backend limita las generaciones simultáneas con `DATAPILOT_OLLAMA_MAX_CONCURRENT` (predeterminado: una por proceso) y emite métricas locales para ambas rutas.
- Chat sobre el resumen cacheado: la referencia vigente vincula la pregunta con la hoja y la granularidad e intervalos activos. Al cambiar esa configuración, el panel espera la referencia nueva que devuelve `/periods` antes de permitir otra consulta. El chat envía la pregunta, la referencia y solo el contexto mínimo de seguimiento (`previousEvidenceId`, `truncated`), nunca la rejilla. El código determinista selecciona todas las cifras solicitadas que estén disponibles; las preguntas de seguimiento reutilizan la evidencia anterior. Si Ollama está disponible, recibe solo las evidencias elegidas y como máximo uno o dos titulares pertinentes para redactar la explicación. Sin Ollama, la respuesta se construye de forma determinista desde el resumen. No se ejecuta código generado por el modelo. Si la lectura de la hoja se recortó, el chat avisa que las cifras corresponden solo a la parte leída.
- El chat consulta valores categóricos con recuentos, fechas distintas del perfil, rankings, conteo de columnas, rango temporal, titulares y tres cifras derivadas: porcentaje de celdas vacías, periodo con mayor valor y suma de totales numéricos. Las listas incluyen hasta 20 valores y avisan «y N más» si quedan fuera; las fechas se muestran sin recuentos. El modelo recibe solo evidencias seleccionadas, nunca filas, y su redacción no puede añadir valores ni cifras ajenos a ellas.

**Criterio de hecho:** las cifras del texto coinciden con el backend y no hay cantidades ni causas inventadas; el chat responde con la cifra calculada y su fuente, y no responde con nada que no esté en el resumen.

## Fase 9 — Cierre de MVP

| | |
|---|---|
| Issue | DP-10 |
| Entregable | Proyecto demostrable: tests, fixtures, README, demo |

- Pytest del motor de análisis y Vitest de la interfaz.
- Libros de Excel de demostración con problemas conocidos y resultados esperados (ventas ficticias: fecha, producto, provincia, unidades, facturación).
- README de instalación, ejecución, privacidad y demo: add-in, FastAPI, Ollama y catálogo verificado. Docker del backend es opcional; el add-in permanece en el host.
- Demo de punta a punta sobre el caso de ventas, sin salir de Excel.
- Documentación orientativa de seguridad, privacidad, AI Act y DPIA, con huecos explícitos y sin declarar conformidad legal.
- La CI comprueba las pull requests y los pushes a `staging`; `main` sigue como rama predeterminada de GitHub. Phoenix local es opcional para las trazas del ciclo de trabajo.

**Criterio de hecho:** un tercero puede seguir el README, abrir el complemento, analizar la hoja de demo y ver perfil, calidad, gráficos, periodos o anomalías según los datos, e insights con evidencias.

## Mapeo issues ↔ fases

| Issue | Funcionalidad | Fase |
|---|---|---|
| DP-01 | Inicializar el proyecto Office Add-in | 1 |
| DP-02 | Conectar Excel con la interfaz | 2 |
| DP-03 | Implementar el lector de hojas | 2 |
| DP-04 | Crear el backend de análisis | 3 |
| DP-05 | Implementar el detector de calidad | 4 |
| DP-06 | Crear el generador de gráficos | 5 |
| DP-07 | Implementar la comparación temporal | 6 |
| DP-08 | Incorporar detección de anomalías | 7 |
| DP-09 | Integrar Ollama, LangGraph y el chat sobre el resumen | 8 |
| DP-10 | Evaluación, pruebas y entrega | 9 |

Este fichero es la fuente para abrir con `/delivery-workflow` las issues de esta tabla cuando se pida.
