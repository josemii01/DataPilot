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
- Docker Compose es opcional y ejecuta el backend detrás de un proxy HTTPS; Ollama se puede activar aparte.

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

1. Abre `demo-datapilot.xlsx` en Excel y deja activa la hoja **Ventas**. La hoja **Calidad** del mismo libro concentra las incidencias deliberadas.
2. Arranca el complemento con `npm start` en el host y elige el motor: FastAPI local con TLS o Docker con el proxy TLS incluido, como se explica abajo. Al abrir el panel, este lee y analiza la hoja automáticamente; si pregunta si la primera fila es encabezado, confirma que sí.
3. Sin salir de Excel, recorre **Perfil**, **Calidad**, **Anomalías**, **Periodos** y **Gráficos**. Abre **Chat**: en esa misma sección están el chat y **Insights con evidencias**. Pulsa **Explicar resultados** para generar insights y **Preguntar** para enviar una pregunta.
4. Comprueba los resultados de la tabla de abajo. En **Ventas**, pregunta **«¿Cuántas celdas vacías hay?»**; la cifra esperada es **0**, y **«¿Cuántas anomalías detecta IQR?»**, con **3**. Cambia a la hoja **Calidad** y repite la primera pregunta: la cifra esperada es **3**. La respuesta debe mostrar la fuente calculada. Para repetir el análisis, pulsa **Reanalizar**.

### Catálogo verificado de los libros

Los valores corresponden al análisis de los libros versionados. Las filas de anomalías son números de Excel e incluyen el encabezado en la numeración. En las cuatro hojas, el gráfico recomendado es de línea, con `fecha` en el eje y `unidades` como valor.

| Libro y hoja | Perfil: columnas, tipo y valores |
|---|---|
| `demo-datapilot.xlsx`, **Ventas** | `fecha`: temporal, 36 valores únicos, del 2025-10-06 al 2026-03-27; `producto`: categórica, 4 (Ratón 10, Teclado 9, Webcam 9, Auriculares 8); `provincia`: categórica, 5 (Madrid 14, Barcelona 7, Valencia 6, Sevilla 5, Ciudad Real 4); `unidades`: numérica, 10 valores únicos, mínimo 7, máximo 120, suma 493, media 13.69; `facturación`: numérica, 35 valores únicos, mínimo 147.23, máximo 4800, suma 14736.75, media 409.35. |
| `demo-datapilot.xlsx`, **Calidad** | `fecha`: temporal, 13 valores únicos, del 2026-01-05 al 2026-03-30; `producto`: categórica, 4 (Teclado 4, Ratón 4, Webcam 3, Auriculares 2); `provincia`: categórica, 7 (Madrid 5, Barcelona 2, Valencia 2, Sevilla 2, Ciudad Real 1, C. Real 1, CIUDAD REAL 1); `unidades`: numérica, 3 valores únicos, mínimo 7, máximo 10, suma 104, media 8.67; `facturación`: numérica, 4 valores únicos, mínimo 147, máximo 210, suma 2184, media 182. |
| `hoja-prueba.xlsx`, **Ventas** | `fecha`: temporal, 12 valores únicos, del 2026-01-03 al 2026-03-28; `producto`: categórica, 4 (Teclado 4, Raton 3, Monitor 3, Portatil 2); `provincia`: categórica, 4 (Madrid 5, Barcelona 3, Valencia 3, Sevilla 1); `unidades`: numérica, 11 valores únicos, mínimo 1, máximo 500, suma 556, media 46.33; `facturación`: numérica, 12 valores únicos, mínimo 15, máximo 999, suma 2206.25, media 183.85. |
| `hoja-prueba.xlsx`, **Calidad** | `fecha`: temporal, 9 valores únicos, del 2026-01-03 al 2026-03-21; `producto`: categórica, 4 (Monitor 3, Teclado 2, Raton 2, Portatil 1); `provincia`: categórica, 7 (Madrid 2, Barcelona 2, Ciudad Real 1, Valencia 1, C. Real 1, Sevilla 1, CIUDAD REAL 1); `unidades`: numérica, 7 valores únicos, mínimo 2, máximo 13, suma 44, media 6.29; `facturación`: numérica, 8 valores únicos, mínimo 45.5, máximo 200, suma 932.75, media 116.59. |

| Libro y hoja | Gráfico recomendado | Periodos mensuales de `unidades` | Insights de respaldo: ID y texto |
|---|---|---|---|
| `demo-datapilot.xlsx`, **Ventas** | Línea, `fecha` → `unidades`; 36 puntos, rango 7–120, máximo 120 el 17/03/2026. | 2026-03: suma 185 (6 filas); 2026-02: suma 64 (6 filas); variación +121 (+189.06 %). Trimestre 2026-Q1: 301 (18 filas) frente a 2025-Q4: 192 (+109, +56.77 %); año 2026: 301 frente a 2025: 192. | `profile.column-3.mean`: «Media de unidades: 13.69.»; `quality.empty-cell`: «Celdas vacías: 0.»; `periods.latest.percentage-change`: «Variación porcentual del último periodo: 189.06.»; `anomalies.count`: «Anomalías potenciales: 11.». |
| `demo-datapilot.xlsx`, **Calidad** | Línea, `fecha` → `unidades`; 14 puntos, rango 7–10, máximo 10. | 2026-03: suma 42 (5 filas); 2026-02: suma 28 (3 filas); variación +14 (+50 %). Trimestre y año 2026: 104 (12 filas); periodo anterior vacío. | `profile.column-3.mean`: «Media de unidades: 8.67.»; `quality.empty-cell`: «Celdas vacías: 3.»; `periods.latest.percentage-change`: «Variación porcentual del último periodo: 50.»; `anomalies.count`: «Anomalías potenciales: 0.». |
| `hoja-prueba.xlsx`, **Ventas** | Línea, `fecha` → `unidades`; 12 puntos, rango 1–500, máximo 500 el 28/03/2026. | 2026-03: suma 519 (5 filas); 2026-02: suma 15 (3 filas); variación +504 (+3360 %). Trimestre y año 2026: suma 556; periodo anterior vacío. | `profile.column-3.mean`: «Media de unidades: 46.33.»; `quality.empty-cell`: «Celdas vacías: 0.»; `periods.latest.percentage-change`: «Variación porcentual del último periodo: 3360.»; `anomalies.count`: «Anomalías potenciales: 8.». |
| `hoja-prueba.xlsx`, **Calidad** | Línea, `fecha` → `unidades`; 7 puntos, rango 2–13, máximo 13 el 21/03/2026. | 2026-03: suma 13 (1 fila); 2026-02: suma 14 (3 filas); variación -1 (-7.14 %). Trimestre y año 2026: suma 44; periodo anterior vacío. | `profile.column-3.mean`: «Media de unidades: 6.29.»; `quality.empty-cell`: «Celdas vacías: 6.»; `periods.latest.percentage-change`: «Variación porcentual del último periodo: -7.14.»; `anomalies.count`: «Anomalías potenciales: 1.». |

Calidad y anomalías: `demo-datapilot.xlsx` / **Ventas** no tiene incidencias en los cinco tipos; `facturación`, fila 28, valor 4800, aparece con `iqr`, `z-score`, `modified-z-score` y `moving-average`; `unidades`, fila 35, valor 120, con los cuatro métodos; y `facturación`, fila 35, valor 2100, con `iqr`, `modified-z-score` y `moving-average`. `demo-datapilot.xlsx` / **Calidad** tiene `empty-cell=3`, `duplicate-row=1`, `excel-error=1`, `wrong-type=1` e `inconsistent-category=2`, y no tiene anomalías. `hoja-prueba.xlsx` / **Ventas** no tiene incidencias en esos cinco tipos; `facturación`, fila 12, valor 999, y `unidades`, fila 13, valor 500, aparecen con los cuatro métodos. **Calidad** de `hoja-prueba.xlsx` tiene 10 filas de datos, `empty-cell=6`, `excel-error=1`, `wrong-type=1` e `inconsistent-category=2`; `unidades`, fila 11, valor 13, aparece con `moving-average`. La fórmula deliberada `=D2+D3` se conserva en `hoja-prueba.xlsx`, que además incluye la hoja **Como probar**.

Los tests deterministas comprueban los resultados calculados del catálogo, incluidos perfil, calidad, anomalías, periodos e insights de respaldo. Comprueba a mano en Excel que el panel presenta sus secciones y que el gráfico recomendado se dibuja correctamente; los tests no verifican esa visualización.

### Docker opcional

Docker ejecuta FastAPI detrás de un proxy TLS y puede añadir Ollama mediante su perfil. El compose no sustituye `npm start`: arranca el complemento en el host para abrir Excel y conectar Office.js. Instala primero el certificado local que usa Office:

```powershell
npx office-addin-dev-certs install
docker compose up --build api proxy
```

El proxy publica HTTPS en `127.0.0.1:8000` y reenvía al puerto 8000 HTTP del servicio `api`. La API también queda disponible directamente para diagnóstico como HTTP en `127.0.0.1:8001`, mapeado a `8000` dentro del contenedor. El proxy monta en solo lectura los certificados de desarrollo generados por `office-addin-dev-certs`; no copies certificados ni credenciales al repositorio. El bind `./backend/src` es deliberado para desarrollo local: el contenedor usa el código del host. Si ejecutas la imagen sin ese volumen, usa el código empaquetado mediante `COPY` durante el build.

Para arrancar también Ollama, disponible en `127.0.0.1:11434`, y crear el modelo desde un GGUF local:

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

El complemento usa `https://localhost:8000`, atendido por el proxy. También puedes usar el arranque local de FastAPI con TLS descrito arriba. El certificado permanece en el host y se monta en el proxy en solo lectura.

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

El backend registra métricas locales de `/insights` y `/chat`: `ollama_called` indica si se llamó a Ollama, `ollama_responded` si Ollama respondió y `explanation_accepted` si la explicación se aceptó; también registra `num_predict`, duración y respaldo. «Ollama respondió» no equivale a «la explicación fue aceptada»: una respuesta recibida puede no superar la validación. Los eventos no incluyen el texto de la pregunta ni las filas. La base de URL de Ollama se puede cambiar con `DATAPILOT_OLLAMA_BASE_URL`; si se configura una dirección remota, el contenido incluido en el prompt saldrá del equipo. No configures un servicio remoto si necesitas mantener el procesamiento local.

Las celdas y las preguntas se tratan como datos, no como instrucciones. El sistema valida las respuestas frente a evidencias y usa el resumen si no hay cifra determinista o si la salida del modelo no pasa la validación. Consulta [seguridad](docs/security.md) para los límites conocidos.

### Accesibilidad del panel

El panel incluye nombres accesibles para las secciones y tablas, roles de pestaña y estados de carga etiquetados; el chat expone avisos como estado o alerta. Este resumen describe atributos presentes en la interfaz, no una auditoría de accesibilidad: el contraste y la navegación completa por teclado no tienen una verificación publicada aquí.

### Trazas locales del ciclo de desarrollo

Phoenix es opcional y se usa en `127.0.0.1` para observar trazas del ciclo de trabajo. No es telemetría del producto ni se conecta a un servicio SaaS. En un entorno con las skills instaladas, `/setup-phoenix apply` crea `.phoenix/` y escribe `PHOENIX_COLLECTOR_ENDPOINT=http://127.0.0.1:6006` en `.env`; `/start-phoenix` arranca el colector con `uvx arize-phoenix==23.0.0 serve` solo en local y `/stop-phoenix` lo detiene. Las variables opcionales están documentadas en `.env.example`; sin `PHOENIX_COLLECTOR_ENDPOINT` no se envían trazas. Las métricas locales del backend son independientes de Phoenix.

Para ver en vivo las llamadas del motor mientras haces la demo, arranca el escucha local en una terminal:

```powershell
cd backend
.venv\Scripts\python.exe scripts/demo_trace.py
```

Se queda abierto en `http://127.0.0.1:8765/trace` hasta que pulses Ctrl+C. Arranca el backend en otra terminal con `DATAPILOT_TRACE_ENDPOINT=http://127.0.0.1:8765/trace`; cada petición a `/insights` o `/chat` añade una línea `EVENTO LOCAL` con el endpoint, si se llamó a Ollama, si se aceptó la redacción, `num_predict`, duración, tokens de entrada y salida y el motivo de respaldo. No se envían filas ni texto de pregunta, y el envío es best effort: si el escucha no está, la petición sigue respondiendo igual. El puerto se cambia con `DATAPILOT_TRACE_PORT`. Con `--once` el script hace la demo puntual de eventos de LangGraph y consumo exacto de Ollama sobre un prompt sintético.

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
