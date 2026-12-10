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

- **Rol en el tratamiento:** El usuario de DataPilot es el responsable del tratamiento. DataPilot es una herramienta local y no actúa como encargado que almacene o envíe datos fuera del equipo.
- **Interesados:** Las personas que aparezcan en los libros analizados. No incluyen menores de 14 años.
- **Categorías especiales:** No se tratan intencionadamente. En libros reales no se pueden descartar.
- **Estado de la DPIA:** No necesaria: procesamiento local, sin persistencia y sin envío a terceros; esta valoración queda documentada aquí.
