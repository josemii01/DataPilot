# Motor FastAPI de DataPilot: imagen reproducible para ejecución local opcional.
# El add-in de Excel, su conexión con Office.js y el TLS de desarrollo viven en
# el host; esta imagen solo empaqueta el backend.
#
# La imagen base está fijada por etiqueta exacta y digest (Python 3.12.16 sobre
# Debian Trixie slim, publicada el 2026-11-24). Las dependencias de ejecución
# están bloqueadas en requirements-docker.txt; actualizar versión, digest y
# fichero de dependencias en el mismo cambio.
FROM python:3.12.16-slim-trixie@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016 AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# Primero las dependencias y después el código para reutilizar la caché de
# capas cuando solo cambia el código del backend.
COPY requirements-docker.txt ./requirements-docker.txt
RUN python -m pip install --no-cache-dir --requirement=requirements-docker.txt

RUN groupadd --system --gid 10001 datapilot \
    && adduser --uid 10001 --gid 10001 --no-create-home --disabled-password \
        --gecos "" datapilot

COPY --chown=datapilot:datapilot src ./src

USER datapilot

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3)"

# Escucha en 0.0.0.0 dentro del contenedor; Compose publica el puerto solo en
# 127.0.0.1 del host.
CMD ["uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "8000"]
