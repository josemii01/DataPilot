"""Traza local en vivo del motor de DataPilot.

Por defecto el script se queda escuchando en ``127.0.0.1:8765`` y muestra un
evento por cada petición de ``/insights`` o ``/chat`` que haga el backend. Se
detiene con Ctrl+C. Para que el backend envíe los eventos, arráncalo con
``DATAPILOT_TRACE_ENDPOINT=http://127.0.0.1:8765/trace``.

El puerto se cambia con ``DATAPILOT_TRACE_PORT``. No envía nada fuera del
equipo: solo recibe indicadores, nunca filas de la hoja ni texto de pregunta.

Con ``--once`` mantiene la demo anterior: eventos de LangGraph y consumo exacto
leído de la API de Ollama con un prompt sintético fijo.

Uso, desde la raíz del repositorio:

    cd backend
    .venv\\Scripts\\python.exe scripts/demo_trace.py            # escuchar
    .venv\\Scripts\\python.exe scripts/demo_trace.py --once     # demo puntual
"""

from __future__ import annotations

import asyncio
import json
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import TypedDict

BASE_URL = os.getenv("DATAPILOT_OLLAMA_BASE_URL", "http://localhost:11434").rstrip("/")
MODELO = os.getenv("DATAPILOT_OLLAMA_MODEL", "qwen3.5-9b")
PORT = int(os.getenv("DATAPILOT_TRACE_PORT", "8765"))
RUTA = "/trace"

# Prompt fijo sobre datos sintéticos: no contiene filas ni datos personales.
PROMPT = (
    "Datos calculados: celdas vacias=1. "
    "Redacta un insight en JSON con id y texto. No inventes cifras."
)


class State(TypedDict):
    prompt: str
    text: str


def _modelo():
    """Construye el modelo local; sin ``num_predict`` para no limitar tokens."""
    from langchain_ollama import ChatOllama

    opciones = dict(model=MODELO, base_url=BASE_URL, temperature=0, format="json")
    try:
        return ChatOllama(**opciones, streaming=True)
    except TypeError:
        return ChatOllama(**opciones)


def _grafo():
    """El mismo grafo de un nodo que usa el backend para explicar resultados."""
    from langgraph.graph import END, START, StateGraph

    chat_model = _modelo()

    def explicar(state: State) -> dict[str, str]:
        return {"text": chat_model.invoke(state["prompt"]).content}

    grafo = StateGraph(State)
    grafo.add_node("explicar", explicar)
    grafo.add_edge(START, "explicar")
    grafo.add_edge("explicar", END)
    return grafo.compile()


def consumo_ollama() -> None:
    """Lee de la API de Ollama los tokens exactos de una llamada equivalente."""
    import httpx

    try:
        respuesta = httpx.post(
            f"{BASE_URL}/api/chat",
            json={
                "model": MODELO,
                "stream": False,
                "format": "json",
                "options": {"temperature": 0},
                "messages": [{"role": "user", "content": PROMPT}],
            },
            timeout=120.0,
        )
        respuesta.raise_for_status()
    except httpx.HTTPError as error:
        print(f"No se pudo leer el consumo de Ollama en {BASE_URL}: {error}")
        return

    datos = respuesta.json()
    print("TOKENS DE ENTRADA:", datos.get("prompt_eval_count"))
    print("TOKENS GENERADOS:", datos.get("eval_count"))
    duracion = datos.get("total_duration")
    if duracion is not None:
        print(f"DURACION: {duracion / 1e9:.2f} s")


async def demo_puntual() -> None:
    """Demo anterior: eventos del grafo y consumo exacto de una llamada."""
    from langchain_core.callbacks import StreamingStdOutCallbackHandler

    print(f"MODELO: {MODELO}  BASE: {BASE_URL}", flush=True)
    print("=== EVENTOS DE LANGGRAPH ===", flush=True)
    llamadas = 0
    async for evento in _grafo().astream_events(
        {"prompt": PROMPT, "text": ""},
        config={"callbacks": [StreamingStdOutCallbackHandler()]},
        version="v2",
    ):
        nombre = evento["event"]
        if nombre in ("on_chat_model_start", "on_llm_start"):
            llamadas += 1
            print(f"LLAMADA {llamadas}: inicio", flush=True)
        elif nombre in ("on_chat_model_end", "on_llm_end"):
            print(f"LLAMADA {llamadas}: fin", flush=True)
        elif nombre in ("on_chain_start", "on_chain_end"):
            print(nombre, evento.get("name", ""), flush=True)
    print("TOTAL LLAMADAS AL MODELO:", llamadas, flush=True)
    print("=== CONSUMO EXACTO (API DE OLLAMA) ===", flush=True)
    consumo_ollama()


class _TraceHandler(BaseHTTPRequestHandler):
    """Recibe eventos del backend y los imprime en la terminal."""

    def do_POST(self) -> None:  # noqa: N802 - nombre exigido por http.server
        if self.path.split("?", 1)[0] != RUTA:
            self.send_error(404)
            return
        longitud = int(self.headers.get("Content-Length", "0"))
        try:
            evento = json.loads(self.rfile.read(longitud).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            self.send_error(400)
            return
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"ok")
        _imprimir_evento(evento)

    def log_message(self, formato: str, *args: object) -> None:
        # Silencia las líneas de acceso: solo interesan los eventos de traza.
        return


def _imprimir_evento(evento: dict) -> None:
    """Un bloque alineado por llamada, en vez de una línea larga."""
    ancho = 62

    def si(valor: object) -> str:
        return "sí" if bool(valor) else "no"

    def dato(valor: object) -> str:
        return "—" if valor is None else str(valor)

    def fila(etiqueta: str, texto: str) -> None:
        linea = f"│ {etiqueta:<15}{texto}"
        print(linea.ljust(ancho - 1) + "│", flush=True)

    duracion = evento.get("duration_ms")
    tiempo = f"{float(duracion) / 1000:.2f} s" if duracion is not None else "—"
    print("┌" + "─" * (ancho - 2) + "┐", flush=True)
    fila("EVENTO LOCAL", "traza de la petición al motor")
    print("├" + "─" * (ancho - 2) + "┤", flush=True)
    fila("Petición", dato(evento.get("endpoint")))
    fila(
        "Modelo",
        f"llamada {si(evento.get('ollama_called'))} · "
        f"respuesta {si(evento.get('ollama_responded'))} · "
        f"aceptada {si(evento.get('explanation_accepted'))}",
    )
    fila(
        "Tokens",
        f"entrada {dato(evento.get('input_tokens'))} · "
        f"salida {dato(evento.get('output_tokens'))}",
    )
    fila(
        "Tiempo",
        f"{tiempo} · tope {dato(evento.get('num_predict'))}",
    )
    fila(
        "Respaldo",
        f"{si(evento.get('fallback'))} · resuelto {si(evento.get('resolved'))}",
    )
    reason = evento.get("fallback_reason")
    if reason is not None:
        fila("Motivo", dato(reason))
    print("└" + "─" * (ancho - 2) + "┘", flush=True)


def escuchar() -> None:
    """Se queda vivo hasta Ctrl+C, mostrando cada llamada que llega."""
    servidor = ThreadingHTTPServer(("127.0.0.1", PORT), _TraceHandler)
    print(f"Escuchando trazas en http://127.0.0.1:{PORT}{RUTA}", flush=True)
    print("Arranca el backend con DATAPILOT_TRACE_ENDPOINT apuntando a esa URL.", flush=True)
    print("Ctrl+C para salir.", flush=True)
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        print("\nCerrando el escucha de trazas.", flush=True)
    finally:
        servidor.server_close()


if __name__ == "__main__":
    if "--once" in sys.argv:
        asyncio.run(demo_puntual())
    else:
        escuchar()
