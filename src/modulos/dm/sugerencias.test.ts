import { describe, expect, it } from "vitest";
import { sugerirAcciones, type Sugerible } from "./sugerencias";

const lia: Sugerible = {
  nombre: "Lía",
  clase: "Pícaro",
  subclase: null,
  nivel: 1,
  pv: 10,
  pvMax: 10,
  estado: "consciente",
  ficha: {
    nivel: 1,
    atributos: { fue: 8, des: 16, con: 12, intel: 10, sab: 14, car: 10 },
    salvacionesCompetentes: [],
    habilidadesCompetentes: ["percepcion"],
    pericias: ["sigilo"],
  },
  objetos: [{ nombre: "Daga", tipo: "arma" }],
};

const combate = (turnoDe: string) => ({
  turnoDe,
  participantes: [
    { nombre: "Goblin 1", enemigo: true, estado: "herido" },
    { nombre: "Goblin 2", enemigo: true, estado: "muy herido" },
    { nombre: "Beto", enemigo: false, estado: "inconsciente" },
    { nombre: "Lía", enemigo: false, estado: "consciente" },
  ],
});

describe("sugerencias de acción", () => {
  it("fuera de combate propone sus mejores habilidades, con la tirada", () => {
    expect(sugerirAcciones(lia, null)).toEqual([
      { texto: "Me adelanto sin hacer ruido para ver qué hay", detalle: "Sigilo +7" },
      { texto: "Miro bien a mi alrededor por si hay algo raro", detalle: "Percepción +4" },
      { texto: "Trato de agarrar algo sin que me vean", detalle: "Juego de manos +3" },
    ]);
  });

  it("herida y sin pelea, propone descansar: corto si le falta poco, largo si está muy golpeada", () => {
    expect(sugerirAcciones({ ...lia, pv: 8 }, null)[0]!.texto).toBe(
      "Propongo parar a hacer un descanso corto",
    );
    expect(sugerirAcciones({ ...lia, pv: 4 }, null)[0]!.texto).toBe(
      "Propongo acampar y hacer un descanso largo",
    );
    expect(sugerirAcciones({ ...lia, pv: 4 }, combate("Lía")).map((s) => s.texto)).not.toContainEqual(
      expect.stringMatching(/descanso/),
    );
  });

  it("en su turno ataca al enemigo más golpeado y ayuda al caído", () => {
    expect(sugerirAcciones(lia, combate("Lía")).map((s) => s.texto)).toEqual([
      "Ataco a Goblin 2 con mi daga",
      "Corro a ayudar a Beto, que está en el piso",
      "Me escondo para sorprender a Goblin 2",
    ]);
  });

  it("herida y con poción, lo primero es tomarla; un mago sin arma lanza un conjuro", () => {
    const mago = {
      ...lia,
      clase: "mago",
      pv: 3,
      objetos: [{ nombre: "Poción de curación", tipo: "consumible" }],
    };
    expect(sugerirAcciones(mago, combate("Lía")).map((s) => s.texto)).toEqual([
      "Me tomo la Poción de curación",
      "Le lanzo un conjuro de ataque a Goblin 2",
      "Corro a ayudar a Beto, que está en el piso",
    ]);
  });

  it("nada fuera de su turno ni si está inconsciente", () => {
    expect(sugerirAcciones(lia, combate("Goblin 1"))).toEqual([]);
    expect(sugerirAcciones({ ...lia, estado: "inconsciente" }, null)).toEqual([]);
  });
});
