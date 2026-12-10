# DataPilot

Complemento de Excel (Task Pane) con motor de análisis local en Python y LLM en el mismo equipo.

Objetivo, alcance y principios: [docs/CONSTITUTION.md](docs/CONSTITUTION.md).

## Documentos

- [README.md](README.md): requisitos, comandos y uso local.
- [docs/CONSTITUTION.md](docs/CONSTITUTION.md): objetivo, alcance, principios y datos personales.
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
- Pruebas del frontend (Vitest): `cd add-in && npm test` (el script se añadirá al configurar Vitest)

## Cómo se trabaja

Mode: team. Rama base: `staging`. Una issue por sesión; merge a la rama base lo hace la persona.

## Idioma

Español en documentación, commits y respuestas. Identificadores de código en inglés.
