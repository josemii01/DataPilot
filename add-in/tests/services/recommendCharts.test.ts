import { describe, expect, it } from "vitest";
import type { ColumnProfile, SheetProfile } from "../../src/shared/sheetProfile";
import type { ChartRecommendation, ChartType } from "../../src/services/recommendCharts";
import { CHART_PRIORITY, PIE_MAX_CATEGORIES, recommendCharts } from "../../src/services/recommendCharts";
import { BAR_MODERATE_MAX, BAR_MODERATE_MIN } from "../../src/services/recommendCharts";

function numericColumn(name: string, uniqueCount = 4): ColumnProfile {
  return {
    name,
    type: "numeric",
    uniqueCount,
    uniqueSample: [],
    statistics: { mean: 0, median: 0, min: 0, max: 0, std: null },
  };
}

function categoricalColumn(name: string, uniqueCount: number): ColumnProfile {
  return {
    name,
    type: "categorical",
    uniqueCount,
    uniqueSample: [],
    statistics: { counts: [] },
  };
}

function temporalColumn(name: string): ColumnProfile {
  return {
    name,
    type: "temporal",
    uniqueCount: 4,
    uniqueSample: [],
    statistics: { minDate: null, maxDate: null },
  };
}

function makeProfile(columns: ColumnProfile[]): SheetProfile {
  return { sheetName: "Ventas", address: "'Ventas'!A1:D5", columns };
}

function typesOf(recommendation: ChartRecommendation): ChartType[] {
  return recommendation.applicable.map((plan) => plan.type);
}

describe("recommendCharts", () => {
  it("recomienda líneas y ordena los aplicables por prioridad", () => {
    const profile = makeProfile([
      temporalColumn("fecha"),
      categoricalColumn("producto", 6),
      categoricalColumn("zona", 20),
      numericColumn("unidades"),
      numericColumn("importe"),
    ]);

    const recommendation = recommendCharts(profile);

    expect(CHART_PRIORITY).toEqual(["line", "bar", "pie", "histogram", "scatter"]);
    expect(typesOf(recommendation)).toEqual(["line", "bar", "pie", "histogram", "scatter"]);
    expect(recommendation.applicable).toEqual([
      { type: "line", xColumn: 0, yColumn: 3 },
      { type: "bar", categoryColumn: 1, measureColumn: 3 },
      { type: "pie", categoryColumn: 1, measureColumn: 3 },
      { type: "histogram", valueColumn: 3 },
      { type: "scatter", xColumn: 3, yColumn: 4 },
    ]);
    expect(recommendation.recommended).toEqual({ type: "line", xColumn: 0, yColumn: 3 });
    expect(recommendCharts(profile)).toEqual(recommendation);
  });

  describe("aplica solo los tipos cuya regla cumple el perfil", () => {
    it("línea necesita una columna temporal y una numérica", () => {
      const conLinea = recommendCharts(
        makeProfile([temporalColumn("fecha"), numericColumn("unidades")])
      );
      expect(typesOf(conLinea)).toContain("line");

      const sinTemporal = recommendCharts(
        makeProfile([categoricalColumn("zona", 10), numericColumn("unidades")])
      );
      expect(typesOf(sinTemporal)).not.toContain("line");

      const sinNumerica = recommendCharts(
        makeProfile([temporalColumn("fecha"), categoricalColumn("producto", 4)])
      );
      expect(typesOf(sinNumerica)).not.toContain("line");
    });

    it("barras necesitan una columna categórica y una numérica", () => {
      const conBarras = recommendCharts(
        makeProfile([categoricalColumn("zona", 10), numericColumn("unidades")])
      );
      expect(typesOf(conBarras)).toContain("bar");

      const sinNumerica = recommendCharts(
        makeProfile([temporalColumn("fecha"), categoricalColumn("producto", 4)])
      );
      expect(typesOf(sinNumerica)).not.toContain("bar");

      const sinCategorica = recommendCharts(
        makeProfile([temporalColumn("fecha"), numericColumn("unidades")])
      );
      expect(typesOf(sinCategorica)).not.toContain("bar");
    });

    it("circular necesita una categórica de seis valores o menos", () => {
      expect(PIE_MAX_CATEGORIES).toBe(6);

      const conSeis = recommendCharts(makeProfile([categoricalColumn("producto", 6)]));
      expect(typesOf(conSeis)).toEqual(["pie"]);

      const conSiete = recommendCharts(makeProfile([categoricalColumn("producto", 7)]));
      expect(typesOf(conSiete)).not.toContain("pie");
    });

    it("histograma necesita una columna numérica", () => {
      const conHistograma = recommendCharts(makeProfile([numericColumn("unidades")]));
      expect(typesOf(conHistograma)).toEqual(["histogram"]);

      const sinNumerica = recommendCharts(makeProfile([categoricalColumn("producto", 4)]));
      expect(typesOf(sinNumerica)).not.toContain("histogram");
    });

    it("dispersión necesita dos columnas numéricas", () => {
      const conDispersion = recommendCharts(
        makeProfile([numericColumn("unidades"), numericColumn("importe")])
      );
      expect(conDispersion.applicable).toContainEqual({ type: "scatter", xColumn: 0, yColumn: 1 });

      const conUna = recommendCharts(
        makeProfile([temporalColumn("fecha"), numericColumn("unidades")])
      );
      expect(typesOf(conUna)).not.toContain("scatter");
    });
  });

  it("fija las columnas de cada plan en el orden del perfil", () => {
    const profile = makeProfile([
      categoricalColumn("zona", 30),
      numericColumn("unidades"),
      temporalColumn("fecha"),
      categoricalColumn("producto", 6),
      numericColumn("importe"),
      numericColumn("descuento"),
    ]);

    expect(recommendCharts(profile).applicable).toEqual([
      { type: "line", xColumn: 2, yColumn: 1 },
      // RF-11: entre las categóricas de cardinalidad moderada gana la de menos
      // valores únicos, «producto» (6), no la primera que aparece.
      { type: "bar", categoryColumn: 3, measureColumn: 1 },
      { type: "pie", categoryColumn: 3, measureColumn: 1 },
      { type: "histogram", valueColumn: 1 },
      { type: "scatter", xColumn: 1, yColumn: 4 },
    ]);
  });

  it("barras prefieren la categoría de cardinalidad moderada frente a la de identificadores", () => {
    // Escenario 11: una columna de identificadores con tantas categorías como
    // filas no compara nada; la de categorías moderadas sí.
    const conIdentificadores = recommendCharts(
      makeProfile([
        categoricalColumn("identificador", 500),
        categoricalColumn("categoria", 4),
        numericColumn("unidades"),
      ])
    );
    expect(typesOf(conIdentificadores)).toContain("bar");
    expect(conIdentificadores.applicable).toContainEqual({
      type: "bar",
      categoryColumn: 1,
      measureColumn: 2,
    });

    const sinCategoriasModeradas = recommendCharts(
      makeProfile([categoricalColumn("identificador", 500), numericColumn("unidades")])
    );
    // Sin ninguna categórica moderada cae a la primera categórica disponible.
    expect(sinCategoriasModeradas.applicable).toContainEqual({
      type: "bar",
      categoryColumn: 0,
      measureColumn: 1,
    });
  });

  it("barras eligen la categórica con menos valores únicos dentro del rango moderado", () => {
    expect(BAR_MODERATE_MIN).toBe(2);
    expect(BAR_MODERATE_MAX).toBe(50);

    const profile = makeProfile([
      categoricalColumn("zona", 30),
      categoricalColumn("canal", 3),
      numericColumn("unidades"),
    ]);

    const bar = recommendCharts(profile).applicable.find((plan) => plan.type === "bar");
    expect(bar).toEqual({ type: "bar", categoryColumn: 1, measureColumn: 2 });
  });

  it("deja la recomendación vacía sin combinación válida", () => {
    const soloTemporal = recommendCharts(makeProfile([temporalColumn("fecha")]));
    expect(soloTemporal.applicable).toEqual([]);
    expect(soloTemporal.recommended).toBeNull();

    const soloCategoricasGrandes = recommendCharts(
      makeProfile([categoricalColumn("zona", 10), categoricalColumn("segmento", 12)])
    );
    expect(soloCategoricasGrandes.applicable).toEqual([]);
    expect(soloCategoricasGrandes.recommended).toBeNull();

    // CB-01: con el perfil caído la sección no se monta; sin columnas no hay gráfico.
    const perfilSinColumnas = recommendCharts(makeProfile([]));
    expect(perfilSinColumnas).toEqual({ applicable: [], recommended: null });
  });

  it("elige medida moderada frente a id en línea, histograma, dispersión y circular", () => {
    // Escenario 3: una columna numérica con casi tantos valores únicos como
    // filas no sirve de medida; gana la de cardinalidad moderada.
    const profile = makeProfile([
      temporalColumn("fecha"),
      numericColumn("id", 500),
      numericColumn("unidades"),
      categoricalColumn("producto", 4),
    ]);

    const recommendation = recommendCharts(profile);
    const planOf = (type: ChartType) =>
      recommendation.applicable.find((plan) => plan.type === type);

    expect(planOf("line")).toEqual({ type: "line", xColumn: 0, yColumn: 2 });
    expect(planOf("histogram")).toEqual({ type: "histogram", valueColumn: 2 });
    expect(planOf("pie")).toEqual({ type: "pie", categoryColumn: 3, measureColumn: 2 });
    // En dispersión la medida es la segunda columna; la primera puede ser la
    // numérica que no sirve de medida.
    expect(planOf("scatter")).toEqual({ type: "scatter", xColumn: 1, yColumn: 2 });
  });

  it("recalcula la recomendación al releer la hoja", () => {
    const antes = recommendCharts(
      makeProfile([temporalColumn("fecha"), numericColumn("unidades")])
    );
    expect(antes.recommended).toEqual({ type: "line", xColumn: 0, yColumn: 1 });

    const despues = recommendCharts(makeProfile([numericColumn("importe")]));
    expect(typesOf(despues)).toEqual(["histogram"]);
    expect(despues.recommended).toEqual({ type: "histogram", valueColumn: 0 });
    expect(antes.recommended).toEqual({ type: "line", xColumn: 0, yColumn: 1 });
  });
});
