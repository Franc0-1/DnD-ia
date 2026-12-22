import { describe, expect, it } from "vitest";
import { aplicarElecciones } from "@/modulos/reglas";
import { CONJUROS } from "./conjuros";
import { faltantesDe, type ConHoja } from "./faltan";

const lia: ConHoja = {
  raza: "Humano",
  clase: "guerrero",
  subclase: null,
  nivel: 1,
  rasgos: [],
  competencias: ["habilidad:atletismo", "habilidad:percepcion", "habilidad:historia", "habilidad:sigilo"],
  conjuros: [],
  atributos: { fue: 16, des: 12, con: 14, intel: 10, sab: 13, car: 10 },
} as ConHoja;
const falta = (p: Partial<ConHoja>) => faltantesDe({ ...lia, ...p }).map((x) => [x.id, x.cuantos]);

describe("lo que le falta elegir", () => {
  it("nivel 1: subclase, estilo, enemigo y terreno, y no lo pide dos veces", () => {
    expect(falta({})).toEqual([["estilo_guerrero", 1]]);
    expect(falta({ rasgos: ["Estilo de combate: Defensa (+1 a la CA si llevás armadura)"] })).toEqual([]);
    // Como lo escribe una hoja importada.
    expect(falta({ rasgos: ["Estilo de lucha: Duelo"] })).toEqual([]);
    expect(falta({ rasgos: ["Arquería"] })).toEqual([]);
    expect(falta({ clase: "clerigo" })).toEqual([["subclase:clerigo", 1]]);
    expect(falta({ clase: "hechicero", subclase: "Linaje dracónico" })).toEqual([["ancestro", 1]]);
    expect(falta({ clase: "explorador" }).map(([id]) => id)).toEqual(["enemigo", "terreno"]);
    // Una clase que no es del Manual: no se inventa nada.
    expect(falta({ clase: "Artificiero" })).toEqual([]);
  });

  it("la raza: dos habilidades del semielfo, el linaje del dracónido y el truco del alto elfo", () => {
    const listo = ["Estilo de combate: Defensa"];
    expect(falta({ raza: "Semielfo", rasgos: listo })).toEqual([["habilidades_semielfo", 2]]);
    const seis = [...lia.competencias, "habilidad:arcanos", "habilidad:medicina"];
    expect(falta({ raza: "Semielfo", rasgos: listo, competencias: seis })).toEqual([]);
    expect(falta({ raza: "Dracónido", rasgos: listo })).toEqual([["linaje", 1]]);
    expect(falta({ raza: "Alto elfo", rasgos: listo })).toEqual([["truco_elfo", 1]]);
    expect(falta({ raza: "Alto elfo", rasgos: listo, conjuros: ["Luz (truco, mago)"] })).toEqual([]);
  });

  it("la subclase: maniobras por nivel, y los conjuros del caballero arcano con sus escuelas", () => {
    const base = { subclase: "Maestro de batalla", nivel: 7 };
    const estilo = "Estilo de combate: Defensa";
    expect(falta({ ...base, rasgos: [estilo, "Maniobra: Parada", "Maniobra: Alentar"] })).toEqual([
      ["maniobra", 3],
      ["herramienta_guerra", 1],
    ]);
    const c = faltantesDe({ ...lia, subclase: "Caballero arcano", nivel: 3, rasgos: [estilo] });
    expect(c.map((x) => [x.id, x.cuantos])).toEqual([
      ["trucos_arcano", 2],
      ["conjuros_arcanos", 2],
      ["conjuros_arcanos_libres", 1],
    ]);
    const escuelas = new Set(c[1]!.opciones.map((o) => CONJUROS.find((x) => x.nombre === o.valor)!.escuela));
    expect([...escuelas].sort()).toEqual(["abjuración", "evocación"]);
  });

  it("las dotes: el +1, y los conjuros de la clase que eligió después de elegirla", () => {
    const estilo = "Estilo de combate: Defensa";
    const p = { ...lia, rasgos: [estilo, "Dote: Resistente (del manual)"] };
    const r = aplicarElecciones(faltantesDe(p), { "dote:Resistente": ["con"] }, true);
    expect(r).toMatchObject({ atributos: ["con"], competencias: ["salvacion:con"] });
    expect(faltantesDe({ ...p, rasgos: [...p.rasgos, ...r.rasgos] })).toEqual([]);
    const iniciado = [estilo, "Dote: Iniciado en la magia (del manual)"];
    expect(falta({ rasgos: iniciado })).toEqual([["iniciado", 1]]);
    expect(falta({ rasgos: [...iniciado, "Iniciado en la magia: mago"] })).toEqual([
      ["iniciado_trucos", 2],
      ["iniciado_conjuro", 1],
    ]);
  });
});
