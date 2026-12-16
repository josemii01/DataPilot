# Base orientativa para revisar el AI Act

Este documento organiza hechos del producto y preguntas pendientes. No determina la aplicación del AI Act, no clasifica jurídicamente el sistema y no declara conformidad.

## Sistema observado

DataPilot es un complemento de Excel para analizar una hoja activa. Python calcula el perfil, la calidad, las anomalías potenciales y las comparaciones de periodos. La función opcional de modelo local usa Ollama para redactar explicaciones o respuestas a partir de resultados calculados; el usuario permanece en el flujo y el libro no se modifica.

El modelo predeterminado configurado es `qwen3.5-9b`, pero el nombre, la URL y algunos parámetros se pueden cambiar por variables de entorno. La configuración efectiva y el modelo realmente instalado dependen de quien despliegue el sistema.

## Uso y controles conocidos

- El modelo no toma decisiones sobre personas ni modifica el libro.
- El modelo recibe un resumen estructurado o evidencias seleccionadas, no todas las filas.
- El código calcula y valida las cifras; puede responder sin el modelo si no hay evidencia suficiente.
- Los datos de libros pueden variar según el usuario. El repositorio incluye fixtures sintéticos, pero no prueba que el sistema vaya a usarse solo con datos sintéticos.

## Pendiente de evaluación

- Clasificación, ámbito y obligaciones aplicables: **por determinar** con información del uso real.
- Usuario previsto, contexto de despliegue, población afectada y responsable de la evaluación: **por determinar**.
- Modelo y versión desplegados, condiciones de licencia, documentación del proveedor y cambios de modelo: **por determinar** para cada instalación.
- Supervisión, instrucciones para usuarios, gestión de incidentes y evaluación antes de un uso concreto: **por determinar**.

La persona responsable debe completar esta revisión con el contexto real antes de presentar el sistema como evaluado frente a una norma.
