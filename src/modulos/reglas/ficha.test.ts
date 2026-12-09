import { describe, expect, it } from "vitest";
import {
  bonoAtaque,
  bonoCompetencia,
  bonoHabilidad,
  calcularFicha,
  cdConjuros,
  ErrorReglas,
  esAtributo,
  esHabilidad,
  modificador,
  nivelPorXp,
  type Ficha,
} from "./index";

// Franco, guerrero alto elfo de nivel 1, tal como viene en su hoja de D&D Beyond.
const franco: Ficha = {
  nivel: 1,
  atributos: { fue: 15, des: 15, con: 14, intel: 9, sab: 10, car: 12 },
  salvacionesCompetentes: ["fue", "con"],
  habilidadesCompetentes: ["atletismo", "historia", "percepcion", "persuasion", "supervivencia"],
};

describe("ficha de Franco (valores del PDF)", () => {
  const f = calcularFicha(franco);

  it("bono de competencia, modificadores y salvaciones", () => {
    expect(f.bonoCompetencia).toBe(2);
    expect(f.modificadores).toEqual({ fue: 2, des: 2, con: 2, intel: -1, sab: 0, car: 1 });
    expect(f.salvaciones).toEqual({ fue: 4, des: 2, con: 4, intel: -1, sab: 0, car: 1 });
  });

  it("las 18 habilidades", () => {
    expect(f.habilidades).toEqual({
      acrobacias: 2,
      trato_animales: 0,
      arcanos: -1,
      atletismo: 4,
      engano: 1,
      historia: 1,
      perspicacia: 0,
      intimidacion: 1,
      investigacion: -1,
      medicina: 0,
      naturaleza: -1,
      percepcion: 2,
      interpretacion: 1,
      persuasion: 3,
      religion: -1,
      juego_de_manos: 2,
      sigilo: 2,
      supervivencia: 2,
    });
  });

  it("percepción pasiva e iniciativa", () => {
    expect(f.percepcionPasiva).toBe(12);
    expect(f.iniciativa).toBe(2);
  });
});

describe("modificador y competencia", () => {
  it.each([
    [1, -5],
    [8, -1],
    [10, 0],
    [11, 0],
    [12, 1],
    [30, 10],
  ])("puntuación %i da %i", (p, m) => {
    expect(modificador(p)).toBe(m);
  });

  it.each([
    [1, 2],
    [4, 2],
    [5, 3],
    [9, 4],
    [13, 5],
    [17, 6],
    [20, 6],
  ])("nivel %i da +%i", (n, b) => {
    expect(bonoCompetencia(n)).toBe(b);
  });

  it.each([0, 31, 10.5, NaN])("rechaza la puntuación %s", (p) => {
    expect(() => modificador(p)).toThrow(ErrorReglas);
  });

  it.each([0, 21, 1.5])("rechaza el nivel %s", (n) => {
    expect(() => bonoCompetencia(n)).toThrow(ErrorReglas);
  });

  it("reconoce atributos y habilidades guardados como texto", () => {
    expect(esAtributo("intel")).toBe(true);
    expect(esAtributo("int")).toBe(false);
    expect(esHabilidad("juego_de_manos")).toBe(true);
    expect(esHabilidad("toString")).toBe(false);
  });

  it("la pericia suma la competencia dos veces", () => {
    expect(bonoHabilidad({ ...franco, pericias: ["sigilo"] }, "sigilo")).toBe(2 + 4);
  });
});

describe("ataques, conjuros y nivel", () => {
  it("bono de ataque de Franco: espada larga +4 y arco +4 (su PDF dice +5: lo va a marcar el importador)", () => {
    expect(bonoAtaque(franco, "fue")).toBe(4);
    expect(bonoAtaque(franco, "des")).toBe(4);
    expect(bonoAtaque(franco, "fue", false)).toBe(2);
  });

  it("CD de conjuros: 8 + competencia + atributo", () => {
    expect(cdConjuros(franco, "intel")).toBe(9);
    expect(cdConjuros({ ...franco, nivel: 5, atributos: { ...franco.atributos, intel: 18 } }, "intel")).toBe(
      15,
    );
  });

  it.each([
    [0, 1],
    [299, 1],
    [300, 2],
    [6500, 5],
    [354999, 19],
    [355000, 20],
    [999999, 20],
  ])("%i XP es nivel %i", (xp, nivel) => {
    expect(nivelPorXp(xp)).toBe(nivel);
  });

  it("rechaza XP negativa", () => {
    expect(() => nivelPorXp(-1)).toThrow(ErrorReglas);
  });
});
