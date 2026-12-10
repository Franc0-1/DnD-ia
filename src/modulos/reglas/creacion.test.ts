import { describe, expect, it } from "vitest";
import { crearNivel1, type EleccionNivel1 } from "./creacion";

const exploradora: EleccionNivel1 = {
  raza: "elfo",
  clase: "explorador",
  asignacion: { fue: 12, des: 15, con: 13, intel: 10, sab: 14, car: 8 },
  habilidadesClase: ["sigilo", "supervivencia", "naturaleza"],
  habilidadesTrasfondo: ["atletismo", "perspicacia"],
};

describe("crear un personaje de nivel 1", () => {
  it("suma los bonos de raza y calcula PV, CA, velocidad y competencias", () => {
    expect(crearNivel1(exploradora)).toEqual({
      atributos: { fue: 12, des: 17, con: 13, intel: 11, sab: 14, car: 8 },
      pvMax: 11, // d10 + Con +1
      ca: 16, // cota de escamas 14 + Des (máx. 2)
      velocidad: 30,
      equipo: ["Espada corta (2)", "Arco largo (20 flechas)", "Cota de escamas", "Paquete de explorador"],
      ataques: ["Espada corta (2): +5, 1d6+3 perforante", "Arco largo (20 flechas): +5, 1d8+3 perforante"],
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
