# Aviso de privacidad de DataPilot

Este aviso describe el flujo local de datos observado en el proyecto. Es una descripción informativa del producto, no una política aprobada ni una conclusión de cumplimiento legal.

## Datos que procesa

Al abrir el panel, el complemento lee mediante Office.js los valores, el texto mostrado, las fórmulas necesarias y la información de la hoja activa, y envía el payload al backend FastAPI local para calcular perfil, calidad, periodos y anomalías. Si la detección del encabezado es ambigua, el panel pide confirmación antes de analizar. **Reanalizar** vuelve a leer la hoja y repite el análisis; el producto está diseñado para no modificar el libro.

Si se usa Ollama, al pulsar **Explicar resultados** en la sección **Chat**, el adaptador recibe el resumen calculado para redactar insights; al pulsar **Preguntar**, recibe evidencias seleccionadas y la pregunta del chat. El modelo no recibe la rejilla completa. Sin Ollama o sin una cifra determinista, la aplicación puede responder desde el resumen sin llamar al modelo.

La configuración predeterminada usa Ollama en `http://localhost:11434`; no se integra un proveedor de LLM de terceros. `DATAPILOT_OLLAMA_BASE_URL` permite cambiar el destino: si se configura un servidor remoto, la parte del resumen, las evidencias y la pregunta que llegue al prompt puede salir del equipo. Comprueba el destino antes de usar datos sensibles.

## Dónde se procesan y conservan

- Office.js lee el libro en Excel; FastAPI procesa los datos localmente en el equipo.
- El backend mantiene en memoria de proceso un número limitado de resúmenes para las referencias activas. No hay persistencia de historial en SQLite.
- Los eventos métricos locales de `/insights` y `/chat` incluyen ruta, llamada y resultado de Ollama, `num_predict`, duración, respaldo y estado de resolución. El evento métrico no incluye la pregunta ni las filas.
- Ollama conserva su propio modelo en el equipo. La ubicación y las políticas de retención de esa instalación no las define este repositorio.
- Docker es opcional: la API publica el puerto solo en `127.0.0.1`; el complemento y Excel siguen en el host.

Las trazas opcionales de Phoenix pertenecen al ciclo de desarrollo: el colector por defecto es `http://127.0.0.1:6006` y no se envía nada si no se define `PHOENIX_COLLECTOR_ENDPOINT`. No son una función de analítica del producto ni salen del equipo. Evita introducir datos reales del libro en prompts de desarrollo.

## Campos pendientes

La persona responsable del proyecto debe confirmar el rol en el tratamiento, los colectivos de usuarios, si pueden incluirse categorías especiales, el despliegue real, los periodos de conservación y el estado de cualquier evaluación de impacto. Estos datos no se deducen de los libros sintéticos ni de la configuración local.
