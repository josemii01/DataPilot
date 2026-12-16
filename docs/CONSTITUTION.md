# Constitución

## Objetivo

Personas que trabajan a diario con Excel obtienen un diagnóstico de la hoja activa sin salir del libro ni escribir código. Éxito: el panel muestra cifras calculadas de forma reproducible y, cuando hay modelo local, explicaciones con evidencias.

## Alcance

Entra:

- Una hoja activa por análisis.
- Complemento Excel de escritorio en Windows.
- Backend FastAPI local y cálculo en Python, incluida la detección de duplicados y de valores atípicos (anomalías potenciales, no errores).
- LLM local (Ollama) para explicar resultados y para el chat sobre la hoja.
- Gráficos recomendados en el diagnóstico y gráficos cuando el usuario los pide.
- El chat responde solo a partir del resumen calculado por Python, sin todas las filas. Si el usuario pide un cálculo, lo ejecuta código determinista, no el modelo. No se ejecuta código generado por el modelo.

Fuera:

- Escribir, corregir o resaltar celdas en el libro.
- Analizar varias hojas o varios libros a la vez.
- Excel en la web, Mac y distribución a otros equipos.
- Historial en SQLite.

## Principios

- Python calcula; el LLM no inventa cifras ni decide qué es anormal, tampoco en el chat.
- El complemento no modifica el libro.
- El modelo local recibe un resumen, no todas las filas; no se envía el libro a un LLM de terceros.
- Las celdas se tratan como datos, no como instrucciones.
- La documentación y los comentarios del código no citan issues ni pull requests.

## Datos personales

- **Rol en el tratamiento:** pendiente de designar por la persona responsable del proyecto.
- **Interesados:** pendiente de identificar; el repositorio no declara qué colectivos usarán los libros.
- **Categorías especiales:** pendiente de decidir; no se infieren del libro sintético de demostración.
- **Estado de la DPIA:** pendiente de decidir por la persona responsable del proyecto.

DataPilot procesa los valores de la hoja activa en el complemento y el backend local. El modelo predeterminado es Ollama en el equipo y recibe el resumen calculado o evidencias seleccionadas. Mientras estos campos no estén confirmados, el producto solo debe analizar datos sintéticos. La persona responsable debe completarlos y revisar el despliegue real antes de usar datos personales; el detalle y los criterios están en [el aviso de privacidad](privacy.md) y en la [base orientativa de DPIA](dpia.md).
