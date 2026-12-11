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

```bash
npm test
```

## Estructura (`docs/ARCHITECTURE.md`)

- `src/taskpane/components/` — presentación (Fluent UI; Recharts en `ChartSection.tsx`). No importa Office.js.
- `src/services/` — casos de uso ligeros (`findActiveSheet.ts`, `profileSheet.ts`, `diagnoseQuality.ts`), errores tipados (`sheetReadError.ts`, `profileRequestError.ts`, `qualityRequestError.ts`), reglas de lectura (`detectHeader.ts`, `findSheetTable.ts`) y reglas de gráficos (`recommendCharts.ts`, `generateChartData.ts`).
- `src/excel/` — adaptador Office.js (solo lectura) y clientes HTTP del backend (`httpProfileSheet.ts`, `httpDiagnoseQuality.ts`).
- `src/shared/` — tipos del payload de la hoja (`sheetPayload.ts`), del perfil (`sheetProfile.ts`) y del diagnóstico de calidad (`sheetQuality.ts`).
- `src/taskpane/index.tsx` — raíz de composición.

## Alcance actual

- Panel lateral que lee la hoja activa al abrirse: muestra el rango con sus recuentos, una vista previa de la tabla (hasta 50 filas × 20 columnas) y la pregunta de encabezado cuando no hay certeza; en hoja vacía o rango ilegible ofrece «Leer de nuevo».
- Permiso `ReadDocument`; no se escribe en la hoja.
- Con el backend arrancado (`https://localhost:8000`), la hoja leída se envía a `POST /profile` y `POST /quality`: el panel pinta el perfil por columna (tipo, únicos y estadísticas) y el diagnóstico de calidad (resumen por tipo y tabla de incidencias con tipo, columna, fila y motivo); «Reanalizar» vuelve a leer la hoja y repite ambos análisis; con el motor caído, muestra el aviso «Motor local no disponible» con «Reintentar».
- Con el perfil listo, la sección de gráficos recomienda un tipo según las columnas de la hoja y permite elegir entre los aplicables, por orden de prioridad: líneas, barras, circular, histograma y dispersión. Las series se calculan en el panel con `generateChartData.ts`: líneas y dispersión muestran hasta 200 puntos, las barras hasta 10 categorías y el histograma divide el recorrido en 20 intervalos; el circular solo se ofrece cuando hay una categórica con hasta 6 valores únicos. Recharts dibuja las series ya calculadas. Cambiar de gráfico no pide nada al backend ni toca la hoja.

Basado en la plantilla [Office-Addin-TaskPane-React](https://github.com/OfficeDev/Office-Addin-TaskPane-React).