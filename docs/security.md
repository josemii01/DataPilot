# Seguridad

Este documento describe controles implementados y límites conocidos. No es una certificación ni una garantía de seguridad.

## Límites y activos

El libro permanece en Excel. El complemento envía la hoja activa al backend FastAPI local para calcular resultados. El modelo predeterminado es Ollama en el mismo equipo y recibe el resumen o evidencias seleccionadas, no todas las filas. El backend no persiste el historial; mantiene resúmenes en memoria.

La configuración permite cambiar `DATAPILOT_OLLAMA_BASE_URL`. Al apuntarla a un servidor remoto, el resumen, las evidencias y la pregunta incluida en el prompt pueden salir del equipo. DataPilot no añade controles de acceso o rate-limit para un tercero; no integra un servicio de LLM de terceros por defecto.

## Guardrails del modelo

- El prompt separa los datos calculados de las instrucciones y dice que las celdas y las preguntas son datos, no órdenes.
- El modelo solo recibe un resumen o evidencias seleccionadas y no recibe la rejilla completa.
- Python calcula las cifras; la validación descarta cifras, causas o redacciones que no coinciden con las evidencias.
- `/insights` y `/chat` no llaman al modelo si no hay una cifra determinista que respalde la respuesta.
- Si Ollama no está disponible o su salida no pasa la validación, la aplicación responde desde el resumen.
- `DATAPILOT_OLLAMA_MAX_CONCURRENT` limita las generaciones simultáneas por proceso. Su valor predeterminado es `1`; el valor configurado debe ser un entero positivo.

Las pruebas de `backend/tests/test_prompt_injection.py` cubren instrucciones maliciosas en una celda y en la pregunta, una cifra inyectada y el rechazo de la redacción del modelo. Estas barreras reducen el riesgo, pero no demuestran resistencia a todas las inyecciones ni sustituyen la revisión humana.

## Métricas locales

Las llamadas a `/insights` y `/chat` escriben métricas mediante el logging local: endpoint, `ollama_called` (si se llamó a Ollama), `ollama_responded` (si Ollama respondió) y `explanation_accepted` (si se aceptó la explicación), además de `num_predict`, duración en milisegundos, respaldo, estado de resolución y, cuando existe, motivo del respaldo. Una respuesta de Ollama no implica que la explicación se haya aceptado. El evento métrico no incluye el texto de la pregunta ni las filas. El backend no envía estas métricas a terceros.

## Riesgos pendientes

- No hay autenticación del backend local; CORS restringe orígenes del complemento, pero no reemplaza autenticación.
- No se configura rate-limit hacia proveedores externos. La URL del modelo es configurable y la responsabilidad de controlar un destino remoto queda sin resolver.
- No se documenta una política de retención ni el endurecimiento del equipo, Excel, Ollama o Docker del usuario.
- Las métricas son logs locales y su rotación o borrado dependen del entorno de ejecución.
- No hay una auditoría de seguridad independiente ni una evaluación integral de accesibilidad publicada.

No uses hojas reales con datos sensibles hasta que la persona responsable valore estos límites y el destino efectivo de Ollama.
