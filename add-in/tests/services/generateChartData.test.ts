import { describe, expect, it } from "vitest";
import type { SheetCellValue, SheetPayload } from "../../src/shared/sheetPayload";
import type { SheetProfile } from "../../src/shared/sheetProfile";
import type { ChartData, HistogramChartData } from "../../src/services/generateChartData";
import {
  BAR_MAX_CATEGORIES,
  generateChartData,
  HISTOGRAM_INTERVALS,
  LINE_MAX_POINTS,
  SCATTER_MAX_POINTS,
} from "../../src/services/generateChartData";
import type { ChartPlan } from "../../src/services/recommendCharts";
import { PIE_MAX_CATEGORIES } from "../../src/services/recommendCharts";

function makePayload(values: SheetCellValue[][]): SheetPayload {
  return {
    sheetName: "Ventas",
    address: "'Ventas'!A1",
    values,
    formulas: values.map((row) => row.map(() => "")),
    text: values.map((row) => row.map((cell) => (cell === null ? "" : String(cell)))),
    rowCount: values.length,
    columnCount: values[0]?.length ?? 0,
  };
}

function makeSalesPayload(): SheetPayload {
  return makePayload([
    ["fecha", "producto", "unidades", "precio"],
    ["2026-01-03", "Teclado", 0, 20],
    ["2026-01-10", "Ratón", 2.5, 15],
    ["2026-01-17", "Teclado", 5, 20],
    ["2026-01-24", "Ratón", 10, 15],
  ]);
}

function asHistogram(data: ChartData): HistogramChartData {
  if (data.type !== "histogram") {
    throw new Error(`Se esperaba un histograma y llegó ${data.type}`);
  }
  return data;
}

describe("generateChartData", () => {
  it("genera cada serie desde el payload", () => {
    const payload = makeSalesPayload();
    const barPlan: ChartPlan = { type: "bar", categoryColumn: 1, measureColumn: 2 };

    const bar = generateChartData(payload, barPlan);
    expect(bar).toEqual({
      type: "bar",
      xLabel: "producto",
      yLabel: "unidades",
      seriesName: "unidades",
      shown: 2,
      total: 2,
      points: [
        { category: "Ratón", value: 12.5 },
        { category: "Teclado", value: 5 },
      ],
    });

    const pie = generateChartData(payload, {
      type: "pie",
      categoryColumn: 1,
      measureColumn: 2,
    });
    expect(pie).toEqual({
      type: "pie",
      seriesName: "unidades",
      shown: 2,
      total: 2,
      slices: [
        { category: "Teclado", value: 5 },
        { category: "Ratón", value: 12.5 },
      ],
    });

    const line = generateChartData(payload, { type: "line", xColumn: 0, yColumn: 2 });
    expect(line).toEqual({
      type: "line",
      xLabel: "fecha",
      yLabel: "unidades",
      seriesName: "unidades",
      shown: 4,
      total: 4,
      points: [
        { x: "2026-01-03", y: 0, time: Date.UTC(2026, 0, 3) },
        { x: "2026-01-10", y: 2.5, time: Date.UTC(2026, 0, 10) },
        { x: "2026-01-17", y: 5, time: Date.UTC(2026, 0, 17) },
        { x: "2026-01-24", y: 10, time: Date.UTC(2026, 0, 24) },
      ],
    });

    const histogram = generateChartData(payload, { type: "histogram", valueColumn: 2 });
    expect(histogram).toEqual({
      type: "histogram",
      xLabel: "unidades",
      yLabel: "Frecuencia",
      seriesName: "Frecuencia",
      shown: 4,
      total: 4,
      intervals: [0, 1, 2, 3].map((index) => ({
        from: 2.5 * index,
        to: index === 3 ? 10 : 2.5 * (index + 1),
        count: 1,
      })),
    });

    const scatter = generateChartData(payload, { type: "scatter", xColumn: 2, yColumn: 3 });
    expect(scatter).toEqual({
      type: "scatter",
      xLabel: "unidades",
      yLabel: "precio",
      seriesName: "precio",
      shown: 4,
      total: 4,
      points: [
        { x: 0, y: 20 },
        { x: 2.5, y: 15 },
        { x: 5, y: 20 },
        { x: 10, y: 15 },
      ],
    });

    // RF-04: la serie sale del payload con una sola pasada, sin peticiones ni escrituras.
    const snapshot = JSON.parse(JSON.stringify(payload)) as SheetPayload;
    expect(generateChartData(payload, barPlan)).toEqual(bar);
    expect(payload).toEqual(snapshot);
  });

  it("recorta las series a los límites del tipo", () => {
    expect(LINE_MAX_POINTS).toBe(200);
    expect(SCATTER_MAX_POINTS).toBe(200);
    expect(BAR_MAX_CATEGORIES).toBe(10);
    expect(HISTOGRAM_INTERVALS).toBe(20);
    expect(PIE_MAX_CATEGORIES).toBe(6);

    const dates = Array.from({ length: 250 }, (_, index) =>
      new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10)
    );
    const wideValues: SheetCellValue[][] = [["fecha", "unidades", "precio"]];
    for (let row = 1; row <= 250; row += 1) {
      wideValues.push([dates[row - 1] ?? "", row, row * 2]);
    }
    const widePayload = makePayload(wideValues);

    const line = generateChartData(widePayload, { type: "line", xColumn: 0, yColumn: 1 });
    // RF-10: muestreo uniforme que conserva el primer y el último punto, con
    // el intervalo visible en el aviso.
    expect(line.type).toBe("line");
    if (line.type === "line") {
      expect(line.shown).toBe(LINE_MAX_POINTS);
      expect(line.total).toBe(250);
      expect(line.points).toHaveLength(200);
      expect(line.points[0]).toEqual({
        x: dates[0],
        y: 1,
        time: Date.UTC(2026, 0, 1),
      });
      expect(line.points[199]).toEqual({
        x: dates[249],
        y: 250,
        time: Date.UTC(2026, 0, 250),
      });
      // Cada punto conservado mantiene su valor: el muestreo no inventa datos.
      for (const point of line.points) {
        const position = dates.indexOf(point.x) + 1;
        expect(point.y).toBe(position);
        expect(point.time).toBe(Date.UTC(2026, 0, position));
      }
      // Las posiciones se reparten a lo largo de la serie sin saltos hacia atrás.
      const positions = line.points.map((point) => dates.indexOf(point.x));
      expect([...positions].sort((left, right) => left - right)).toEqual(positions);
      expect(line.window).toEqual({ from: dates[0], to: dates[249] });
    }

    const scatter = generateChartData(widePayload, { type: "scatter", xColumn: 1, yColumn: 2 });
    expect(scatter.type).toBe("scatter");
    if (scatter.type === "scatter") {
      expect(scatter.shown).toBe(SCATTER_MAX_POINTS);
      expect(scatter.total).toBe(250);
      expect(scatter.points).toHaveLength(200);
      expect(scatter.points[0]).toEqual({ x: 1, y: 2 });
      expect(scatter.points[199]).toEqual({ x: 250, y: 500 });
      expect(scatter.window).toEqual({ from: "1", to: "250" });
    }

    const barValues: SheetCellValue[][] = [["producto", "unidades"]];
    for (let row = 1; row <= 15; row += 1) {
      barValues.push([`c${row}`, 16 - row]);
    }
    const bar = generateChartData(makePayload(barValues), {
      type: "bar",
      categoryColumn: 0,
      measureColumn: 1,
    });
    expect(bar).toEqual({
      type: "bar",
      xLabel: "producto",
      yLabel: "unidades",
      seriesName: "unidades",
      shown: BAR_MAX_CATEGORIES,
      total: 15,
      points: Array.from({ length: 10 }, (_, index) => ({
        category: `c${index + 1}`,
        value: 15 - index,
      })),
    });
  });

  it("ordena las barras por valor y deshace empates por primera aparición", () => {
    const payload = makePayload([
      ["producto", "unidades"],
      ["A", 5],
      ["B", 5],
      ["C", 9],
      ["A", 0],
    ]);

    const bar = generateChartData(payload, { type: "bar", categoryColumn: 0, measureColumn: 1 });

    expect(bar).toEqual({
      type: "bar",
      xLabel: "producto",
      yLabel: "unidades",
      seriesName: "unidades",
      shown: 3,
      total: 3,
      points: [
        { category: "C", value: 9 },
        { category: "A", value: 5 },
        { category: "B", value: 5 },
      ],
    });
  });

  it("ordena los puntos de línea por su valor temporal aunque las filas lleguen desordenadas", () => {
    // RF-09: el eje X refleja el orden cronológico, no el orden de filas.
    const payload = makePayload([
      ["fecha", "unidades"],
      ["2026-03-27", 3],
      ["2026-01-05", 1],
      ["2026-02-14", 2],
      ["2026-01-20", 9],
    ]);

    const data = generateChartData(payload, { type: "line", xColumn: 0, yColumn: 1 });

    expect(data.type).toBe("line");
    if (data.type === "line") {
      expect(data.points).toEqual([
        { x: "2026-01-05", y: 1, time: Date.UTC(2026, 0, 5) },
        { x: "2026-01-20", y: 9, time: Date.UTC(2026, 0, 20) },
        { x: "2026-02-14", y: 2, time: Date.UTC(2026, 1, 14) },
        { x: "2026-03-27", y: 3, time: Date.UTC(2026, 2, 27) },
      ]);
      expect(data.window).toBeUndefined();
    }
  });

  it("ordena por el texto de fecha cuando la columna temporal no es numérica", () => {
    const payload = makePayload([
      ["fecha", "unidades"],
      ["27/03/2026", 3],
      ["05/01/2026", 1],
      ["14/02/2026", 2],
    ]);

    const data = generateChartData(payload, { type: "line", xColumn: 0, yColumn: 1 });

    expect(data.type).toBe("line");
    if (data.type === "line") {
      expect(data.points).toEqual([
        { x: "05/01/2026", y: 1, time: Date.UTC(2026, 0, 5) },
        { x: "14/02/2026", y: 2, time: Date.UTC(2026, 1, 14) },
        { x: "27/03/2026", y: 3, time: Date.UTC(2026, 2, 27) },
      ]);
    }
  });

  it("deja un intervalo único con mínimo y máximo iguales", () => {
    const payload = makePayload([["unidades"], [7], [7], [7]]);

    const histogram = generateChartData(payload, { type: "histogram", valueColumn: 0 });

    expect(histogram).toEqual({
      type: "histogram",
      xLabel: "unidades",
      yLabel: "Frecuencia",
      seriesName: "Frecuencia",
      shown: 1,
      total: 1,
      intervals: [{ from: 7, to: 7, count: 3 }],
    });
  });

  it("excluye las filas con celdas inválidas y avisa de la serie vacía", () => {
    const payload = makePayload([
      ["fecha", "producto", "unidades"],
      ["2026-01-03", "Teclado", 3],
      ["2026-01-10", "", 5],
      ["2026-01-17", "Ratón", "diez"],
      [null, "Ratón", 2],
      ["2026-01-24", "Teclado", null],
    ]);

    const bar = generateChartData(payload, { type: "bar", categoryColumn: 1, measureColumn: 2 });
    expect(bar).toEqual({
      type: "bar",
      xLabel: "producto",
      yLabel: "unidades",
      seriesName: "unidades",
      shown: 2,
      total: 2,
      points: [
        { category: "Teclado", value: 3 },
        { category: "Ratón", value: 2 },
      ],
    });

    const pie = generateChartData(payload, {
      type: "pie",
      categoryColumn: 1,
      measureColumn: 2,
    });
    expect(pie).toEqual({
      type: "pie",
      seriesName: "unidades",
      shown: 2,
      total: 2,
      slices: [
        { category: "Teclado", value: 3 },
        { category: "Ratón", value: 2 },
      ],
    });

    const line = generateChartData(payload, { type: "line", xColumn: 0, yColumn: 2 });
    expect(line).toEqual({
      type: "line",
      xLabel: "fecha",
      yLabel: "unidades",
      seriesName: "unidades",
      shown: 2,
      total: 2,
      points: [
        { x: "2026-01-03", y: 3, time: Date.UTC(2026, 0, 3) },
        { x: "2026-01-10", y: 5, time: Date.UTC(2026, 0, 10) },
      ],
    });

    const histogram = asHistogram(
      generateChartData(payload, { type: "histogram", valueColumn: 2 })
    );
    expect(histogram.shown).toBe(3);
    expect(histogram.total).toBe(3);
    expect(histogram.intervals).toHaveLength(3);
    expect(histogram.intervals.reduce((sum, interval) => sum + interval.count, 0)).toBe(3);

    const sinCeldas = makePayload([
      ["fecha", "producto", "unidades"],
      ["2026-01-03", "Teclado", "diez"],
      ["2026-01-10", "Ratón", null],
    ]);

    const barSinDatos = generateChartData(sinCeldas, {
      type: "bar",
      categoryColumn: 1,
      measureColumn: 2,
    });
    expect(barSinDatos).toEqual({
      type: "bar",
      xLabel: "producto",
      yLabel: "unidades",
      seriesName: "unidades",
      shown: 0,
      total: 0,
      points: [],
    });

    const lineSinDatos = generateChartData(sinCeldas, { type: "line", xColumn: 0, yColumn: 2 });
    expect(lineSinDatos).toEqual({
      type: "line",
      xLabel: "fecha",
      yLabel: "unidades",
      seriesName: "unidades",
      shown: 0,
      total: 0,
      points: [],
    });

    const histogramSinDatos = asHistogram(
      generateChartData(sinCeldas, { type: "histogram", valueColumn: 2 })
    );
    expect(histogramSinDatos.intervals).toEqual([]);
    expect(histogramSinDatos.shown).toBe(0);
    expect(histogramSinDatos.total).toBe(0);
  });

  it("devuelve series vacías con solo la fila de nombres", () => {
    const payload = makePayload([["fecha", "producto", "unidades", "importe"]]);

    const bar = generateChartData(payload, { type: "bar", categoryColumn: 1, measureColumn: 2 });
    expect(bar).toEqual({
      type: "bar",
      xLabel: "producto",
      yLabel: "unidades",
      seriesName: "unidades",
      shown: 0,
      total: 0,
      points: [],
    });

    const line = generateChartData(payload, { type: "line", xColumn: 0, yColumn: 2 });
    expect(line).toEqual({
      type: "line",
      xLabel: "fecha",
      yLabel: "unidades",
      seriesName: "unidades",
      shown: 0,
      total: 0,
      points: [],
    });

    const pie = generateChartData(payload, {
      type: "pie",
      categoryColumn: 1,
      measureColumn: 2,
    });
    expect(pie).toEqual({
      type: "pie",
      seriesName: "unidades",
      shown: 0,
      total: 0,
      slices: [],
    });

    const histogram = generateChartData(payload, { type: "histogram", valueColumn: 2 });
    expect(histogram).toEqual({
      type: "histogram",
      xLabel: "unidades",
      yLabel: "Frecuencia",
      seriesName: "Frecuencia",
      shown: 0,
      total: 0,
      intervals: [],
    });

    const scatter = generateChartData(payload, { type: "scatter", xColumn: 2, yColumn: 3 });
    expect(scatter).toEqual({
      type: "scatter",
      xLabel: "unidades",
      yLabel: "importe",
      seriesName: "importe",
      shown: 0,
      total: 0,
      points: [],
    });
  });

  it("usa el texto formateado del eje X cuando la celda es un serial de Excel", () => {
    const payload = {
      ...makePayload([
        ["fecha", "unidades"],
        [46025, 3],
        [46032, 10],
      ]),
      text: [
        ["fecha", "unidades"],
        ["03/01/2026", "3"],
        ["10/01/2026", "10"],
      ],
    };
    const data = generateChartData(payload, { type: "line", xColumn: 0, yColumn: 1 });

    expect(data.type).toBe("line");
    if (data.type === "line") {
      expect(data.points).toEqual([
        {
          x: "03/01/2026",
          y: 3,
          time: Date.UTC(1899, 11, 30) + 46025 * 86_400_000,
        },
        {
          x: "10/01/2026",
          y: 10,
          time: Date.UTC(1899, 11, 30) + 46032 * 86_400_000,
        },
      ]);
    }
  });

  it("acepta booleanos como categorías y los dibuja", () => {
    const payload = {
      ...makePayload([
        ["flag", "valor"],
        [true, 1],
        [false, 2],
        [true, 3],
      ]),
      text: [
        ["flag", "valor"],
        ["VERDADERO", "1"],
        ["FALSO", "2"],
        ["VERDADERO", "3"],
      ],
    };

    const bar = generateChartData(payload, { type: "bar", categoryColumn: 0, measureColumn: 1 });
    expect(bar.type).toBe("bar");
    if (bar.type === "bar") {
      expect(bar.points).toEqual([
        { category: "VERDADERO", value: 4 },
        { category: "FALSO", value: 2 },
      ]);
    }

    const pie = generateChartData(payload, {
      type: "pie",
      categoryColumn: 0,
      measureColumn: 1,
    });
    expect(pie.type).toBe("pie");
    if (pie.type === "pie") {
      expect(pie.seriesName).toBe("valor");
      expect(pie.slices).toEqual([
        { category: "VERDADERO", value: 4 },
        { category: "FALSO", value: 2 },
      ]);
    }
  });

  it("usa los nombres del perfil cuando se pasan", () => {
    const payload = makePayload([
      ["fecha", "unidades"],
      ["2026-01-03", 3],
      ["2026-01-10", 10],
    ]);
    const profile: SheetProfile = {
      sheetName: "Ventas",
      address: "'Ventas'!A1",
      columns: [
        {
          name: "Fecha real",
          type: "temporal",
          uniqueCount: 2,
          uniqueSample: ["2026-01-03", "2026-01-10"],
          statistics: { minDate: "2026-01-03", maxDate: "2026-01-10" },
        },
        {
          name: "Unidades reales",
          type: "numeric",
          uniqueCount: 2,
          uniqueSample: [3, 10],
          statistics: { mean: 6.5, median: 6.5, min: 3, max: 10, std: null },
        },
      ],
    };

    const data = generateChartData(payload, { type: "line", xColumn: 0, yColumn: 1 }, profile);

    expect(data.type).toBe("line");
    if (data.type === "line") {
      expect(data.xLabel).toBe("Fecha real");
      expect(data.yLabel).toBe("Unidades reales");
    }
  });

  it("trata la primera fila como dato y nombra por posición cuando hasHeader es false", () => {
    const payload = makePayload([
      ["2026-01-03", "Teclado", 3, 20],
      ["2026-01-10", "Ratón", 5, 15],
      ["2026-01-17", "Teclado", 2, 20],
    ]);

    const bar = generateChartData(
      payload,
      { type: "bar", categoryColumn: 1, measureColumn: 2 },
      undefined,
      false
    );
    expect(bar).toEqual({
      type: "bar",
      xLabel: "Columna 2",
      yLabel: "Columna 3",
      seriesName: "Columna 3",
      shown: 2,
      total: 2,
      points: [
        { category: "Teclado", value: 5 },
        { category: "Ratón", value: 5 },
      ],
    });

    const pie = generateChartData(
      payload,
      { type: "pie", categoryColumn: 1, measureColumn: 2 },
      undefined,
      false
    );
    expect(pie).toEqual({
      type: "pie",
      seriesName: "Columna 3",
      shown: 2,
      total: 2,
      slices: [
        { category: "Teclado", value: 5 },
        { category: "Ratón", value: 5 },
      ],
    });

    const line = generateChartData(
      payload,
      { type: "line", xColumn: 0, yColumn: 2 },
      undefined,
      false
    );
    expect(line).toEqual({
      type: "line",
      xLabel: "Columna 1",
      yLabel: "Columna 3",
      seriesName: "Columna 3",
      shown: 3,
      total: 3,
      points: [
        { x: "2026-01-03", y: 3, time: Date.UTC(2026, 0, 3) },
        { x: "2026-01-10", y: 5, time: Date.UTC(2026, 0, 10) },
        { x: "2026-01-17", y: 2, time: Date.UTC(2026, 0, 17) },
      ],
    });

    const histogram = asHistogram(
      generateChartData(payload, { type: "histogram", valueColumn: 2 }, undefined, false)
    );
    expect(histogram.xLabel).toBe("Columna 3");
    expect(histogram.total).toBe(3);
    expect(histogram.intervals.reduce((sum, interval) => sum + interval.count, 0)).toBe(3);

    const scatter = generateChartData(
      payload,
      { type: "scatter", xColumn: 2, yColumn: 3 },
      undefined,
      false
    );
    expect(scatter).toEqual({
      type: "scatter",
      xLabel: "Columna 3",
      yLabel: "Columna 4",
      seriesName: "Columna 4",
      shown: 3,
      total: 3,
      points: [
        { x: 3, y: 20 },
        { x: 5, y: 15 },
        { x: 2, y: 20 },
      ],
    });
  });

  it("trata una hoja de una sola fila como dato cuando hasHeader es false", () => {
    const payload = makePayload([["Teclado", 4]]);

    const bar = generateChartData(
      payload,
      { type: "bar", categoryColumn: 0, measureColumn: 1 },
      undefined,
      false
    );
    expect(bar).toEqual({
      type: "bar",
      xLabel: "Columna 1",
      yLabel: "Columna 2",
      seriesName: "Columna 2",
      shown: 1,
      total: 1,
      points: [{ category: "Teclado", value: 4 }],
    });

    const pie = generateChartData(
      payload,
      { type: "pie", categoryColumn: 0, measureColumn: 1 },
      undefined,
      false
    );
    expect(pie).toEqual({
      type: "pie",
      seriesName: "Columna 2",
      shown: 1,
      total: 1,
      slices: [{ category: "Teclado", value: 4 }],
    });

    const histogram = generateChartData(
      payload,
      { type: "histogram", valueColumn: 1 },
      undefined,
      false
    );
    expect(histogram).toEqual({
      type: "histogram",
      xLabel: "Columna 2",
      yLabel: "Frecuencia",
      seriesName: "Frecuencia",
      shown: 1,
      total: 1,
      intervals: [{ from: 4, to: 4, count: 1 }],
    });
  });

  it("agrega por dia sumando la medida", () => {
    // Escenario 1: dos filas del mismo día con medidas 3 y 5 dan un único
    // punto con la suma. CB-03: el día con todas las medidas nulas se omite.
    const payload = makePayload([
      ["fecha", "unidades"],
      ["2026-01-03", 3],
      ["2026-01-03", 5],
      ["2026-01-04", null],
      ["2026-01-05", 2],
    ]);

    const data = generateChartData(payload, { type: "line", xColumn: 0, yColumn: 1 });

    expect(data.type).toBe("line");
    if (data.type === "line") {
      expect(data.points).toEqual([
        { x: "2026-01-03", y: 8, time: Date.UTC(2026, 0, 3) },
        { x: "2026-01-05", y: 2, time: Date.UTC(2026, 0, 5) },
      ]);
      expect(data.shown).toBe(2);
      expect(data.total).toBe(2);
    }
  });

  it("circular suma la medida por categoria", () => {
    // Escenario 4: los valores son las sumas por categoría y la serie se
    // llama como la columna de medida, no «Filas».
    const payload = makePayload([
      ["producto", "unidades"],
      ["A", 10],
      ["B", 20],
      ["A", 5],
    ]);

    const pie = generateChartData(payload, { type: "pie", categoryColumn: 0, measureColumn: 1 });

    expect(pie).toEqual({
      type: "pie",
      seriesName: "unidades",
      shown: 2,
      total: 2,
      slices: [
        { category: "A", value: 15 },
        { category: "B", value: 20 },
      ],
    });
  });

  it("parsea 3/1/2026 como 3 de enero y descarta seriales menores que 61", () => {
    // Escenario 5 y CB-01: el texto día-primero se interpreta como el motor
    // (%d/%m/%Y) y los seriales menores que 61 no son fechas temporales.
    const payload = makePayload([
      ["fecha", "unidades"],
      ["3/1/2026", 3],
      ["31/12/2026", 5],
      [40, 1],
    ]);

    const data = generateChartData(payload, { type: "line", xColumn: 0, yColumn: 1 });

    expect(data.type).toBe("line");
    if (data.type === "line") {
      expect(data.points).toEqual([
        { x: "3/1/2026", y: 3, time: Date.UTC(2026, 0, 3) },
        { x: "31/12/2026", y: 5, time: Date.UTC(2026, 11, 31) },
      ]);
      expect(data.shown).toBe(2);
      expect(data.total).toBe(2);
    }
  });

  it("descarta fechas de calendario imposibles y sufijos ISO inválidos", () => {
    // El motor rechaza 31/02/2026, 2026-13-01 y 2026-02-31; el panel no debe
    // normalizarlas a marzo ni sumar sus medidas a otro día.
    const payload = makePayload([
      ["fecha", "unidades"],
      ["2026-02-28", 1],
      ["31/02/2026", 10],
      ["2026-03-03", 2],
      ["2026-13-01", 100],
      ["2026-02-31", 40],
      ["2026-02-31Txyz", 50],
    ]);

    const data = generateChartData(payload, { type: "line", xColumn: 0, yColumn: 1 });

    expect(data.type).toBe("line");
    if (data.type === "line") {
      expect(data.points).toEqual([
        { x: "2026-02-28", y: 1, time: Date.UTC(2026, 1, 28) },
        { x: "2026-03-03", y: 2, time: Date.UTC(2026, 2, 3) },
      ]);
      expect(data.shown).toBe(2);
      expect(data.total).toBe(2);
    }
  });

  it("histograma adapta intervalos a valores distintos", () => {
    // Escenario 6: con 3 valores distintos el número de intervalos es 3, no 20.
    const payload = makePayload([["unidades"], [1], [2], [3], [1]]);

    const histogram = asHistogram(
      generateChartData(payload, { type: "histogram", valueColumn: 0 })
    );

    expect(histogram.shown).toBe(3);
    expect(histogram.total).toBe(3);
    expect(histogram.intervals).toHaveLength(3);
    expect(histogram.intervals.reduce((sum, interval) => sum + interval.count, 0)).toBe(4);

    // CB-04: un solo valor distinto produce un único intervalo.
    const unValor = asHistogram(
      generateChartData(makePayload([["unidades"], [5], [5]]), {
        type: "histogram",
        valueColumn: 0,
      })
    );
    expect(unValor.shown).toBe(1);
    expect(unValor.intervals).toEqual([{ from: 5, to: 5, count: 2 }]);
  });
});
