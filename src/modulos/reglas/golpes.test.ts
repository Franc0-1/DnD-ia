import { describe, expect, it } from "vitest";
import { ataquesConAtacar, ataquesDelTurno, porQueNoPega, type EsteTurno, type Golpe } from "./golpes";
import { pegaBienEnElAgua, reconocerMontura } from "./monturas";

const de = (clase: string, nivel: number, mas: object = {}) => ({
  clase,
  subclase: null,
  nivel,
  otras_clases: [],
  rasgos: [] as string[],
  ...mas,
});
const g = (uso: Golpe["uso"], con = "Espada larga", mas: Partial<Golpe> = {}): Golpe => ({
  turno: "t",
  uso,
  con,
  ...mas,
});
const t = (mas: Partial<EsteTurno> = {}): EsteTurno => ({ clave: "t", ...mas });

describe("cuántas veces pega en un turno", () => {
  it("una, o las que dan su clase y su nivel; la oleada de acción las duplica", () => {
    expect(ataquesConAtacar(de("guerrero", 4))).toBe(1);
    expect(ataquesConAtacar(de("guerrero", 11))).toBe(3);
    expect(ataquesConAtacar(de("bardo", 6, { subclase: "Colegio del Valor" }))).toBe(2);
    expect(ataquesConAtacar(de("brujo", 5, { rasgos: ["Invocación: Filo sediento"] }))).toBe(2);
    expect(porQueNoPega(de("guerrero", 4), t(), [g("arma")])).toBeNull();
    expect(porQueNoPega(de("guerrero", 4), t(), [g("arma"), g("arma")])).toMatch(/ya hizo su ataque/);
    expect(porQueNoPega(de("guerrero", 4), t({ oleada: true }), [g("arma"), g("arma")])).toBeNull();
    expect(porQueNoPega(de("guerrero", 5), t(), [g("arma"), g("arma"), g("arma")])).toMatch(/sus 2 ataques/);
  });

  it("un conjuro de ataque gasta la acción; sus rayos cuentan como uno", () => {
    const brujo = de("brujo", 5);
    const rayo = g("conjuro", "Estallido arcano");
    expect(porQueNoPega(brujo, t(), [rayo, rayo])).toBeNull();
    expect(porQueNoPega(brujo, t(), [rayo, rayo, rayo])).toMatch(/otro conjuro/);
    expect(porQueNoPega(brujo, t(), [rayo, g("arma")])).toMatch(/ya usó su acción de este turno/);
    expect(porQueNoPega(brujo, t(), [g("arma"), rayo])).toMatch(/ya usó su acción de este turno/);
    // Con un espacio de nivel 3, el rayo abrasador son cuatro.
    const abrasador = g("conjuro", "Rayo abrasador");
    const lanzado = t({ conjuros: [{ nombre: "Rayo abrasador", rayos: 4, adicional: false }] });
    expect(porQueNoPega(de("mago", 5), lanzado, Array(4).fill(abrasador))).toBeNull();
    expect(porQueNoPega(de("mago", 5), lanzado, Array(5).fill(abrasador))).toMatch(/otro conjuro/);
    // Acelerado sale con la adicional: queda la acción para otro.
    const dos = {
      conjuros: ["Bola de fuego", "Descarga de fuego"].map((nombre) => ({
        nombre,
        rayos: 1,
        adicional: false,
      })),
    };
    expect(porQueNoPega(de("hechicero", 5), t(dos), [])).toMatch(/otro conjuro/);
    expect(porQueNoPega(de("hechicero", 5), t({ ...dos, acelerado: true }), [])).toBeNull();
  });

  it("la acción adicional es una sola; la ráfaga son dos golpes", () => {
    const monje = de("monje", 3);
    expect(porQueNoPega(monje, t(), [g("arma"), g("adicional")])).toBeNull();
    expect(porQueNoPega(monje, t(), [g("arma"), g("adicional"), g("adicional")])).toMatch(/adicional/);
    const rafaga = t({ rafaga: true });
    expect(porQueNoPega(monje, rafaga, [g("arma"), g("rafaga"), g("rafaga")])).toBeNull();
    expect(porQueNoPega(monje, rafaga, [g("arma"), g("adicional")])).toMatch(/adicional/);
    expect(ataquesDelTurno(monje, t(), [g("arma")])).toMatchObject({ hechos: 1, max: 1 });
  });
});

describe("lo demás que gasta la acción", () => {
  it("esquivar gasta la acción; con un conjuro adicional solo entra un truco", () => {
    const otras = [{ que: "esquivar", adicional: false }];
    expect(porQueNoPega(de("guerrero", 1), t({ otras }), [])).toBeNull();
    expect(porQueNoPega(de("guerrero", 1), t({ otras }), [g("arma")])).toMatch(/ya usó su acción/);
    expect(porQueNoPega(de("guerrero", 2), t({ otras, oleada: true }), [g("arma")])).toBeNull();
    const cj = (nivel: number, adicional: boolean) => ({
      nombre: `${nivel} ${adicional}`,
      rayos: 0,
      adicional,
      nivel,
    });
    expect(porQueNoPega(de("clérigo", 5), t({ conjuros: [cj(1, true), cj(0, false)] }), [])).toBeNull();
    expect(porQueNoPega(de("clérigo", 5), t({ conjuros: [cj(1, true), cj(3, false)] }), [])).toMatch(/truco/);
  });
});

describe("monturas y agua", () => {
  it("reconoce el animal, no sus cosas", () => {
    expect(reconocerMontura("Mi caballo Trueno")?.nombre).toBe("Caballo de monta");
    expect(reconocerMontura("Caballo de guerra")?.velocidad).toBe(60);
    expect(reconocerMontura("Silla de montar para caballo")).toBeNull();
    expect(pegaBienEnElAgua("Daga", false)).toBe(true);
    expect(pegaBienEnElAgua("Espada larga", false)).toBe(false);
    expect(pegaBienEnElAgua("Arco largo", true)).toBe(false);
    expect(pegaBienEnElAgua("Ballesta ligera", true)).toBe(true);
  });
});
