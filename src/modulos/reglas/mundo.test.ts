import { describe, expect, it } from "vitest";
import {
  ALTO_MUNDO,
  ANCHO_MUNDO,
  AGUA,
  conectar,
  MAP_ASSETS,
  MONTANIA,
  terreno,
  trazarCamino,
  ubicarLugares,
  visible,
} from "./mundo";

describe("mapa del mundo", () => {
  it("acomoda los lugares dentro del mapa y separados", () => {
    const p = ubicarLugares([
      { x: -5, y: 3 },
      { x: 0, y: 3 },
      { x: 99, y: 99 },
      { x: 10.4, y: 8.6 },
    ]);
    expect(p[0]).toEqual({ x: 1, y: 3 });
    for (const a of p) {
      expect(a.x).toBeGreaterThanOrEqual(1);
      expect(a.x).toBeLessThanOrEqual(ANCHO_MUNDO - 2);
      expect(a.y).toBeLessThanOrEqual(ALTO_MUNDO - 2);
      for (const b of p)
        if (a !== b) expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))).toBeGreaterThanOrEqual(3);
    }
    expect(p[3]).toEqual({ x: 10, y: 9 });
  });

  it("agrega los caminos que faltan para llegar a todos lados", () => {
    const lugares = [
      { x: 1, y: 1 },
      { x: 5, y: 1 },
      { x: 20, y: 10 },
      { x: 24, y: 10 },
    ];
    // Dos grupos sueltos: se unen por los más cercanos (5,1 con 20,10).
    expect(
      conectar(lugares, [
        [0, 1],
        [2, 3],
      ]),
    ).toEqual([[2, 1]]);
    expect(
      conectar(lugares, [
        [0, 1],
        [1, 2],
        [2, 3],
      ]),
    ).toEqual([]);
    expect(conectar(lugares, [])).toHaveLength(3);
  });

  it("los caminos van de a un paso recto, de punta a punta", () => {
    const c = trazarCamino({ x: 2, y: 2 }, { x: 6, y: 4 });
    expect(c[0]).toEqual({ x: 2, y: 2 });
    expect(c.at(-1)).toEqual({ x: 6, y: 4 });
    expect(c).toHaveLength(4 + 2 + 1);
    for (let i = 1; i < c.length; i++)
      expect(Math.abs(c[i]!.x - c[i - 1]!.x) + Math.abs(c[i]!.y - c[i - 1]!.y)).toBe(1);
  });

  it("el terreno sale igual con la misma semilla, con los lugares, sus caminos y agua en la costa", () => {
    const lugares = [
      { x: 3, y: 3, tipo: "pueblo" as const, bioma: "bosque" as const },
      { x: 20, y: 12, tipo: "puerto" as const, bioma: "costa" as const },
    ];
    const a = terreno(7, lugares, [[0, 1]]);
    expect(terreno(7, lugares, [[0, 1]])).toEqual(a);
    expect(a.adorno[3 * ANCHO_MUNDO + 3]).toBe(MAP_ASSETS.lugares.pueblo);
    // El camino queda sin árboles; donde pasa por el agua, el agua sigue (la pantalla pinta el puente).
    for (const p of trazarCamino(lugares[0]!, lugares[1]!).slice(1, -1)) {
      expect(a.adorno[p.y * ANCHO_MUNDO + p.x]).toBe(-1);
    }
    expect(a.suelo.filter((s) => s === AGUA).length).toBeGreaterThan(20);
    const enCamino = trazarCamino(lugares[0]!, lugares[1]!).map((p) => a.suelo[p.y * ANCHO_MUNDO + p.x]);
    expect(enCamino).toContain(AGUA);
    expect(a.adorno.filter((x) => x === 16 || x === 4 || x === 28).length).toBeGreaterThan(10);
  });

  it("en lo rocoso hay montañas, y nunca sobre un lugar ni pegadas", () => {
    const l = { x: 14, y: 9, tipo: "mina" as const, bioma: "rocoso" as const };
    const { adorno } = terreno(3, [l], []);
    const montanias = adorno.flatMap((a, i) =>
      a === MONTANIA ? [{ x: i % ANCHO_MUNDO, y: Math.floor(i / ANCHO_MUNDO) }] : [],
    );
    expect(montanias.length).toBeGreaterThan(20);
    for (const m of montanias) expect(Math.max(Math.abs(m.x - l.x), Math.abs(m.y - l.y))).toBeGreaterThan(1);
  });

  it("el grupo ve alrededor de donde estuvo y a lo largo de los caminos", () => {
    const ve = visible([{ x: 5, y: 5 }], [trazarCamino({ x: 5, y: 5 }, { x: 15, y: 5 })]);
    expect(ve[5 * ANCHO_MUNDO + 8]).toBe(true);
    expect(ve[5 * ANCHO_MUNDO + 15]).toBe(true);
    expect(ve[6 * ANCHO_MUNDO + 15]).toBe(true);
    expect(ve[12 * ANCHO_MUNDO + 15]).toBe(false);
    expect(ve[5 * ANCHO_MUNDO + 25]).toBe(false);
  });
});
