import { describe, expect, it } from "vitest";
import { reconocerArma } from "./armas";
import { crearNivel1, PERICIA_LADRON, type EleccionNivel1 } from "./creacion";
import {
  EQUIPO_DE_CLASE,
  equipoInicial,
  LISTAS,
  TRASFONDOS,
  type EleccionEquipo,
  type Trasfondo,
} from "./equipo-inicial";
import type { Clase } from "./clases";

const op = (opcion: "a" | "b" | "c", ...elegido: string[]): EleccionEquipo => ({ opcion, elegido });
const exploradora: EleccionNivel1 = {
  raza: "elfo",
  clase: "explorador",
  asignacion: { fue: 12, des: 15, con: 13, intel: 10, sab: 14, car: 8 },
  habilidadesClase: ["sigilo", "supervivencia", "naturaleza"],
  habilidadesTrasfondo: ["atletismo", "perspicacia"],
  trasfondo: "forastero",
  eligeTrasfondo: null,
  equipoClase: [op("a"), op("a"), op("b")],
  pericias: [],
};

describe("crear un personaje de nivel 1", () => {
  it("suma los bonos de raza y calcula PV, CA, velocidad y competencias", () => {
    expect(crearNivel1(exploradora)).toEqual({
      atributos: { fue: 12, des: 17, con: 13, intel: 11, sab: 14, car: 8 },
      pvMax: 11, // d10 + Con +1
      ca: 16, // cota de escamas 14 + Des (máx. 2)
      velocidad: 30,
      equipo: [
        "Espada corta (2)",
        "Arco largo (20 flechas)",
        "Bastón",
        "Cota de escamas",
        "Paquete de explorador",
        "Trampa de caza",
        "Trofeo de un animal",
        "Ropa de viaje",
      ],
      oro: 10,
      puesto: { armadura: "Cota de escamas", escudo: null },
      rasgos: [],
      conjuros: [],
      competencias: [
        "salvacion:fue",
        "salvacion:des",
        "habilidad:sigilo",
        "habilidad:supervivencia",
        "habilidad:naturaleza",
        "habilidad:percepcion", // la da la raza
        "habilidad:atletismo",
        "habilidad:perspicacia",
      ],
    });
  });

  it("bárbaro sin armadura suma Constitución; guerrero con cota de malla y escudo", () => {
    const barbaro = crearNivel1({
      ...exploradora,
      equipoClase: [op("b", "espadón"), op("a")],
      raza: "semiorco",
      clase: "barbaro",
      asignacion: { fue: 15, des: 13, con: 14, intel: 8, sab: 12, car: 10 },
      habilidadesClase: ["atletismo", "supervivencia"],
      habilidadesTrasfondo: ["percepcion", "trato_animales"],
    });
    expect(barbaro.ca).toBe(10 + 1 + 2); // Des 13, Con 14+1
    expect(barbaro.pvMax).toBe(12 + 2);
    const guerrero = crearNivel1({
      ...exploradora,
      raza: "humano",
      clase: "guerrero",
      habilidadesClase: ["atletismo", "historia"],
      habilidadesTrasfondo: ["sigilo", "medicina"],
      equipoClase: [op("a"), op("a", "Espada larga"), op("b"), op("a")],
    });
    expect(guerrero.ca).toBe(18);
    expect(guerrero.atributos.car).toBe(9);
  });

  it("los lanzadores eligen sus trucos y conjuros; el clérigo prepara Sabiduría + 1", () => {
    const clerigo = {
      ...exploradora,
      raza: "enano" as const,
      clase: "clerigo" as const,
      habilidadesClase: ["medicina", "religion"],
      habilidadesTrasfondo: ["sigilo", "historia"],
      equipoClase: [op("a"), op("a"), op("a"), op("a")],
    };
    // Sab 14 + 1 del enano = 15: modificador +2, prepara 3.
    const conMagia = crearNivel1({
      ...clerigo,
      trucos: ["Luz", "Llama sagrada", "Taumaturgia"],
      conjuros: ["Curar heridas", "Bendición", "Escudo de fe"],
    });
    expect(conMagia.conjuros).toEqual([
      "Luz (truco)",
      "Llama sagrada (truco)",
      "Taumaturgia (truco)",
      "Curar heridas",
      "Bendición",
      "Escudo de fe",
    ]);
    expect(() => crearNivel1({ ...clerigo, trucos: ["Luz"], conjuros: [] })).toThrow(/3 trucos y 3 conjuros/);
    expect(() => crearNivel1({ ...exploradora, trucos: ["Luz"] })).toThrow(/no lanza conjuros/);
  });

  it("todas las opciones de cada clase y cada trasfondo del manual dan un equipo legal", () => {
    for (const clase of Object.keys(EQUIPO_DE_CLASE) as Clase[])
      for (const [i, fila] of EQUIPO_DE_CLASE[clase].opciones.entries())
        for (const [j, o] of fila.entries()) {
          const r = equipoInicial({
            clase,
            trasfondo: "noble",
            eligeTrasfondo: null,
            equipoClase: EQUIPO_DE_CLASE[clase].opciones.map((f, k) => {
              const cual = k === i ? o : f[0]!;
              return {
                opcion: (["a", "b", "c"] as const)[k === i ? j : 0]!,
                elegido: cual.elige ? LISTAS[cual.elige].de.slice(0, cual.cuantos) : [],
              };
            }),
            sabe: () => true,
          });
          for (const cosa of o.da) expect(r.equipo.join()).toContain(cosa.replace(/ \(\d+\)$/, ""));
          expect(
            r.equipo.some((x) => reconocerArma(x)),
            clase,
          ).toBe(true);
        }
    for (const [k, t] of Object.entries(TRASFONDOS)) {
      const de = "elige" in t ? LISTAS[t.elige].de[0]! : null;
      const r = crearNivel1({ ...exploradora, trasfondo: k as Trasfondo, eligeTrasfondo: de });
      expect(r.oro).toBe(t.oro);
      expect(r.equipo).toEqual(expect.arrayContaining([...t.equipo, ...(de ? [de] : [])]));
    }
  });

  it("el equipo que no se puede elegir se rechaza diciendo las opciones", () => {
    const con = (equipoClase: EleccionEquipo[], mas: Partial<EleccionNivel1> = {}) =>
      crearNivel1({ ...exploradora, ...mas, equipoClase });
    expect(() => con([op("a")])).toThrow(/3 elecciones de equipo.*1\) a: Cota de escamas/);
    expect(() => con([op("c"), op("a"), op("a")])).toThrow(/no hay opción c/);
    expect(() => con([op("a"), op("b", "Daga"), op("a")])).toThrow(
      /falta elegir 2 arma simple cuerpo a cuerpo/,
    );
    expect(() => con([op("a"), op("b", "Daga", "Espada larga"), op("a")])).toThrow(/falta elegir 2/);
    // Dos iguales se juntan, y pegan con lo suyo.
    expect(con([op("b"), op("b", "daga", "Dagas"), op("a")]).equipo[0]).toBe("Daga (2)");
    expect(() => crearNivel1({ ...exploradora, trasfondo: "soldado" })).toThrow(/1 juego\. Opciones: Dados/);

    const guerrero: Partial<EleccionNivel1> = {
      clase: "guerrero",
      habilidadesClase: ["historia", "intimidacion"],
    };
    const armado = (...x: EleccionEquipo[]) => con([op("b"), ...x, op("a"), op("b")], guerrero);
    expect(() => armado(op("a", "Espadón"))).toThrow(/usa las dos manos/);
    // De cuero y sin escudo: 11 + Des 3.
    expect(armado(op("b", "Espadón", "Alabarda")).ca).toBe(14);

    const clerigo: Partial<EleccionNivel1> = {
      clase: "clerigo",
      habilidadesClase: ["medicina", "religion"],
      trucos: ["a", "b", "c"],
      conjuros: ["d", "e", "f"],
    };
    const resto = [op("a"), op("a")];
    const suya = (arma: "a" | "b", armadura: "a" | "b" | "c", raza: "elfo" | "enano") =>
      con([op(arma), op(armadura), ...resto], {
        ...clerigo,

        raza,
      });
    expect(() => suya("b", "a", "elfo")).toThrow(/Martillo de guerra es solo para quien sabe/);
    expect(suya("b", "a", "enano").equipo[0]).toBe("Martillo de guerra");
    expect(() => suya("a", "c", "enano")).toThrow(/Cota de malla es solo para quien sabe/);
  });

  it("el pícaro elige dos pericias entre lo suyo o las herramientas de ladrón; los demás, ninguna", () => {
    const picaro: EleccionNivel1 = {
      ...exploradora,
      clase: "picaro",
      habilidadesClase: ["sigilo", "acrobacias", "engano", "investigacion"],
      equipoClase: [op("a"), op("a"), op("a")],
      pericias: ["sigilo", "herramientas_ladron"],
    };
    const p = crearNivel1(picaro);
    expect(p.competencias.filter((c) => c.startsWith("pericia:"))).toEqual(["pericia:sigilo"]);
    expect(p.rasgos).toEqual([PERICIA_LADRON]);
    expect(crearNivel1({ ...picaro, pericias: ["sigilo", "atletismo"] }).rasgos).toEqual([]);
    for (const pericias of [[], ["sigilo"], ["sigilo", "sigilo"], ["sigilo", "arcanos"]])
      expect(() => crearNivel1({ ...picaro, pericias })).toThrow(
        /2 pericias distintas entre sus habilidades/,
      );
    expect(() => crearNivel1({ ...exploradora, pericias: ["sigilo", "atletismo"] })).toThrow(/van vacías/);
  });

  it("rechaza lo que no es legal, explicando qué corregir", () => {
    expect(() => crearNivel1({ ...exploradora, asignacion: { ...exploradora.asignacion, car: 15 } })).toThrow(
      /matriz estándar/,
    );
    expect(() =>
      crearNivel1({ ...exploradora, habilidadesClase: ["sigilo", "arcanos", "naturaleza"] }),
    ).toThrow(/elige 3 habilidades distintas de: Trato con animales/);
    expect(() => crearNivel1({ ...exploradora, habilidadesTrasfondo: ["sigilo", "historia"] })).toThrow(
      /no tenga ya/,
    );
    expect(() => crearNivel1({ ...exploradora, habilidadesTrasfondo: ["percepcion", "historia"] })).toThrow(
      /no tenga ya/,
    );
  });
});
