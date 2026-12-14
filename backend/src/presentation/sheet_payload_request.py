"""Forma HTTP del payload de la hoja que envía el add-in.

Valida que las tres rejillas cuadran con `rowCount` y `columnCount` y traduce
la forma HTTP al modelo pasivo que comparten los casos de uso. La rejilla de
fórmulas es opcional porque solo el diagnóstico de calidad la usa: las demás
rutas la aceptan sin ella y no la echan de menos. `hasHeader` es obligatorio:
dice si la primera fila nombra las columnas o es un dato más.
"""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field, model_validator

from src.application.sheet_payload import SheetPayload

GRID_FIELDS = ("values", "formulas", "text")

SheetCell = str | float | int | bool | None


class SheetPayloadRequest(BaseModel):
    """Payload de siete campos que envía el add-in."""

    model_config = ConfigDict(populate_by_name=True)

    sheet_name: str = Field(alias="sheetName")
    address: str
    values: list[list[SheetCell]]
    formulas: list[list[str]] | None = None
    text: list[list[str]]
    row_count: int = Field(alias="rowCount", ge=0)
    column_count: int = Field(alias="columnCount", ge=0)
    has_header: bool = Field(alias="hasHeader")

    @model_validator(mode="after")
    def grids_match_counts(self) -> "SheetPayloadRequest":
        """Cada rejilla presente tiene rowCount filas y columnCount celdas por fila."""
        for grid_field in GRID_FIELDS:
            grid = getattr(self, grid_field)
            if grid is None:
                continue
            if len(grid) != self.row_count:
                raise ValueError(
                    f"{grid_field} tiene {len(grid)} filas y rowCount es {self.row_count}"
                )
            for row_index, row in enumerate(grid):
                if len(row) != self.column_count:
                    raise ValueError(
                        f"{grid_field}[{row_index}] tiene {len(row)} celdas y columnCount es "
                        f"{self.column_count}"
                    )
        return self

    def to_sheet_payload(self) -> SheetPayload:
        """Convierte la forma HTTP en el payload que consume el caso de uso."""
        return SheetPayload(
            sheet_name=self.sheet_name,
            address=self.address,
            values=tuple(tuple(row) for row in self.values),
            formulas=tuple(tuple(row) for row in self.formulas or ()),
            text=tuple(tuple(row) for row in self.text),
            row_count=self.row_count,
            column_count=self.column_count,
            has_header=self.has_header,
        )
