# DataPilot

Complemento de Excel (Task Pane) con motor de análisis local en Python y LLM en el mismo equipo.

Objetivo, alcance y principios: [docs/CONSTITUTION.md](docs/CONSTITUTION.md).

## Documentos

- [README.md](README.md): requisitos, comandos y uso local.
- [add-in/README.md](add-in/README.md): instalación, estructura y alcance del complemento.
- [docs/CONSTITUTION.md](docs/CONSTITUTION.md): objetivo, alcance y principios.
- [docs/FASES.md](docs/FASES.md): fases del MVP y límites de cada una.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): capas, módulos y fronteras.
- [docs/privacy.md](docs/privacy.md): aviso informativo sobre el tratamiento local.
- [docs/security.md](docs/security.md): guardrails, riesgos y límites de seguridad.
- [docs/ai-act.md](docs/ai-act.md), [docs/dpia.md](docs/dpia.md) y [docs/system-card.md](docs/system-card.md): bases orientativas con datos pendientes marcados.
- [CONTRIBUTING.md](CONTRIBUTING.md) y [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md): contribuciones y conducta esperada.

## Comandos

- Instalar add-in: `cd add-in && npm install`
- Certificado HTTPS de desarrollo: `cd add-in && npx office-addin-dev-certs install`
- Arrancar Excel y el panel: `cd add-in && npm start`
- Lint: `cd add-in && npm run lint`
- Formato: `cd add-in && npm run lint:fix`
- Build: `cd add-in && npm run build`
- Validar manifiesto: `cd add-in && npm run validate`
- Parar: `cd add-in && npm stop`
- Pruebas del frontend (Vitest): `cd add-in && npm test`
- Entorno del backend: `cd backend && python -m venv .venv && .venv\Scripts\pip install -r requirements.txt`
- Pruebas del backend (pytest): `cd backend && .venv\Scripts\pytest`
- Fronteras del backend (import-linter): `cd backend && .venv\Scripts\lint-imports`
- Arrancar el backend (uvicorn con TLS en `https://localhost:8000`): `cd backend && .venv\Scripts\uvicorn src.main:app --host 127.0.0.1 --port 8000 --ssl-keyfile "$env:USERPROFILE\.office-addin-dev-certs\localhost.key" --ssl-certfile "$env:USERPROFILE\.office-addin-dev-certs\localhost.crt"`
- Docker opcional (solo API): `docker compose up --build api`
- Docker opcional (API y perfil Ollama): `docker compose --profile ollama up --build`
- Explicaciones locales (opcional): modelo por defecto `qwen3.5-9b`, registrado en Ollama desde su GGUF con `ollama create`; se cambia sin tocar código con `DATAPILOT_OLLAMA_MODEL`, `DATAPILOT_OLLAMA_BASE_URL`, `DATAPILOT_OLLAMA_NUM_PREDICT`, `DATAPILOT_OLLAMA_JSON_FORMAT`, `DATAPILOT_OLLAMA_THINK` y `DATAPILOT_OLLAMA_TIMEOUT` (el panel corta a 90 s). Sin Ollama, el informe y el chat se redactan solo con el resumen calculado.
- Concurrencia Ollama: `DATAPILOT_OLLAMA_MAX_CONCURRENT` fija un entero positivo y vale `1` por proceso local si no se configura. `/insights` y `/chat` emiten métricas locales sin texto de pregunta ni filas de la hoja.

## Cómo se trabaja

Mode: team. Rama base de trabajo: `staging`; GitHub tiene `main` como rama predeterminada. Las pull requests ejecutan CI y los pushes a `staging` también. Una issue por sesión; merge a la rama base lo hace la persona. No se guardan tokens, certificados ni `.env` en Git.

Phoenix es opcional para las trazas locales del ciclo de trabajo y escucha en `127.0.0.1`; se configura con `/setup-phoenix apply` (variable `PHOENIX_COLLECTOR_ENDPOINT`, valor por defecto `http://127.0.0.1:6006`, documentada en `.env.example`) y se inicia con `/start-phoenix`. No sustituye a las métricas locales de las peticiones del backend.

## Idioma

Español en documentación, commits y respuestas. Identificadores de código en inglés.

<!-- delivery-workflow:context7 -->
- `@fluentui/react-components`
- `@fluentui/react-icons`
- `core-js`
- `es6-promise`
- `react`
- `react-dom`
- `recharts`
- `regenerator-runtime`
- `@babel/core`
- `@babel/preset-env`
- `@babel/preset-typescript`
- `@testing-library/jest-dom`
- `@testing-library/react`
- `acorn`
- `babel-loader`
- `copy-webpack-plugin`
- `eslint-plugin-office-addins`
- `eslint-plugin-react`
- `file-loader`
- `html-loader`
- `html-webpack-plugin`
- `jsdom`
- `less`
- `less-loader`
- `office-addin-cli`
- `office-addin-debugging`
- `office-addin-dev-certs`
- `office-addin-lint`
- `office-addin-manifest`
- `office-addin-prettier-config`
- `os-browserify`
- `process`
- `source-map-loader`
- `ts-loader`
- `vitest`
- `webpack`
- `webpack-cli`
- `webpack-dev-server`
- `fastapi`
- `pydantic`
- `uvicorn`
- `pandas`
- `numpy`
- `langgraph`
- `langchain-ollama`
- `pytest`
- `httpx`
- `import-linter`
- `@types/lodash`
- `@types/office-js`
- `@types/office-runtime`
- `@types/react`
- `@types/react-dom`
- `@types/webpack`
- `typescript`
- `openpyxl`
<!-- /delivery-workflow:context7 -->
