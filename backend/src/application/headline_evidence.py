"""Titulares del resumen para el informe y el chat de respaldo.

La selección vive en el dominio (`insight_summary.headlines`) porque las reglas
deterministas del chat también responden con esos mismos titulares sin generar
otros nuevos.
"""

from __future__ import annotations

from src.domain.insight_summary import headlines

__all__ = ["headlines"]
