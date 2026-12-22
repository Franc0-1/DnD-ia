import { describe, expect, it } from "vitest";
import { recuperarEspacios } from "./descansos";
import { espaciosDe, espaciosMaximos } from "./espacios";
import {
  ataquesPorAccion,
  criticoDesde,
  dadosCastigo,
  dadosCriticoBrutal,
  gastadosTrasDescanso,
  recursosDe,
  recursosMaximos,
  type Quien,
} from "./rasgos";

const quien = (clase: string, nivel: number, subclase: string | null = null, car = 10): Quien => ({
  clase,
  subclase,
  nivel,
  atributos: { fue: 10, des: 10, con: 10, intel: 10, sab: 10, car },
});
const maximos = (q: Quien) =>
  Object.fromEntries(Object.entries(recursosMaximos(q)).map(([id, r]) => [id, [r!.max, r!.recupera]]));

describe("rasgos de clase con usos", () => {
  it("cada clase tiene los suyos, según el nivel y la subclase", () => {
    expect(maximos(quien("bárbaro", 1))).toEqual({ furia: [2, "largo"] });
    expect(maximos(quien("barbarian", 20))).toEqual({ furia: [null, "largo"] });
    expect(maximos(quien("guerrero", 9))).toEqual({
      segundo_aliento: [1, "corto"],
      oleada_de_accion: [1, "corto"],
      indomable: [1, "largo"],
    });
    expect(maximos(quien("bardo", 4, null, 16))).toEqual({ inspiracion_bardica: [3, "largo"] });
    expect(maximos(quien("bardo", 5, null, 8))).toEqual({ inspiracion_bardica: [1, "corto"] });
    expect(maximos(quien("clérigo", 6))).toEqual({ canalizar_divinidad: [2, "corto"] });
    expect(maximos(quien("paladín", 3, null, 14))).toEqual({
      canalizar_divinidad: [1, "corto"],
      imposicion_de_manos: [15, "largo"],
      sentido_divino: [3, "largo"],
    });
    expect(maximos(quien("druida", 2, "Círculo de la Tierra"))).toEqual({
      forma_salvaje: [2, "corto"],
      recuperacion_natural: [1, "largo"],
    });
    expect(maximos(quien("hechicero", 1))).toEqual({});
    expect(maximos(quien("hechicero", 5))).toEqual({ puntos_de_hechiceria: [5, "largo"] });
    expect(maximos(quien("monje", 4))).toEqual({ ki: [4, "corto"] });
    expect(maximos(quien("mago", 1))).toEqual({ recuperacion_arcana: [1, "largo"] });
    expect(maximos(quien("pícaro", 20))).toEqual({ golpe_de_suerte: [1, "corto"] });
    expect(maximos(quien("brujo", 6, "El Infernal"))).toEqual({ suerte_del_oscuro: [1, "corto"] });
  });

  it("el descanso corto devuelve solo los de descanso corto; el largo, todo", () => {
    const q = quien("guerrero", 9);
    const gastados = { segundo_aliento: 1, indomable: 1 };
    expect(gastadosTrasDescanso(q, gastados, "corto")).toEqual({ indomable: 1 });
    expect(gastadosTrasDescanso(q, gastados, "largo")).toEqual({});
    expect(recursosDe(q, { segundo_aliento: 5 }).segundo_aliento).toMatchObject({ max: 1, usados: 1 });
  });

  it("números de combate: ataques, crítico del campeón, crítico brutal y castigo divino", () => {
    expect([
      ataquesPorAccion("guerrero", 4),
      ataquesPorAccion("guerrero", 11),
      ataquesPorAccion("monje", 5),
    ]).toEqual([1, 3, 2]);
    expect(ataquesPorAccion("mago", 20)).toBe(1);
    expect(criticoDesde("guerrero", "Campeón", 3)).toBe(19);
    expect(criticoDesde("guerrero", "champion", 15)).toBe(18);
    expect(criticoDesde("guerrero", "Maestro de batalla", 15)).toBe(20);
    expect([dadosCriticoBrutal("bárbaro", 8), dadosCriticoBrutal("bárbaro", 13)]).toEqual([0, 2]);
    expect([dadosCastigo(1, false), dadosCastigo(4, false), dadosCastigo(5, true)]).toEqual([
      "2d8",
      "5d8",
      "6d8",
    ]);
  });
});

describe("espacios de las subclases arcanas y los creados con hechicería", () => {
  it("caballero y bribón arcanos lanzan desde el nivel 3 con un tercio", () => {
    expect(espaciosMaximos("guerrero", 3, "Caballero Arcano")).toEqual({ 1: 2 });
    expect(espaciosMaximos("fighter", 7, "Eldritch Knight")).toEqual({ 1: 4, 2: 2 });
    expect(espaciosMaximos("pícaro", 13, "Bribón Arcano")).toEqual({ 1: 4, 2: 3, 3: 2 });
    expect(espaciosMaximos("guerrero", 2, "Caballero Arcano")).toEqual({});
    expect(espaciosMaximos("guerrero", 5, "Campeón")).toEqual({});
  });

  it("los creados suman al máximo y se van con el descanso largo", () => {
    const espacios = espaciosDe(
      { clase: "hechicero", subclase: null, nivel: 2 },
      {
        1: { max: 4, usados: 1, extra: 1 },
        2: { max: 1, usados: 0, extra: 1 },
      },
    );
    expect(espacios).toEqual({ 1: { max: 4, usados: 1, extra: 1 }, 2: { max: 1, usados: 0, extra: 1 } });
    expect(espaciosDe({ clase: "hechicero", subclase: null, nivel: 2 }, recuperarEspacios(espacios))).toEqual(
      {
        1: { max: 3, usados: 0 },
      },
    );
  });
});
