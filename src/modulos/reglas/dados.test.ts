import { describe, expect, it } from "vitest";
import { combinarModos, crearRng, ErrorReglas, parsear, tirar, tirarD20 } from "./index";

describe("parsear", () => {
  it.each([
    ["2d6+3", [{ cantidad: 2, caras: 6 }], 3],
    ["d20", [{ cantidad: 1, caras: 20 }], 0],
    [
      " 1d8 + 1d6 - 1 ",
      [
        { cantidad: 1, caras: 8 },
        { cantidad: 1, caras: 6 },
      ],
      -1,
    ],
    ["-1+1D100", [{ cantidad: 1, caras: 100 }], -1],
    ["5", [], 5],
  ])("%s", (texto, grupos, modificador) => {
    expect(parsear(texto)).toEqual({ grupos, modificador });
  });

  it.each([
    "",
    "2d",
    "d",
    "2d7",
    "0d6",
    "2d6+",
    "2x6",
    "101d6",
    "60d6+60d6",
    "1d6;drop table",
    "1d4-1d4",
    "-1d6",
    "1d6+1001",
    "1d6+".concat("1".repeat(60)),
  ])("rechaza %j", (texto) => {
    expect(() => parsear(texto)).toThrow(ErrorReglas);
  });
});

describe("tirar", () => {
  it("siempre queda dentro del rango posible", () => {
    const rng = crearRng(1);
    for (let i = 0; i < 2000; i++) {
      const t = tirar("2d6+3", rng).total;
      expect(t).toBeGreaterThanOrEqual(5);
      expect(t).toBeLessThanOrEqual(15);
    }
  });

  it("el d20 sale parejo: aparecen las 20 caras y el promedio ronda 10,5", () => {
    const rng = crearRng(2);
    const conteo = new Map<number, number>();
    let suma = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) {
      const v = tirar("1d20", rng).total;
      conteo.set(v, (conteo.get(v) ?? 0) + 1);
      suma += v;
    }
    expect(conteo.size).toBe(20);
    for (const c of conteo.values()) expect(c).toBeGreaterThan((n / 20) * 0.85);
    expect(suma / n).toBeCloseTo(10.5, 0);
  });

  it("con crítico duplica los dados pero no el modificador", () => {
    const t = tirar("1d8+3", crearRng(3), { critico: true });
    expect(t.dados).toHaveLength(2);
    expect(t.total).toBe(t.dados[0]!.valor + t.dados[1]!.valor + 3);
  });

  it("la misma semilla da las mismas tiradas", () => {
    expect(tirar("4d6", crearRng(42))).toEqual(tirar("4d6", crearRng(42)));
  });
});

describe("tirarD20", () => {
  it("con ventaja se queda el mayor y con desventaja el menor", () => {
    const v = tirarD20(0, "ventaja", crearRng(5));
    const d = tirarD20(0, "desventaja", crearRng(5));
    expect(v.d20).toHaveLength(2);
    expect(v.natural).toBe(Math.max(...v.d20));
    expect(d.natural).toBe(Math.min(...d.d20));
  });

  it("la ventaja sube el promedio a casi 13,8", () => {
    const rng = crearRng(6);
    let suma = 0;
    for (let i = 0; i < 20000; i++) suma += tirarD20(0, "ventaja", rng).natural;
    expect(suma / 20000).toBeCloseTo(13.8, 0);
  });

  it("marca crítico con 20 natural y pifia con 1 natural", () => {
    const rng = crearRng(7);
    for (let i = 0; i < 500; i++) {
      const t = tirarD20(5, "normal", rng);
      expect(t.natural20).toBe(t.natural === 20);
      expect(t.natural1).toBe(t.natural === 1);
      expect(t.total).toBe(t.natural + 5);
    }
  });
});

describe("combinarModos", () => {
  it("ventaja y desventaja se cancelan, sin importar cuántas haya", () => {
    expect(combinarModos("ventaja", "ventaja", "desventaja")).toBe("normal");
    expect(combinarModos("ventaja", "normal")).toBe("ventaja");
    expect(combinarModos("desventaja")).toBe("desventaja");
    expect(combinarModos()).toBe("normal");
  });
});
