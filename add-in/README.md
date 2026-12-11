# DataPilot — complemento Excel

Task Pane de Excel (Office Add-in) con React, TypeScript y Fluent UI. Manifiesto XML; orientado a Excel de escritorio en Windows.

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

- `src/taskpane/components/` — presentación (Fluent UI). No importa Office.js.
- `src/services/` — casos de uso ligeros (`findActiveSheet.ts`, `profileSheet.ts`), errores tipados (`sheetReadError.ts`, `profileRequestError.ts`) y reglas de lectura (`detectHeader.ts`, `findSheetTable.ts`).
- `src/excel/` — adaptador Office.js (solo lectura) y cliente HTTP del backend (`httpProfileSheet.ts`).
- `src/shared/` — tipos del payload de la hoja (`sheetPayload.ts`) y del perfil (`sheetProfile.ts`).
- `src/taskpane/index.tsx` — raíz de composición.

## Alcance actual

- Panel lateral que lee la hoja activa al abrirse: muestra el rango con sus recuentos, una vista previa de la tabla (hasta 50 filas × 20 columnas) y la pregunta de encabezado cuando no hay certeza; en hoja vacía o rango ilegible ofrece «Leer de nuevo».
- Permiso `ReadDocument`; no se escribe en la hoja.
- Con el backend arrancado (`https://localhost:8000`), la hoja leída se envía a `POST /profile` y el panel pinta el perfil por columna: tipo, únicos y estadísticas; con el motor caído, «Motor local no disponible» con «Reintentar».

Basado en la plantilla [Office-Addin-TaskPane-React](https://github.com/OfficeDev/Office-Addin-TaskPane-React).