import { describe, expect, it } from "vitest";
import { armaduraEn } from "./armaduras";
import { reconocerArma } from "./armas";
import {
  armaduraRuidosa,
  caDe,
  deducirPuesto,
  piesQueQuita,
  piesSinArmadura,
  puestoAjeno,
  puestosPosibles,
  sabeUsarArma,
} from "./competencias";

const de = (clase: string, mas: object = {}) => ({
  clase,
  subclase: null,
  nivel: 3,
  otras_clases: [],
  raza: "Humano",
  rasgos: [] as string[],
  atributos: { fue: 10, des: 16, con: 14, intel: 10, sab: 14, car: 10 },
  ...mas,
});
const arma = (nombre: string) => reconocerArma(nombre)!;
const mallas = { armadura: "Cota de malla", escudo: "Escudo" };

describe("competencias con armas y armaduras", () => {
  it("cada clase usa lo suyo; la raza y las dotes suman", () => {
    expect(sabeUsarArma(de("mago"), arma("Espada larga"))).toBe(false);
    expect(sabeUsarArma(de("mago"), arma("Daga"))).toBe(true);
    expect(sabeUsarArma(de("mago", { raza: "Alto elfo" }), arma("Espada larga"))).toBe(true);
    expect(sabeUsarArma(de("pícaro"), arma("Estoque"))).toBe(true);
    expect(sabeUsarArma(de("guerrero"), arma("Alabarda"))).toBe(true);
    // Una clase de otro libro, en una hoja vieja: no se discute.
    expect(sabeUsarArma(de("Artífice"), arma("Espada larga"))).toBe(true);
    expect(puestoAjeno(de("mago"), mallas)).toBe("cota de malla y escudo");
    expect(puestoAjeno(de("guerrero"), mallas)).toBeNull();
    expect(
      puestoAjeno(de("mago", { raza: "Enano de las montañas" }), { armadura: "Coraza", escudo: null }),
    ).toBeNull();
    // Sumar guerrero después no da la armadura pesada; empezar en guerrero, sí.
    const guerrero = { clase: "guerrero", subclase: null, nivel: 1, dados_golpe_usados: 0 };
    expect(puestoAjeno(de("mago", { otras_clases: [guerrero] }), mallas)).toBe("cota de malla");
  });

  it("la CA sale de lo que lleva puesto", () => {
    expect(caDe(de("pícaro"), { armadura: "Armadura de cuero", escudo: null })).toBe(14);
    expect(caDe(de("guerrero"), mallas)).toBe(18);
    expect(caDe(de("guerrero"), { armadura: "Cota de malla +1", escudo: null })).toBe(17);
    expect(caDe(de("bárbaro"), { armadura: null, escudo: "Escudo" })).toBe(17);
    expect(caDe(de("monje"), { armadura: null, escudo: null })).toBe(15);
    expect(caDe(de("mago"), { armadura: null, escudo: null })).toBe(13);
  });

  it("de una hoja vieja se deduce qué lleva, o se le ofrece lo que podría ser", () => {
    expect(deducirPuesto(de("guerrero"), ["Cota de malla", "Escudo", "Cuerda"], 16)).toEqual({
      armadura: "Cota de malla",
      escudo: null,
    });
    expect(deducirPuesto(de("guerrero"), ["Cuerda"], 16)).toBeNull();
    const posibles = puestosPosibles(de("guerrero"), 16);
    expect(posibles).toContainEqual({ armadura: "Cota de malla", escudo: null });
    expect(posibles.every((p) => armaduraEn(p.armadura!))).toBe(true);
    expect(puestosPosibles(de("mago"), 16)).toEqual([]);
  });

  it("la pesada hace ruido y frena a quien no tiene fuerza, salvo a los enanos", () => {
    expect(armaduraRuidosa(de("guerrero"), mallas)).toBe(true);
    expect(armaduraRuidosa(de("pícaro"), { armadura: "Armadura de cuero", escudo: null })).toBe(false);
    expect(piesQueQuita("Humano", 10, mallas)).toBe(10);
    expect(piesQueQuita("Humano", 13, mallas)).toBe(0);
    expect(piesQueQuita("Enano", 10, mallas)).toBe(0);
    // El monje pierde su velocidad con cualquier armadura o con escudo; el bárbaro, solo con una pesada.
    const puesto = (armadura: string | null, escudo: string | null = null) => ({ armadura, escudo });
    const monje = { clase: "monje", subclase: null, nivel: 6 };
    expect(piesSinArmadura(monje, puesto(null))).toBe(0);
    expect(piesSinArmadura(monje, puesto(null, "Escudo"))).toBe(15);
    expect(piesSinArmadura(monje, puesto("Armadura de cuero"))).toBe(15);
    expect(piesSinArmadura({ clase: "barbaro", subclase: null, nivel: 5 }, puesto("Armadura de cuero"))).toBe(
      0,
    );
    expect(piesSinArmadura({ clase: "barbaro", subclase: null, nivel: 5 }, mallas)).toBe(10);
  });
});
