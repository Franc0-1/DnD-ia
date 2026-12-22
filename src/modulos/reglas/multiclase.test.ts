import { describe, expect, it } from "vitest";
import {
  clasesDe,
  dadosDe,
  devolverDados,
  devolverEspacio,
  enClase,
  espaciosDe,
  faltaParaMulticlase,
  gastarDado,
  gastarEspacio,
  golpesDe,
  guardarDados,
  mejorDado,
  queTraeElNivel,
  recuperarPacto,
  recursosMaximos,
  subirNivel,
  textoClases,
  type Clase,
  type ConClases,
} from "./index";

const atributos = { fue: 14, des: 14, con: 14, intel: 14, sab: 14, car: 14 };
const con = (clase: string, nivel: number, ...otras: [Clase, number, string?][]): ConClases => ({
  clase,
  subclase: null,
  nivel: nivel + otras.reduce((n, o) => n + o[1], 0),
  otras_clases: otras.map(([c, n, s]) => ({ clase: c, nivel: n, subclase: s ?? null })),
});
const nada = { competencias: [], rasgos: [], trucos: [] };

describe("las clases de un personaje", () => {
  it("la primera es lo que queda del total", () => {
    const p = con("Guerrero", 3, ["mago", 2]);
    expect(clasesDe(p).map((c) => [c.id, c.nivel])).toEqual([
      ["guerrero", 3],
      ["mago", 2],
    ]);
    expect(textoClases(p)).toBe("Guerrero 3 / mago 2");
    expect(enClase(p, "mago").nivel).toBe(2);
    expect(enClase(p, "monje").nivel).toBe(0);
    // Sin `otras_clases`, como siempre.
    expect(textoClases({ clase: "pícaro", nivel: 4 })).toBe("pícaro 4");
  });

  it("para sumar una clase pide 13 en lo de la nueva y en lo de la que ya tiene", () => {
    const p = con("guerrero", 3);
    expect(faltaParaMulticlase(p, "mago", { ...atributos, fue: 8 })).toEqual([]); // vale Destreza
    expect(faltaParaMulticlase(p, "monje", { ...atributos, fue: 8, des: 12, sab: 10 })).toEqual([
      "Fuerza o Destreza 13 (por guerrero)",
      "Destreza 13 (por monje)",
      "Sabiduría 13 (por monje)",
    ]);
  });
});

describe("espacios con varias clases", () => {
  const max = (p: ConClases) =>
    Object.fromEntries(Object.entries(espaciosDe(p, {})).map(([n, e]) => [n, e.max]));

  it("una sola que lanza usa su tabla; varias suman niveles de lanzador", () => {
    expect(max(con("guerrero", 5, ["mago", 3]))).toEqual({ 1: 4, 2: 2 });
    expect(max(con("guerrero", 5, ["paladin", 3]))).toEqual({ 1: 3 });
    // Clérigo 3 + paladín 3 (la mitad para abajo: 1) = lanzador 4.
    expect(max(con("clérigo", 3, ["paladin", 3]))).toEqual({ 1: 4, 2: 3 });
    expect(max(con("mago", 3, ["clerigo", 2]))).toEqual({ 1: 4, 2: 3, 3: 2 });
  });

  it("los del brujo van aparte, se gastan primero y vuelven con el descanso corto", () => {
    const p = con("mago", 3, ["brujo", 2]);
    const e = espaciosDe(p, {});
    expect(e[1]).toEqual({ max: 6, usados: 0, pacto: 2, pacto_usados: 0 });
    gastarEspacio(e[1]!);
    gastarEspacio(e[1]!);
    gastarEspacio(e[1]!);
    expect(e[1]).toMatchObject({ usados: 3, pacto_usados: 2 });
    expect(recuperarPacto(espaciosDe(p, e))[1]).toMatchObject({ usados: 1, pacto_usados: 0 });
    devolverEspacio(e[1]!);
    expect(e[1]).toMatchObject({ usados: 2, pacto_usados: 2 });
  });

  it("un brujo solo, guardado como antes, recupera todos", () => {
    const p = con("brujo", 5);
    expect(recuperarPacto(espaciosDe(p, { 3: { max: 2, usados: 2 } }))[3]).toMatchObject({ usados: 0 });
  });
});

describe("dados de golpe de cada clase", () => {
  it("se gasta el más grande, vuelven los más grandes y se guardan por clase", () => {
    const p = { ...con("mago", 2, ["guerrero", 1]), dados_golpe_usados: 0 };
    let dados = dadosDe(p);
    expect(mejorDado(dados)).toBe(10);
    dados = gastarDado(dados, 10);
    expect(mejorDado(dados)).toBe(6);
    dados = gastarDado(gastarDado(dados, 6), 6);
    expect(mejorDado(dados)).toBeNull();
    const guardado = guardarDados(p, dados);
    expect(guardado).toMatchObject({ dados_golpe_usados: 3, otras_clases: [{ dados_usados: 1 }] });
    expect(dadosDe({ ...p, ...guardado })).toEqual(dados);
    expect(devolverDados(dados, 2).map((d) => d.usados)).toEqual([1, 0]);
  });
});

describe("rasgos con varias clases", () => {
  it("salen del nivel en cada clase, no del total", () => {
    const r = recursosMaximos({ ...con("guerrero", 1, ["barbaro", 2], ["monje", 3]), atributos });
    expect(r.furia?.max).toBe(2);
    expect(r.ki?.max).toBe(3);
    expect(r.segundo_aliento?.max).toBe(1);
    expect(r.oleada_de_accion).toBeUndefined();
  });

  it("canalizar divinidad y el ataque extra no se suman", () => {
    const r = recursosMaximos({ ...con("clérigo", 6, ["paladin", 3]), atributos });
    expect(r.canalizar_divinidad?.max).toBe(2);
    expect(golpesDe(con("guerrero", 5, ["barbaro", 5])).ataques).toBe(2);
    expect(golpesDe(con("guerrero", 3, ["mago", 3])).ataques).toBe(1);
    expect(golpesDe(con("mago", 3, ["guerrero", 3, "Campeón"])).criticoDesde).toBe(19);
  });
});

describe("subir en otra clase", () => {
  it("al sumarla: nivel 1 de esa clase, sus competencias y su dado (no el máximo)", () => {
    const estado = { ...nada, competencias: ["habilidad:atletismo", "habilidad:percepcion"] };
    const t = queTraeElNivel({ ...con("guerrero", 4), atributos, estado }, "picaro");
    expect(t).toMatchObject({
      nivel: 5,
      nivelDeClase: 1,
      nueva: true,
      caras: 8,
      competencia: 3,
      mejora: false,
    });
    expect(t.rasgos[0]).toBe("Competencias de pícaro: armadura ligera y herramientas de ladrón");
    expect(t.elecciones.map((e) => [e.id, e.cuantos])).toEqual([
      ["habilidad_picaro", 1],
      ["pericia", 2],
    ]);
    // Solo de la lista del pícaro.
    expect(t.elecciones[0]!.opciones.map((o) => o.valor)).not.toContain("arcanos");
  });

  it("un mago nuevo aprende 3 trucos y 6 conjuros de nivel 1; un clérigo elige dominio", () => {
    const base = { ...con("guerrero", 1), atributos, estado: nada };
    expect(queTraeElNivel(base, "mago").magia).toMatchObject({ trucos: 3, conjuros: 6, nivelMaximo: 1 });
    const clerigo = queTraeElNivel(base, "clerigo");
    expect(clerigo.magia).toMatchObject({ conjuros: 0, preparados: 3 });
    expect(clerigo.subclases?.map((s) => s.nombre)).toContain("Dominio de la Vida");
  });

  it("la mejora de atributos va por el nivel de clase; Defensa sin armadura no se repite", () => {
    const p = { ...con("guerrero", 3, ["barbaro", 3]), atributos, estado: nada };
    expect(queTraeElNivel(p).mejora).toBe(true);
    expect(
      queTraeElNivel({ ...con("guerrero", 3, ["mago", 1]), atributos, estado: nada }, "mago").mejora,
    ).toBe(false);
    expect(queTraeElNivel(p, "monje").rasgos.join()).not.toContain("Defensa sin armadura");
  });

  it("guarda cada clase en su lugar y no deja sumar sin los requisitos", () => {
    const base = { ...con("guerrero", 1), xp: 900, atributos, estado: nada };
    const monje = subirNivel(base, { clase: "monje", pv: "promedio" }, () => 0);
    expect(monje.clases).toEqual({
      subclase: null,
      otras_clases: [{ clase: "monje", subclase: null, nivel: 1 }],
    });
    expect(monje.pvGanados).toBe(7); // d8: 5 + 2 de Con
    const otra = subirNivel(
      { ...base, nivel: 2, otras_clases: monje.clases.otras_clases },
      { clase: "monje", pv: "promedio" },
      () => 0,
    );
    expect(otra.clases.otras_clases).toEqual([{ clase: "monje", subclase: null, nivel: 2 }]);
    expect(() =>
      subirNivel(
        { ...base, atributos: { ...atributos, sab: 10 } },
        { clase: "monje", pv: "promedio" },
        () => 0,
      ),
    ).toThrow("Para sumar monje te falta: Sabiduría 13 (por monje).");
  });
});
