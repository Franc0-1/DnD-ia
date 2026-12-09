import { describe, expect, it } from "vitest";
import {
  crearRng,
  empezarOrden,
  ErrorReglas,
  quitarDelOrden,
  siguienteTurno,
  tirarIniciativa,
} from "./index";

const combatientes = [
  { id: "franco", bonoIniciativa: 2 },
  { id: "goblin1", bonoIniciativa: 2 },
  { id: "ogro", bonoIniciativa: -1 },
  { id: "mira", bonoIniciativa: 4 },
];
const bono = (id: string) => combatientes.find((c) => c.id === id)!.bonoIniciativa;

describe("tirarIniciativa", () => {
  it("ordena de mayor a menor total y desempata por bono", () => {
    for (let s = 0; s < 200; s++) {
      const orden = tirarIniciativa(combatientes, crearRng(s));
      expect(orden.map((o) => o.id).sort()).toEqual(["franco", "goblin1", "mira", "ogro"]);
      for (let i = 1; i < orden.length; i++) {
        const [a, b] = [orden[i - 1]!, orden[i]!];
        expect(a.total).toBeGreaterThanOrEqual(b.total);
        if (a.total === b.total) expect(bono(a.id)).toBeGreaterThanOrEqual(bono(b.id));
      }
    }
  });

  it("con mismo total y mismo bono, el desempate es al azar y no siempre gana el mismo", () => {
    const iguales = [
      { id: "a", bonoIniciativa: 0 },
      { id: "b", bonoIniciativa: 0 },
    ];
    const primeros = new Set<string>();
    for (let s = 0; s < 500; s++) {
      const [x, y] = tirarIniciativa(iguales, crearRng(s));
      if (x!.total === y!.total) primeros.add(x!.id);
    }
    expect(primeros).toEqual(new Set(["a", "b"]));
  });
});

describe("orden de turnos", () => {
  it("al dar la vuelta suma una ronda", () => {
    let o = empezarOrden(["a", "b"]);
    o = siguienteTurno(o);
    expect(o).toMatchObject({ indice: 1, ronda: 1 });
    o = siguienteTurno(o);
    expect(o).toMatchObject({ indice: 0, ronda: 2 });
  });

  it("saltea a los que no pueden jugar", () => {
    const o = siguienteTurno(empezarOrden(["a", "muerto", "c"]), (id) => id !== "muerto");
    expect(o.ids[o.indice]).toBe("c");
  });

  it("si nadie puede jugar da error en vez de quedar en un bucle", () => {
    expect(() => siguienteTurno(empezarOrden(["a", "b"]), () => false)).toThrow(ErrorReglas);
  });

  it("rechaza órdenes imposibles: vacío, ids repetidos o índice fuera de rango", () => {
    expect(() => empezarOrden([])).toThrow(ErrorReglas);
    expect(() => empezarOrden(["a", "a"])).toThrow(ErrorReglas);
    expect(() => siguienteTurno({ ids: ["a"], indice: 3, ronda: 1 })).toThrow(ErrorReglas);
  });

  it("quitar a alguien no cambia de quién es el turno", () => {
    const o = { ids: ["a", "b", "c", "d"], indice: 2, ronda: 1 }; // turno de c
    const sinA = quitarDelOrden(o, "a");
    expect(sinA.ids[sinA.indice]).toBe("c");
    const sinD = quitarDelOrden(o, "d");
    expect(sinD.ids[sinD.indice]).toBe("c");
  });

  it("si sale el que tenía el turno, pasa al siguiente", () => {
    const o = quitarDelOrden({ ids: ["a", "b", "c"], indice: 1, ronda: 1 }, "b");
    expect(o).toMatchObject({ ids: ["a", "c"], indice: 1, ronda: 1 });
  });

  it("si sale el último en actuar, empieza una ronda nueva", () => {
    const o = quitarDelOrden({ ids: ["a", "b", "c"], indice: 2, ronda: 1 }, "c");
    expect(o).toMatchObject({ indice: 0, ronda: 2 });
  });
});
