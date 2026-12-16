# DataPilot

Complemento de Microsoft Excel para analizar la hoja activa con cálculo estadístico local en Python y explicaciones opcionales con Ollama. Excel sigue abierto durante el análisis y DataPilot no modifica el libro.

## Qué hace

- Calcula perfil, calidad de datos, anomalías y comparaciones entre periodos.
- Muestra gráficos en el panel y explica resultados con evidencias calculadas.
- Permite consultar el resumen con un chat; las cifras las calcula Python y el modelo solo redacta.
- Si Ollama no está disponible, los resultados y las respuestas usan el resumen calculado.

## Requisitos

- Excel de escritorio en Windows.
- Node.js y npm para el complemento. La CI usa Node 22.
- Python 3.12 para el backend.
- Ollama es opcional; sin él se mantienen los resultados deterministas.
- Docker Compose es opcional y ejecuta solo el backend y, si se activa, Ollama.

## Instalación y arranque local

Clona el repositorio y prepara el certificado local:

```powershell
git clone https://github.com/josemii01/DataPilot.git
cd DataPilot
cd add-in
npm install
npx office-addin-dev-certs install
```

En una terminal, arranca el complemento:

```powershell
cd add-in
npm start
```

Abre DataPilot desde Excel: **Inicio → DataPilot → Abrir panel**.

En otra terminal, prepara el backend:

```powershell
cd backend
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\uvicorn src.main:app --host 127.0.0.1 --port 8000 --ssl-keyfile "$env:USERPROFILE\.office-addin-dev-certs\localhost.key" --ssl-certfile "$env:USERPROFILE\.office-addin-dev-certs\localhost.crt"
```

La API local queda en `https://localhost:8000`. `GET /health` comprueba su disponibilidad sin recibir datos de la hoja.

### Ollama opcional

El backend usa por defecto `qwen3.5-9b` en `http://localhost:11434`. Instala Ollama y registra el modelo local desde un GGUF:

```powershell
ollama serve
"FROM <ruta al archivo GGUF>" | Set-Content Modelfile
ollama create qwen3.5-9b -f Modelfile
```

Si no hay modelo disponible, el informe y el chat se construyen con el resumen. El adaptador solo puede generar una respuesta a la vez por proceso de backend de forma predeterminada. Se configura con `DATAPILOT_OLLAMA_MAX_CONCURRENT` (entero positivo). `DATAPILOT_OLLAMA_NUM_PREDICT` fija el tope de salida del modelo; el valor predeterminado es 1024.

## Demo de 2–3 minutos

1. Abre `demo-ventas.xlsx` en Excel y deja activa la hoja **Ventas**.
2. Arranca el complemento con `npm start` en el host y elige el motor: FastAPI local con TLS, o Docker con la terminación TLS del host o un reverse proxy configurado como se explica abajo. Al abrir el panel, este lee y analiza la hoja automáticamente; si pregunta si la primera fila es encabezado, confirma que sí.
3. Sin salir de Excel, recorre **Perfil**, **Calidad**, **Anomalías**, **Periodos** y **Gráficos**. Abre **Chat**: en esa misma sección están el chat y **Insights con evidencias**. Pulsa **Explicar resultados** para generar insights y **Preguntar** para enviar una pregunta.
4. Comprueba los resultados de la tabla de abajo. En el chat, pregunta **«¿Cuántas celdas vacías hay?»**; la cifra esperada es **1**. Pregunta después **«¿Cuántas anomalías detecta IQR?»**; la cifra esperada es **1**. La respuesta debe mostrar la fuente calculada. Para repetir el análisis, pulsa **Reanalizar**.

### Catálogo verificado de los libros

Los recuentos corresponden al análisis de los libros versionados; las filas son números de Excel e incluyen el encabezado en la numeración.

| Libro y hoja | Calidad | Anomalías potenciales |
|---|---|---|
| `demo-ventas.xlsx`, **Ventas** | `empty-cell=1`, `duplicate-row=1`, `excel-error=1`, `wrong-type=1`, `inconsistent-category=1` | `facturación`, fila 13, valor 5000: detectada por `iqr`, `z-score`, `modified-z-score` y `moving-average`. |
| `hoja-prueba.xlsx`, **Ventas** | Sin incidencias (`0` en los cinco tipos). | `facturación`, fila 12, valor 999, y `unidades`, fila 13, valor 500: cada una detectada por `iqr`, `z-score`, `modified-z-score` y `moving-average`. |
| `hoja-prueba.xlsx`, **Calidad** | 10 filas de datos; `empty-cell=6`, `excel-error=1`, `wrong-type=1`, `inconsistent-category=2`. | Una anomalía: `unidades`, fila 11, valor 13, método `moving-average`. La fórmula deliberada `=D2+D3` se conserva en el libro. |

El libro de pruebas incluye además la hoja **Como probar**. Las comparaciones de periodos y los gráficos muestran los valores calculados de la hoja activa; no se fijan cifras esperadas adicionales en este catálogo.

### Docker opcional

Docker ejecuta FastAPI y puede añadir Ollama mediante su perfil. No arranca Excel ni el add-in: ejecuta `npm start` en el host para abrir el complemento. El add-in conserva Office.js y requiere HTTPS:

```powershell
docker compose up --build api
```

Para arrancar también Ollama y crear el modelo desde un GGUF local:

```powershell
$env:DATAPILOT_OLLAMA_MODEL = "qwen3.5-9b"
docker compose --profile ollama up --build --detach
docker compose cp "${env:USERPROFILE}\Downloads\modelo.gguf" ollama:/tmp/modelo.gguf
@'
FROM /tmp/modelo.gguf
'@ | Set-Content -Encoding ascii .\Modelfile.docker
docker compose cp .\Modelfile.docker ollama:/tmp/Modelfile
docker compose exec ollama ollama create $env:DATAPILOT_OLLAMA_MODEL -f /tmp/Modelfile
```

El compose publica la API solo como HTTP en `http://127.0.0.1:8000` y Ollama, si se activa, en `127.0.0.1:11434`. El add-in apunta a `https://localhost:8000`; no puede usar directamente la API HTTP del compose. Para analizar desde Excel con Docker, conserva la terminación TLS en el host o configura un reverse proxy que ofrezca `https://localhost:8000` y reenvíe a la API del contenedor; ajusta la publicación de puertos para que el proxy pueda ocupar ese origen. También puedes usar el arranque local de FastAPI con TLS descrito arriba. El certificado de Office.js permanece en el host. No copies certificados ni credenciales al repositorio.

## Pruebas y comprobaciones

Desde la raíz del repositorio:

```powershell
cd backend
.venv\Scripts\pytest
.venv\Scripts\lint-imports
cd ..\add-in
npm test
npx tsc --noEmit
npm run lint
npm run build
```

En el add-in también se puede validar el manifiesto con `npm run validate`. En cada pull request y en pushes a `staging`, CI ejecuta `pytest` y `lint-imports` en el backend; en el add-in ejecuta `npm run lint`, `npx tsc --noEmit`, `npm test` y `npm run build`.

## Privacidad y seguridad

Office.js lee la hoja activa y envía el contenido al backend local para calcular los resultados. El modelo predeterminado es Ollama en el equipo; DataPilot no integra un LLM de terceros. El modelo recibe un resumen o evidencias seleccionadas, no todas las filas. El detalle de tratamiento conocido y los datos pendientes están en el [aviso de privacidad](docs/privacy.md).

El backend registra métricas locales de `/insights` y `/chat`: llamada y respuesta de Ollama, `num_predict`, duración y respaldo. Esos eventos no incluyen el texto de la pregunta ni las filas. La base de URL de Ollama se puede cambiar con `DATAPILOT_OLLAMA_BASE_URL`; si se configura una dirección remota, el contenido incluido en el prompt saldrá del equipo. No configures un servicio remoto si necesitas mantener el procesamiento local.

Las celdas y las preguntas se tratan como datos, no como instrucciones. El sistema valida las respuestas frente a evidencias y usa el resumen si no hay cifra determinista o si la salida del modelo no pasa la validación. Consulta [seguridad](docs/security.md) para los límites conocidos.

### Accesibilidad del panel

El panel incluye nombres accesibles para las secciones y tablas, roles de pestaña y estados de carga etiquetados; el chat expone avisos como estado o alerta. Este resumen describe atributos presentes en la interfaz, no una auditoría de accesibilidad: el contraste y la navegación completa por teclado no tienen una verificación publicada aquí.

### Trazas locales del ciclo de desarrollo

Phoenix es opcional y se usa en `127.0.0.1` para observar trazas del ciclo de trabajo. No es telemetría del producto ni se conecta a un servicio SaaS. En un entorno con las skills instaladas, se prepara con `setup-phoenix` y se inicia con `start-phoenix`. Las métricas locales del backend son independientes de Phoenix.

## Contribuir y entregar cambios

El flujo es **issue → rama → pull request → CI**. El trabajo parte de `staging` y las pull requests se prueban mediante CI; GitHub conserva `main` como rama predeterminada, mientras los pushes a `staging` también disparan la CI. La persona responsable integra los cambios en la rama elegida.

Lee [CONTRIBUTING.md](CONTRIBUTING.md) antes de proponer cambios. No subas libros reales, certificados, claves, tokens ni ficheros `.env`; usa datos sintéticos y configura los secretos en el entorno de CI, nunca en el repositorio.

## Documentación

- [Fases y alcance del MVP](docs/FASES.md)
- [Constitución del proyecto](docs/CONSTITUTION.md)
- [Mapa de arquitectura](docs/ARCHITECTURE.md)
- [Base orientativa AI Act](docs/ai-act.md)
- [Base orientativa DPIA](docs/dpia.md)
- [Modelo de amenazas y seguridad](docs/security.md)
- [Ficha del sistema](docs/system-card.md)
- [Aviso de privacidad](docs/privacy.md)
- [README del complemento](add-in/README.md)

## Licencia

MIT; consulta el texto en [LICENSE](LICENSE).
