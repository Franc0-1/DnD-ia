import { describe, expect, it } from "vitest";
import { armarEncuentro, crearRng, dificultadDe, ErrorReglas, presupuestoXp, xpPorVd } from "./index";

const disponibles = [
  { slug: "goblin", vd: 0.25 },
  { slug: "lobo", vd: 0.25 },
  { slug: "orco", vd: 0.5 },
  { slug: "gnoll", vd: 0.5 },
  { slug: "ogro", vd: 2 },
];

describe("XP y presupuesto", () => {
  it("XP por VD del SRD", () => {
    expect(xpPorVd(0.25)).toBe(50);
    expect(xpPorVd(2)).toBe(450);
    expect(() => xpPorVd(0.3)).toThrow(ErrorReglas);
  });

  it("6 personajes de nivel 1, dificultad media: 300 XP", () => {
    expect(presupuestoXp([1, 1, 1, 1, 1, 1], "media")).toBe(300);
    expect(presupuestoXp([1, 1, 1, 1, 1, 1], "mortal")).toBe(600);
  });
});

describe("armarEncuentro", () => {
  const niveles = [1, 1, 1, 1, 1, 1];

  it("para 6 jugadores de nivel 1 arma encuentros razonables", () => {
    for (let s = 0; s < 300; s++) {
      const e = armarEncuentro({ niveles, dificultad: "media", disponibles, rng: crearRng(s) });
      expect(e.xpAjustada).toBeLessThanOrEqual(e.presupuesto);
      expect(e.xpAjustada).toBeGreaterThanOrEqual(e.presupuesto * 0.5);
      expect(e.monstruos.some((m) => m.slug === "ogro")).toBe(false); // un ogro solo ya se pasa
      expect(new Set(e.monstruos.map((m) => m.slug)).size).toBeLessThanOrEqual(2);
    }
  });

  it("la misma semilla arma el mismo encuentro", () => {
    const a = armarEncuentro({ niveles, dificultad: "dificil", disponibles, rng: crearRng(9) });
    const b = armarEncuentro({ niveles, dificultad: "dificil", disponibles, rng: crearRng(9) });
    expect(a).toEqual(b);
  });

  it("si ningún monstruo entra en el presupuesto, pone uno solo del más débil", () => {
    const e = armarEncuentro({
      niveles: [1],
      dificultad: "facil",
      disponibles: [
        { slug: "ogro", vd: 2 },
        { slug: "troll", vd: 5 },
      ],
      rng: crearRng(1),
    });
    expect(e.monstruos).toEqual([{ slug: "ogro", vd: 2 }]);
  });

  it("un monstruo contra un jugador no pasa el presupuesto", () => {
    for (let s = 0; s < 50; s++) {
      const e = armarEncuentro({ niveles: [1], dificultad: "media", disponibles, rng: crearRng(s) });
      expect(e.xpAjustada).toBeLessThanOrEqual(e.presupuesto);
    }
  });

  it.each([0, 21, 1.5])("rechaza el nivel %s", (n) => {
    expect(() => presupuestoXp([n], "media")).toThrow(ErrorReglas);
  });

  it("respeta el máximo de monstruos", () => {
    const e = armarEncuentro({
      niveles: [5, 5, 5, 5, 5, 5],
      dificultad: "mortal",
      disponibles: [{ slug: "rata", vd: 0 }],
      rng: crearRng(1),
      maxMonstruos: 8,
    });
    expect(e.monstruos.length).toBeLessThanOrEqual(8);
  });
});

describe("dificultadDe", () => {
  it("compara la XP ajustada con los presupuestos del grupo", () => {
    // Cuatro de nivel 1: fácil 100, media 200, difícil 300, mortal 400.
    const grupo = [1, 1, 1, 1];
    expect(dificultadDe(grupo, [0.125])).toEqual({ dificultad: "trivial", xpAjustada: 25 });
    expect(dificultadDe(grupo, [0.5])).toEqual({ dificultad: "facil", xpAjustada: 100 });
    // Cuatro goblins: 200 XP con el recargo de 1,25 por ser tantos como ellos.
    expect(dificultadDe(grupo, [0.25, 0.25, 0.25, 0.25])).toEqual({ dificultad: "dificil", xpAjustada: 250 });
    expect(dificultadDe(grupo, [2]).dificultad).toBe("mortal");
  });
});
