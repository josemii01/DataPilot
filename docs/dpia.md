# Base orientativa para una evaluación de impacto

Este documento reúne información técnica conocida para que la persona responsable valore si necesita una evaluación de impacto y la realice cuando corresponda. No decide si la DPIA es obligatoria, no la sustituye y no afirma conformidad legal.

## Operaciones conocidas

1. Office.js lee la hoja activa en Excel.
2. El complemento envía el payload al backend FastAPI local, que calcula resultados estadísticos.
3. El backend conserva resúmenes en memoria de proceso para las referencias activas, sin historial persistente en SQLite.
4. Si hay una cifra determinista, Ollama puede recibir un resumen para `/insights` o evidencias seleccionadas y una pregunta para `/chat`. La configuración predeterminada apunta a Ollama local; la URL puede modificarse.
5. El backend registra métricas locales de las llamadas al modelo sin texto de pregunta ni filas en el evento métrico.

## Controles observados

- El producto no modifica las celdas.
- Python calcula las cifras y valida la redacción del modelo frente a evidencias.
- La generación se omite si no hay una cifra determinista.
- El modelo recibe resumen o evidencias, no el libro completo.
- La demo y los libros de prueba versionados contienen datos sintéticos.

## Información que falta

- Rol en el tratamiento, interesados y categorías de datos que pueden aparecer en el uso real.
- Finalidad y contexto real de uso, volumen, frecuencia, población afectada y posibles decisiones derivadas.
- Destino efectivo configurado para Ollama, acceso al equipo, medidas de seguridad, retención y borrado.
- Evaluación de necesidad y proporcionalidad, riesgos para las personas, medidas y decisión documentada.
- Estado, fecha y responsable de cualquier DPIA existente.

No se rellena ninguno de estos campos por inferencia. La persona responsable debe evaluar el contexto real; los datos sintéticos de demostración no permiten concluir que otros libros carezcan de datos personales.
