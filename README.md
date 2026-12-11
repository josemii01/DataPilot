# DataPilot

Complemento de Microsoft Excel (Task Pane) que analiza la hoja activa con cálculo estadístico en Python y explicaciones de un LLM local (Ollama). El usuario no sale de Excel, no exporta archivos y no escribe código.

Fases del MVP, criterios de hecho y mapeo de issues: [docs/FASES.md](docs/FASES.md).

Mapa de capas (add-in y backend, dependencias, errores): [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Estado

- **Add-in (Fase 2):** lee la hoja activa y la muestra en el panel, sin backend; ver [add-in/README.md](add-in/README.md).
- **Backend:** pendiente (a partir de la fase 3 en [docs/FASES.md](docs/FASES.md)).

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

## Delivery workflow (APM)

Instalado **venturars/delivery-workflow#v4.0.0** para **Cursor** y **OpenCode** (`apm.yml`).

1. `cp .env.example .env` y define `FORGE_TOKEN` (o `GITHUB_TOKEN`).
2. **Cursor:** abre el proyecto; skills en `.agents/skills/`; orquestador `/delivery-workflow`.
3. **OpenCode:** ejecuta `/configure-models` una vez; luego `/delivery-workflow` o `/check-status`.
4. Tras `apm install` / `apm update`, versiona `apm.yml` y `apm.lock.yaml`. Skills locales se regeneran con APM (no van en git).

Documentación del paquete: [delivery-workflow](https://github.com/venturars/delivery-workflow).

## Licencia

Pendiente de definir por el titular del repositorio.