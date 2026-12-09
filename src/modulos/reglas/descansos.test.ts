import { describe, expect, it } from "vitest";
import { d20s } from "./azar-de-prueba";
import {
  dadoDeGolpe,
  descansoLargo,
  ErrorReglas,
  gastarDadoDeGolpe,
  pvMaximos,
  recuperarEspacios,
  vidaInicial,
  type DadosDeGolpe,
  type Vida,
} from "./index";

// d20s(20) hace salir el máximo de cualquier dado; d20s(1), el mínimo.
const herido = (pv: number): Vida => ({ ...vidaInicial(12), pv });
const dados = (usados = 0, total = 5): DadosDeGolpe => ({ caras: 10, total, usados });

describe("clases", () => {
  it("dado de golpe por clase, con el nombre como venga", () => {
    expect(dadoDeGolpe("Guerrero")).toBe(10);
    expect(dadoDeGolpe(" pícaro ")).toBe(8);
    expect(dadoDeGolpe("MAGO")).toBe(6);
    expect(dadoDeGolpe("Fighter")).toBe(10);
    expect(dadoDeGolpe("Rogue")).toBe(8);
    expect(() => dadoDeGolpe("ninja")).toThrow(ErrorReglas);
  });

  it("PV máximos de Franco (guerrero 1, Con +2): 12, igual que su PDF", () => {
    expect(pvMaximos("guerrero", 1, 2)).toBe(12);
  });

  it("PV por nivel con el promedio, y al menos 1 por nivel", () => {
    expect(pvMaximos("mago", 5, 1)).toBe(7 + 4 * 5);
    expect(pvMaximos("mago", 3, -4)).toBe(2 + 2 * 1);
    expect(() => pvMaximos("mago", 0, 0)).toThrow(ErrorReglas);
  });
});

describe("descanso corto", () => {
  it("gasta un dado y cura lo que sale + Constitución", () => {
    const r = gastarDadoDeGolpe(herido(3), dados(), 2, d20s(20));
    expect(r.curado).toBe(12);
    expect(r.vida.pv).toBe(12); // no pasa del máximo
    expect(r.dados.usados).toBe(1);
  });

  it("con Constitución negativa no resta PV", () => {
    expect(gastarDadoDeGolpe(herido(5), dados(), -3, d20s(1)).curado).toBe(0);
  });

  it("sin dados disponibles, o muerto, no puede", () => {
    expect(() => gastarDadoDeGolpe(herido(5), dados(5), 0, d20s(10))).toThrow(ErrorReglas);
    const muerto: Vida = { ...vidaInicial(12), pv: 0, estado: "muerto" };
    expect(() => gastarDadoDeGolpe(muerto, dados(), 0, d20s(10))).toThrow(ErrorReglas);
  });

  it("rechaza dados de golpe imposibles", () => {
    expect(() => gastarDadoDeGolpe(herido(5), { caras: 7, total: 1, usados: 0 }, 0, d20s(10))).toThrow(
      ErrorReglas,
    );
    expect(() => gastarDadoDeGolpe(herido(5), dados(6, 5), 0, d20s(10))).toThrow(ErrorReglas);
  });
});

describe("descanso largo", () => {
  it("recupera todos los PV, pierde los temporales y recupera la mitad de los dados", () => {
    const r = descansoLargo({ ...herido(2), pvTemp: 4 }, dados(5, 5));
    expect(r.vida).toMatchObject({ pv: 12, pvTemp: 0 });
    expect(r.dados.usados).toBe(3);
  });

  it("con un solo dado de golpe recupera ese", () => {
    expect(descansoLargo(herido(2), dados(1, 1)).dados.usados).toBe(0);
  });

  it("sin al menos 1 PV no sirve", () => {
    const caido: Vida = { ...vidaInicial(12), pv: 0, estado: "inconsciente" };
    expect(descansoLargo(caido, dados(2))).toEqual({ vida: caido, dados: dados(2) });
  });

  it("los espacios de conjuro vuelven", () => {
    expect(recuperarEspacios({ "1": { max: 3, usados: 2 }, "2": { max: 1, usados: 1 } })).toEqual({
      "1": { max: 3, usados: 0 },
      "2": { max: 1, usados: 0 },
    });
  });
});
