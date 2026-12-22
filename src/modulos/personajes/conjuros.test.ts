import { describe, expect, it } from "vitest";
import { buscarConjuro, CONJUROS, conjurosDe } from "./conjuros";
import { conjurosPorSubclase, NOMBRE_CLASE, type Clase } from "@/modulos/reglas";
import { QUE_HACE } from "./que-hacen";

describe("catálogo de conjuros", () => {
  it("tiene los 361 del manual, cada uno con clase", () => {
    expect(CONJUROS).toHaveLength(361);
    expect(CONJUROS.filter((c) => c.clases.length === 0)).toEqual([]);
  });

  it("cada uno dice qué hace, y los de las subclases existen", () => {
    expect(CONJUROS.filter((c) => !QUE_HACE.get(c.nombre)).map((c) => c.nombre)).toEqual([]);
    expect(QUE_HACE.size).toBe(361);
    const deSubclase = (Object.keys(NOMBRE_CLASE) as Clase[]).flatMap(conjurosPorSubclase);
    expect(deSubclase.length).toBeGreaterThan(190);
    expect(deSubclase.filter((n) => buscarConjuro(n)?.nombre !== n)).toEqual([]);
  });

  it("busca en castellano o inglés, sin tildes, y filtra por clase y nivel", () => {
    expect(buscarConjuro("proyectil magico")).toMatchObject({ nombre: "Proyectil mágico", nivel: 1 });
    expect(buscarConjuro("Fire Bolt")).toMatchObject({ nombre: "Saeta de fuego", nivel: 0 });
    expect(buscarConjuro("Rayo de chocolate")).toBeUndefined();
    expect(conjurosDe("mago", 1).map((c) => c.nombre)).toContain("Proyectil mágico");
    expect(conjurosDe("mago", 1).map((c) => c.nombre)).not.toContain("Curar heridas");
  });
});
