# DataPilot

Complemento de Microsoft Excel (Task Pane) que analiza la hoja activa con cálculo estadístico en Python y explicaciones de un LLM local (Ollama). El usuario no sale de Excel, no exporta archivos y no escribe código.

Fases del MVP, criterios de hecho y mapeo de issues: [docs/FASES.md](docs/FASES.md).

Mapa de capas (add-in y backend, dependencias, errores): [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Estado

- **Gráficos:** además de elegir el tipo, se pueden configurar las columnas X, Y, categoría y medida entre las compatibles con el perfil y el gráfico.
- **Chat:** conserva las preguntas y respuestas durante la sesión del panel, admite seguimientos y consulta valores categóricos con recuentos, fechas distintas, rankings, conteo de columnas, rango de fechas, titulares y cifras derivadas disponibles en el resumen (porcentaje de celdas vacías, periodo con mayor valor y suma de totales numéricos). Las listas muestran como máximo 20 valores y avisan «y N más» cuando corresponde; el modelo recibe evidencias, no filas de la hoja.
- **Salud del backend:** `GET https://localhost:8000/health` comprueba la disponibilidad del servicio sin recibir datos de la hoja.
- **Add-in (fases 2 a 8):** lee la hoja activa con un tope de 50.000 filas o 500.000 celdas y muestra el rango con sus recuentos; si la hoja supera ese límite, el panel muestra «Hoja recortada» y trabaja con la parte leída; con el backend arrancado, envía la rejilla completa (con `values`, `text` y `formulas`) en una sola petición `POST /analyze` que devuelve perfil, calidad, anomalías, comparación de periodos y una referencia al resumen cacheado; las peticiones individuales al backend no envían `formulas` salvo `POST /quality`, que también las necesita; pinta el perfil por columna (tipo, únicos, estadísticas) y el diagnóstico de calidad (resumen por tipo y lista de incidencias, con «Reanalizar»); las tablas de calidad y anomalías muestran como mucho 100 incidencias, con «y N más» cuando hay más; detecta anomalías potenciales: el motor calcula los atípicos y el panel pinta la tabla de hallazgos con el método y la columna visibles, junto a fila, valor, desviación y motivo, y un mensaje cuando no hay ninguno; compara periodos: el más reciente frente al anterior (mes, trimestre o año), a la que se suma la de dos intervalos elegidos, con su tabla de periodos, valores, filas y variaciones; una hoja sin columna temporal válida no muestra comparaciones; con el perfil listo, añade la sección de gráficos: recomienda un tipo según las columnas y permite elegir entre líneas, barras, circular, histograma y dispersión, dibujados en el panel sin peticiones nuevas al backend; con el motor caído, muestra «Motor local no disponible» con «Reintentar»; en la fase 8 añade el informe de insights: «Explicar resultados» pide al motor conclusiones con evidencias, cada frase lleva sus datos calculados y se indica si la redacción vino del modelo local o del resumen; el chat consulta el resumen con la referencia vigente devuelta por `/analyze` o `/periods`, permite preguntas de seguimiento y preguntas sobre una o más cifras disponibles en el resumen, y muestra las cifras calculadas con su fuente y el aviso si la hoja se leyó recortada; autocompleta columnas del perfil y métricas admitidas con un tope de 500 caracteres, reconoce alias deterministas y compara dos meses nombrados solo con evidencia inequívoca; distingue los motivos de respaldo y permite copiar pregunta, respuesta, cifras y fuente por turno. El panel bloquea nuevas preguntas hasta recibir la referencia de la granularidad e intervalos activos; ver [add-in/README.md](add-in/README.md).
- **Backend (fases 3, 4, 6, 7 y 8):** sirve `POST https://localhost:8000/analyze` con los cuatro análisis iniciales (perfil, calidad, anomalías y periodos) en una sola petición que recibe el payload completo con `values`, `text` y `formulas`, y devuelve una referencia al resumen cacheado; `POST https://localhost:8000/profile` con el perfil de la hoja: tipos de columna, valores únicos y estadísticas descriptivas; `POST https://localhost:8000/quality` con el diagnóstico de calidad: resumen por tipo de incidencia y lista de incidencias; `POST https://localhost:8000/periods` con la comparación de periodos: la del más reciente frente al anterior (mes, trimestre o año), a la que se suma la de dos intervalos elegidos, con los periodos, valores, filas y variaciones de cada comparación, y una referencia al resumen calculado para esa granularidad e intervalos; y `POST https://localhost:8000/anomalies` con la detección de anomalías potenciales: cada hallazgo lleva columna, fila, valor, método del catálogo (IQR, Z-Score, Modified Z-Score y media móvil), desviación y motivo; `POST https://localhost:8000/insights` devuelve el informe en lenguaje natural con cada conclusión ligada a evidencias del resumen, y `POST https://localhost:8000/chat` exige una referencia vigente y recibe la pregunta y el contexto mínimo (`previousEvidenceId`, `truncated`), sin rejilla; responde 422 si falta la referencia o se envía la rejilla, y 404 si ya no está vigente. El motor calcula de forma determinista las cifras solicitadas que están disponibles en el resumen y Ollama solo redacta a partir de las evidencias seleccionadas; `POST /chat` incluye `fallbackReason` para distinguir `sin-cifra-determinista`, `modelo-no-disponible` y `redaccion-rechazada`; ver [docs/FASES.md](docs/FASES.md).

## Entorno local

```text
git clone https://github.com/josemii01/DataPilot.git
cd DataPilot
```

### Complemento Excel

```bash
cd add-in
npm install
npx office-addin-dev-certs install
npm start
```

En Excel (Windows), pestaña **Inicio** → **DataPilot** → **Abrir panel**.

### Motor Python (backend)

```powershell
cd backend
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
```

El informe y el chat funcionan sin modelo y se redactan solo con el resumen calculado. El chat reutiliza la referencia al resumen cacheado, resuelve preguntas de seguimiento y puede responder con las cifras deterministas que pide la pregunta y están disponibles en el resumen; si la hoja se leyó recortada, la respuesta avisa que las cifras cubren solo la parte leída. Para que Ollama redacte explicaciones con evidencia seleccionada:

1. Instala [Ollama](https://ollama.com/) y arranca `ollama serve`.
2. Registra el modelo desde su GGUF (sirve cualquier modelo de Ollama o GGUF local; el nombre es el que uses en `ollama create`):

```powershell
"FROM <ruta al Qwen3.5-9B-Q4_K_M.gguf>" | Set-Content Modelfile
ollama create qwen3.5-9b -f Modelfile
```

3. Comprueba que está cargado con `ollama list`.

Por defecto el motor busca el modelo `qwen3.5-9b` en `http://localhost:11434`.

### Cambiar de modelo local

Las variables de entorno fijan el modelo sin tocar código; cámbialas antes de arrancar uvicorn y reinicia el servicio:

```powershell
$env:DATAPILOT_OLLAMA_MODEL = "qwen3.5-9b"          # el nombre de `ollama create` o `ollama pull`
$env:DATAPILOT_OLLAMA_BASE_URL = "http://localhost:11434"  # otro servidor Ollama, si lo hay
$env:DATAPILOT_OLLAMA_NUM_PREDICT = "1024"          # tope de tokens de la respuesta; 0 sin tope
$env:DATAPILOT_OLLAMA_JSON_FORMAT = "0"             # solo si el modelo rinde peor con salida JSON forzada
$env:DATAPILOT_OLLAMA_THINK = "1"                   # activa el razonamiento de los modelos que piensan
$env:DATAPILOT_OLLAMA_TIMEOUT = "60"                # plazo del motor en segundos; 0 sin plazo (el panel corta a 90 s)
```

Los modelos que razonan (p. ej. Qwen 3.5) llegan con el razonamiento apagado: con él activado gastan el tope de tokens pensando y la respuesta llega vacía; si lo activas, sube también `DATAPILOT_OLLAMA_NUM_PREDICT`.

El adaptador pide siempre JSON y lo valida. Para el informe recibe el resumen; para el chat, solo las evidencias elegidas y como máximo dos titulares pertinentes. Si el modelo no está disponible, no responde o su redacción no valida, el informe se redacta solo con el resumen calculado; en el chat, `fallbackReason` distingue `modelo-no-disponible` y `redaccion-rechazada` cuando hay evidencia, y `sin-cifra-determinista` cuando la pregunta no tiene una cifra disponible.

Pruebas y verificación de fronteras:

```powershell
cd backend
.venv\Scripts\pytest
.venv\Scripts\lint-imports
```

Arranque del servicio con TLS en `https://localhost:8000`, reutilizando el certificado de desarrollo del complemento (instalado antes con `npx office-addin-dev-certs install` desde `add-in/`):

```powershell
cd backend
.venv\Scripts\uvicorn src.main:app --host 127.0.0.1 --port 8000 --ssl-keyfile "$env:USERPROFILE\.office-addin-dev-certs\localhost.key" --ssl-certfile "$env:USERPROFILE\.office-addin-dev-certs\localhost.crt"
```

El host y el puerto se pasan a uvicorn con `--host` y `--port`. Si el panel no usa el puerto 3000, permite su origen antes de arrancar:

```powershell
$env:DATAPILOT_CORS_ORIGINS = "https://localhost:3000,https://localhost:3001"
```

El panel llama a `https://localhost:8000/analyze` (perfil, calidad, anomalías, comparación de periodos y referencia al resumen en una sola petición con el payload completo), `https://localhost:8000/periods` al cambiar la granularidad o los intervalos y recibe la referencia correspondiente a esa configuración, y `https://localhost:8000/insights`. Para `https://localhost:8000/chat`, envía la pregunta, la referencia vigente y solo el contexto mínimo de seguimiento (`previousEvidenceId`, `truncated`), sin reenviar la rejilla; el panel bloquea la consulta hasta tener la referencia vigente de la configuración activa. Con el motor parado o con un origen no permitido, el aviso «Motor local no disponible» ofrece reintentar.

## Delivery workflow (APM)

Instalado **venturars/delivery-workflow#v4.6.0** para **Cursor** y **OpenCode** (`apm.yml`).

1. `cp .env.example .env` y define `FORGE_TOKEN` (o `GITHUB_TOKEN`).
2. **Cursor:** abre el proyecto; skills en `.agents/skills/`; orquestador `/delivery-workflow`.
3. **OpenCode:** ejecuta `/configure-models` una vez; luego `/delivery-workflow` o `/check-status`.
4. Tras `apm install` / `apm update`, versiona `apm.yml` y `apm.lock.yaml`. Skills locales se regeneran con APM (no van en git).

Documentación del paquete: [delivery-workflow](https://github.com/venturars/delivery-workflow).

## Licencia

MIT; el texto está en [LICENSE](LICENSE) y coincide con la declaración de `add-in/package.json`.
