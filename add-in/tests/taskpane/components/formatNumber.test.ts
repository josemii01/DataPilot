import { describe, expect, it } from "vitest";
import { formatNumber } from "../../../src/taskpane/components/formatNumber";

describe("formatNumber", () => {
  it("pinta un entero sin decimales", () => {
    expect(formatNumber(42)).toBe("42");
    expect(formatNumber(1234567)).toBe("1234567");
  });

  it("pinta una cifra con parte decimal con dos decimales", () => {
    expect(formatNumber(1.5)).toBe("1.50");
    expect(formatNumber(449.1666666666667)).toBe("449.17");
  });

  it("pinta los millones sin notación científica", () => {
    const text = formatNumber(1234567);

    expect(text).not.toMatch(/e/i);
  });

  it("pinta las cifras pequeñas sin notación científica", () => {
    const tiny = formatNumber(0.00001);

    expect(tiny).toBe("0.00001");
    expect(tiny).not.toMatch(/e/i);
    expect(formatNumber(0.01)).toBe("0.01");
  });

  it("sube los decimales hasta el tope para una cifra despreciable", () => {
    expect(formatNumber(1e-17)).toBe("0.000000000000000");
    expect(formatNumber(-1e-17)).toBe("-0.000000000000000");
    expect(formatNumber(1e-17)).not.toMatch(/e/i);
  });

  it("pinta un entero enorme sin notación científica, como el backend", () => {
    const text = formatNumber(1e21);

    expect(text).toBe("1000000000000000000000");
    expect(text).not.toMatch(/e/i);
  });

  it("pinta una cifra enorme con parte decimal y signo sin notación científica", () => {
    // A partir de 1e21 todo double es entero, así que el formato entero manda.
    expect(formatNumber(1.2345e21)).toBe("1234500000000000000000");
    expect(formatNumber(-2.5e21)).toBe("-2500000000000000000000");
    expect(formatNumber(-1e21)).toBe("-1000000000000000000000");
  });
});
