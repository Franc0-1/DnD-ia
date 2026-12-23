import { describe, expect, it } from "vitest";
import { INVOCACIONES, criaturasDe, repartir } from "./criaturas";

const m = (slug: string, tipo: string, vd: number) => ({ slug, nombre: slug, tipo, vd });
const lobo = m("lobo", "bestia", 0.25);
const huargo = m("huargo", "bestia", 0.5);

describe("criaturas que traen los conjuros", () => {
  it("cuántas, según su desafío y el espacio", () => {
    const de = (cj: string, x: ReturnType<typeof m>, n: number) => INVOCACIONES[cj]!.cuantas(x, n);
    expect([3, 4, 5, 7, 9].map((n) => de("Conjurar animales", lobo, n))).toEqual([8, 8, 16, 24, 32]);
    expect(de("Conjurar animales", huargo, 3)).toBe(4);
    expect(de("Conjurar animales", m("ogro", "gigante", 2), 3)).toBe(0);
    expect(de("Reanimar a los muertos", m("zombi", "muerto viviente", 0.25), 5)).toBe(5);
    const necrario = m("necrario", "muerto viviente", 2);
    expect([6, 7, 8, 9].map((n) => de("Crear muerto viviente", necrario, n))).toEqual([0, 0, 2, 3]);
    expect(de("Animar los objetos", m("objeto-grande", "objeto animado", 0), 5)).toBe(2);
    expect(de("Conjurar elemental", m("elemental-de-fuego", "elemental", 5), 5)).toBe(1);
    expect(de("Conjurar elemental", m("invasor", "elemental", 6), 5)).toBe(0);
  });

  it("mezcladas, cada una ocupa su parte", () => {
    expect(repartir("Conjurar animales", 3, [{ m: lobo }])).toEqual([8]);
    expect(
      repartir("Conjurar animales", 3, [
        { m: lobo, cantidad: 4 },
        { m: huargo, cantidad: 2 },
      ]),
    ).toEqual([4, 2]);
    expect(
      repartir("Conjurar animales", 3, [
        { m: lobo, cantidad: 5 },
        { m: huargo, cantidad: 2 },
      ]),
    ).toContain("demasiadas");
    expect(repartir("Reanimar a los muertos", 3, [{ m: m("zombi", "", 0.25) }], 1)).toEqual([2]);
  });

  it("las de concentración se van con ella", () => {
    const x = { nombre: "Lobo", conjuro: "Conjurar animales", concentracion: true };
    const efectos = { criaturas: [x, { nombre: "Búho", conjuro: "Encontrar familiar" }] };
    expect(criaturasDe({ efectos, concentracion: "Conjurar animales" })).toHaveLength(2);
    expect(criaturasDe({ efectos, concentracion: "Bendecir" }).map((c) => c.nombre)).toEqual(["Búho"]);
  });
});
