# DataPilot

Complemento de Excel (Task Pane) con motor de análisis local en Python y LLM en el mismo equipo.

Objetivo, alcance y principios: [docs/CONSTITUTION.md](docs/CONSTITUTION.md).

## Documentos

- [README.md](README.md): requisitos, comandos y uso local.
- [add-in/README.md](add-in/README.md): instalación, estructura y alcance del complemento.
- [docs/CONSTITUTION.md](docs/CONSTITUTION.md): objetivo, alcance y principios.
- [docs/FASES.md](docs/FASES.md): fases del MVP y límites de cada una.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): capas, módulos y fronteras.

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
- Explicaciones locales (opcional): modelo por defecto `qwen3.5-9b`, registrado en Ollama desde su GGUF con `ollama create`; se cambia sin tocar código con `DATAPILOT_OLLAMA_MODEL`, `DATAPILOT_OLLAMA_BASE_URL`, `DATAPILOT_OLLAMA_NUM_PREDICT`, `DATAPILOT_OLLAMA_JSON_FORMAT`, `DATAPILOT_OLLAMA_THINK` y `DATAPILOT_OLLAMA_TIMEOUT` (el panel corta a 90 s). Sin Ollama, el informe y el chat se redactan solo con el resumen calculado.

## Cómo se trabaja

Mode: team. Rama base: `staging`. Una issue por sesión; merge a la rama base lo hace la persona.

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
<!-- /delivery-workflow:context7 -->
