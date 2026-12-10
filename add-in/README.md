# DataPilot — complemento Excel

Task Pane de Excel (Office Add-in) con React, TypeScript y Fluent UI. Manifiesto XML; orientado a Excel de escritorio en Windows.

## Requisitos

- Node.js 20 LTS o superior (véase `engines` en `package.json`).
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

## Estructura (`docs/ARCHITECTURE.md`)

- `src/taskpane/components/` — presentación (Fluent UI). No importa Office.js.
- `src/services/` — casos de uso ligeros (orquestan puertos).
- `src/excel/` — adaptador Office.js (solo lectura).
- `src/shared/` — tipos del payload de la hoja.
- `src/taskpane/index.tsx` — raíz de composición.

## Alcance actual

- Panel lateral con pantalla de bienvenida (aún no llama a `findActiveSheet`).
- Permiso `ReadDocument`; no se escribe en la hoja.
- Sin llamadas al backend.

Basado en la plantilla [Office-Addin-TaskPane-React](https://github.com/OfficeDev/Office-Addin-TaskPane-React).