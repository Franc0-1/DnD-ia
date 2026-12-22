import { describe, expect, it } from "vitest";
import { mejoraEnNivel, queTraeElNivel, subirNivel, xpParaNivel } from "./nivel";
import { esSubclaseSrd } from "./progresion";

const atributos = { fue: 16, des: 12, con: 13, intel: 10, sab: 10, car: 8 };
const lia = {
  clase: "Guerrero",
  nivel: 1,
  xp: 300,
  subclase: "Campeón",
  atributos,
  estado: { competencias: [], rasgos: [], trucos: [] },
};
const max = () => 0.999;

describe("subir de nivel", () => {
  it("con la XP justa sube uno: promedio del dado de golpe más la Constitución", () => {
    expect(xpParaNivel(2)).toBe(300);
    const r = subirNivel(lia, { pv: "promedio" }, max);
    expect(r).toMatchObject({ nivel: 2, caras: 10, pvGanados: 7, competencia: 2, tirado: undefined });
    expect(subirNivel(lia, { pv: "tirar" }, max)).toMatchObject({ tirado: 10, pvGanados: 11 });
    // Con Constitución muy baja, cada nivel da al menos 1 PV.
    const debil = { ...lia, atributos: { ...atributos, con: 1 } };
    expect(subirNivel(debil, { pv: "tirar" }, () => 0).pvGanados).toBe(1);
  });

  it("sin XP suficiente, o en el máximo, no sube", () => {
    expect(() => subirNivel({ ...lia, xp: 299 }, { pv: "promedio" }, max)).toThrow(
      "necesita 300 XP y tiene 299",
    );
    expect(() => subirNivel({ ...lia, nivel: 20, xp: 999999 }, { pv: "promedio" }, max)).toThrow(/máximo/);
  });

  it("en el nivel 4 mejora atributos; si sube la Constitución, los niveles de antes ganan PV", () => {
    expect([4, 6, 10].map((n) => mejoraEnNivel("guerrero", n))).toEqual([true, true, false]);
    expect(mejoraEnNivel("Pícaro", 10)).toBe(true);
    const nivel3 = { ...lia, nivel: 3, xp: 2700 };
    expect(() => subirNivel(nivel3, { pv: "promedio" }, max)).toThrow(/elegí cuáles/);
    expect(() =>
      subirNivel(lia, { pv: "promedio", mejora: { tipo: "dos_a_uno", atributo: "fue" } }, max),
    ).toThrow(/no se mejoran/);
    const r = subirNivel(
      nivel3,
      { pv: "promedio", mejora: { tipo: "uno_a_dos", atributos: ["con", "des"] } },
      max,
    );
    // Con 13 → 14: el modificador pasa de +1 a +2. Nivel 4: 6 + 2 = 8, más 1 por cada uno de los 3 de antes.
    expect(r.atributos).toMatchObject({ con: 14, des: 13 });
    expect(r.pvGanados).toBe(11);
    expect(r.competencia).toBe(2);
    expect(() =>
      subirNivel(nivel3, { pv: "promedio", mejora: { tipo: "uno_a_dos", atributos: ["con", "con"] } }, max),
    ).toThrow(/distintos/);
    const fuerte = { ...nivel3, atributos: { ...atributos, fue: 19 } };
    expect(() =>
      subirNivel(fuerte, { pv: "promedio", mejora: { tipo: "dos_a_uno", atributo: "fue" } }, max),
    ).toThrow(/pasar de 20/);
  });

  it("cada nivel suma los rasgos de su clase y, si la tiene, de su subclase del SRD", () => {
    expect(subirNivel({ ...lia, nivel: 4, xp: 6500 }, { pv: "promedio" }, max).rasgos).toEqual([
      "Ataque extra: atacás dos veces con la acción Atacar",
    ]);
    expect(subirNivel({ ...lia, nivel: 6, xp: 34000 }, { pv: "promedio" }, max).rasgos).toEqual([
      "Atleta extraordinario: sumás media competencia a Fuerza, Destreza y Constitución y saltás más",
    ]);
    // Las demás del Manual, igual.
    expect(
      subirNivel(
        { ...lia, nivel: 6, xp: 34000, subclase: "Maestro de batalla" },
        { pv: "promedio", elecciones: { maniobra: ["Parada", "Alentar"] } },
        max,
      ).rasgos,
    ).toEqual([
      "Superioridad en combate: cinco dados",
      "Conocé a tu enemigo: mirándolo un minuto sabés si te gana en algo",
      expect.stringMatching(/^Maniobra: Parada/),
      expect.stringMatching(/^Maniobra: Alentar/),
    ]);
    expect(esSubclaseSrd("hechicero", "Draconic Bloodline")).toBe(true);
  });

  it("al llegar al nivel de la subclase la elige: cada una trae sus rasgos", () => {
    const guerrero2 = { ...lia, nivel: 2, xp: 900, subclase: null };
    expect(() => subirNivel(guerrero2, { pv: "promedio" }, max)).toThrow(/Elegí tu subclase/);
    const srd = subirNivel(guerrero2, { pv: "promedio", subclase: "Campeón" }, max);
    expect(srd.subclase).toBe("Campeón");
    expect(srd.rasgos).toEqual(["Crítico mejorado: hacés crítico con 19 o 20"]);
    const propia = subirNivel(guerrero2, { pv: "promedio", subclase: "Caballero arcano" }, max);
    expect(propia.subclase).toBe("Caballero arcano");
    expect(propia.rasgos.join()).toContain("Vínculo con el arma");
    expect(() => subirNivel(lia, { pv: "promedio", subclase: "Campeón" }, max)).toThrow(
      /no se elige subclase/,
    );
  });

  it("en vez de mejorar atributos puede tomar una dote: Apresador pide Fuerza 13", () => {
    const nivel3 = { ...lia, nivel: 3, xp: 2700 };
    const conDote = subirNivel(nivel3, { pv: "promedio", mejora: { tipo: "dote", dote: "apresador" } }, max);
    expect(conDote.rasgos).toContain(
      "Dote: Apresador: ventaja para atacar a quien tenés agarrado, y lo podés inmovilizar",
    );
    expect(conDote.atributos).toEqual(atributos);
    const debilucho = { ...nivel3, atributos: { ...atributos, fue: 10 } };
    expect(() =>
      subirNivel(debilucho, { pv: "promedio", mejora: { tipo: "dote", dote: "Apresador" } }, max),
    ).toThrow(/Fuerza 13/);
    expect(
      subirNivel(debilucho, { pv: "promedio", mejora: { tipo: "dote", dote: "Alerta" } }, max).rasgos,
    ).toContain("Dote: Alerta (del manual)");
    const dote = (d: string) =>
      subirNivel(debilucho, { pv: "promedio", mejora: { tipo: "dote", dote: d } }, max);
    expect(() => dote("Visión láser")).toThrow(/lista del manual/);
    expect(() => dote("Conjurador de guerra")).toThrow(/lanza conjuros/);
    expect(() =>
      subirNivel(
        { ...lia, nivel: 2, xp: 900, subclase: null },
        { pv: "promedio", subclase: "Semidiós" },
        max,
      ),
    ).toThrow(/lista del manual/);
  });

  it("los lanzadores suman trucos y conjuros según su clase; los que preparan no aprenden", () => {
    const traer = (clase: string, nivel: number, sab = 10) =>
      queTraeElNivel({
        clase,
        nivel,
        subclase: "x",
        atributos: { ...atributos, sab, car: 14 },
        estado: lia.estado,
      }).magia;
    expect(traer("mago", 1)).toEqual({
      trucos: 0,
      conjuros: 2,
      nivelMaximo: 1,
      deCualquierClase: false,
      arcano: null,
      preparados: 2, // Inteligencia 10 + nivel 2
    });
    expect(traer("mago", 3)).toMatchObject({ trucos: 1, conjuros: 2, nivelMaximo: 2 });
    expect(traer("bardo", 9)).toMatchObject({ conjuros: 2, nivelMaximo: 5, deCualquierClase: true });
    expect(traer("hechicero", 11)).toMatchObject({ conjuros: 0 }); // en el 12 no aprende ninguno
    // Clérigo con Sabiduría 16 (+3) en el nivel 3: prepara 6 de toda su lista, no aprende.
    expect(traer("clerigo", 2, 16)).toMatchObject({ conjuros: 0, preparados: 6, nivelMaximo: 2 });
    expect(traer("paladin", 1)).toMatchObject({ conjuros: 0, preparados: 3, nivelMaximo: 1 }); // Carisma +2 + 1
    expect(traer("guerrero", 4)).toMatchObject({ trucos: 0, conjuros: 0, nivelMaximo: 0, preparados: null });
    expect(traer("brujo", 10)).toMatchObject({ arcano: 6, nivelMaximo: 5 }); // Arcano místico en el 11
    const mago = { ...lia, clase: "mago", subclase: "Escuela de Evocación" };
    expect(() => subirNivel(mago, { pv: "promedio", conjuros: ["Escudo"] }, max)).toThrow(
      "suma 0 trucos y 2 conjuros nuevos",
    );
    const brujo = { ...lia, clase: "brujo", subclase: "El Infernal", nivel: 10, xp: 85000 };
    expect(() => subirNivel(brujo, { pv: "promedio" }, max)).toThrow(/nivel 6 de tu Arcano místico/);
    expect(
      subirNivel(brujo, { pv: "promedio", arcano: "Círculo de muerte", conjuros: ["X"] }, max).arcano,
    ).toBe("Círculo de muerte");
  });

  it("los rasgos con elecciones piden elegir entre opciones con sus requisitos", () => {
    const brujo = { ...lia, clase: "brujo", subclase: "El Infernal" };
    const [inv] = queTraeElNivel(brujo).elecciones;
    expect(inv).toMatchObject({ id: "invocacion", cuantos: 2 });
    const nombres = inv!.opciones.map((o) => o.nombre);
    expect(nombres).toContain("Vista del diablo");
    expect(nombres).not.toContain("Estallido agonizante"); // pide saber Estallido arcano
    expect(nombres).not.toContain("Lodazal mental"); // pide nivel 5
    expect(nombres).not.toContain("Libro de secretos antiguos"); // pide el Pacto del tomo
    const conEstallido = { ...brujo, estado: { ...brujo.estado, trucos: ["Estallido arcano"] } };
    expect(queTraeElNivel(conEstallido).elecciones[0]!.opciones.map((o) => o.nombre)).toContain(
      "Estallido agonizante",
    );
    expect(() =>
      subirNivel(brujo, { pv: "promedio", elecciones: { invocacion: ["Vista del diablo"] } }, max),
    ).toThrow("Invocaciones sobrenaturales: elegí 2.");
    const r = subirNivel(
      brujo,
      {
        pv: "promedio",
        conjuros: ["X"],
        elecciones: { invocacion: ["Vista del diablo", "Influencia seductora"] },
      },
      max,
    );
    expect(r.rasgos).toContain(
      "Invocación: Vista del diablo (ves en la oscuridad, incluso mágica, a 120 pies)",
    );
    expect(r.competencias).toEqual(["habilidad:engano", "habilidad:persuasion"]);

    // Bardo que llega al 3 y elige el Colegio del Conocimiento: pericia en dos que sabe y tres habilidades nuevas.
    const bardo = {
      ...lia,
      clase: "bardo",
      nivel: 2,
      xp: 900,
      subclase: null,
      estado: { competencias: ["habilidad:sigilo", "habilidad:historia"], rasgos: [], trucos: [] },
    };
    const t = queTraeElNivel(bardo);
    expect(t.elecciones[0]!.opciones.map((o) => o.valor)).toEqual(["historia", "sigilo"]);
    expect(t.subclases![0]!.elecciones).toMatchObject([{ id: "competencias_saber", cuantos: 3 }]);
    const b = subirNivel(
      bardo,
      {
        pv: "promedio",
        subclase: "Colegio del Conocimiento",
        conjuros: ["Dormir"],
        elecciones: {
          pericia: ["sigilo", "historia"],
          competencias_saber: ["arcanos", "medicina", "religion"],
        },
      },
      max,
    );
    expect(b.competencias).toEqual([
      "pericia:sigilo",
      "pericia:historia",
      "habilidad:arcanos",
      "habilidad:medicina",
      "habilidad:religion",
    ]);
    // Con una subclase propia no se eligen las competencias del Conocimiento.
    expect(
      () =>
        subirNivel(
          bardo,
          {
            pv: "promedio",
            subclase: "Colegio del Valor",
            conjuros: ["Dormir"],
            elecciones: {
              pericia: ["sigilo", "historia"],
              competencias_saber: ["arcanos", "medicina", "religion"],
            },
          },
          max,
        ).competencias,
    ).not.toThrow();
  });

  it("lo que suma por nivel: enano, dracónico y Vigoroso en los PV; monje y bárbaro en la velocidad", () => {
    expect(subirNivel({ ...lia, raza: "Enano" }, { pv: "promedio" }, max).pvGanados).toBe(8);
    const vigoroso = subirNivel(
      { ...lia, nivel: 3, xp: 2700 },
      { pv: "promedio", mejora: { tipo: "dote", dote: "Vigoroso" } },
      max,
    );
    // 7 del nivel y 2 por cada uno de los 4.
    expect(vigoroso.pvGanados).toBe(15);
    expect(subirNivel({ ...lia, clase: "monje" }, { pv: "promedio" }, max).piesGanados).toBe(10);
    expect(
      subirNivel(
        { ...lia, clase: "bárbaro", subclase: "Berserker", nivel: 4, xp: 6500 },
        { pv: "promedio" },
        max,
      ).piesGanados,
    ).toBe(10);
  });
});
