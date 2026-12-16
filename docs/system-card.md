# Ficha orientativa del sistema

Esta ficha resume el sistema que describe el repositorio. No es una certificación ni una evaluación legal o de seguridad.

## Propósito previsto

Analizar una hoja activa de Excel y mostrar en el panel el perfil, la calidad, anomalías potenciales, comparaciones de periodos y gráficos. Un modelo local opcional redacta insights y respuestas a preguntas sobre el resumen.

## Componentes y entradas

- **Interfaz:** complemento de Excel con Office.js.
- **Cálculo:** backend FastAPI local en Python.
- **Modelo opcional:** Ollama; el valor predeterminado del backend es `qwen3.5-9b`, configurable por entorno.
- **Entrada del cálculo:** valores, texto mostrado, fórmulas necesarias y metadatos de la hoja activa.
- **Entrada del modelo:** resumen estructurado para insights; evidencias seleccionadas y pregunta para el chat. No recibe la rejilla completa.

## Salidas y límites

Python produce los resultados numéricos. La salida del modelo se valida contra las evidencias y se descarta si no coincide; el backend puede responder sin modelo. El análisis se limita a la parte de la hoja que lee el complemento y puede indicar que se truncó. Una anomalía es una señal potencial, no un diagnóstico de error ni una recomendación automática.

El producto no modifica el libro ni ejecuta código generado por el modelo. El usuario revisa las salidas y decide cómo utilizarlas.

## Evaluación disponible y huecos

El repositorio contiene pruebas automatizadas de backend, interfaz, inyección de instrucciones y resultados de libros sintéticos. No hay evaluación publicada del modelo sobre datos reales ni resultados de uso en producción.

Quedan por determinar el modelo y versión efectiva de cada instalación, los usuarios y colectivos reales, el destino configurado de Ollama, criterios de aceptación humanos, política de retención, calidad por idioma y dominio, y medidas operativas de despliegue.
