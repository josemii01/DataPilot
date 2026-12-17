"""Demo local: eventos de LangGraph y consumo exacto leído de la API de Ollama.

Uso, desde la raíz del repositorio:

    cd backend
    .venv\\Scripts\\python.exe scripts/demo_trace.py

Requiere Ollama escuchando en ``http://localhost:11434`` con el modelo
``qwen3.5-9b``. Se pueden cambiar con ``DATAPILOT_OLLAMA_BASE_URL`` y
``DATAPILOT_OLLAMA_MODEL``. No envía nada fuera del equipo, no usa Phoenix ni
LangSmith y muestra los tokens reales que devuelve Ollama en ``/api/chat``.
"""

from __future__ import annotations

import asyncio
import os
from typing import TypedDict

import httpx
from langchain_core.callbacks import StreamingStdOutCallbackHandler
from langchain_ollama import ChatOllama
from langgraph.graph import END, START, StateGraph

BASE_URL = os.getenv("DATAPILOT_OLLAMA_BASE_URL", "http://localhost:11434").rstrip("/")
MODELO = os.getenv("DATAPILOT_OLLAMA_MODEL", "qwen3.5-9b")

# Prompt fijo sobre datos sintéticos: no contiene filas ni datos personales.
PROMPT = (
    "Datos calculados: celdas vacias=1. "
    "Redacta un insight en JSON con id y texto. No inventes cifras."
)


class State(TypedDict):
    prompt: str
    text: str


def _modelo() -> ChatOllama:
    """Construye el modelo local; sin ``num_predict`` para no limitar tokens."""
    opciones = dict(
        model=MODELO,
        base_url=BASE_URL,
        temperature=0,
        format="json",
    )
    try:
        return ChatOllama(**opciones, streaming=True)
    except TypeError:
        return ChatOllama(**opciones)


def _grafo():
    """El mismo grafo de un nodo que usa el backend para explicar resultados."""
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


async def main() -> None:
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


if __name__ == "__main__":
    asyncio.run(main())
