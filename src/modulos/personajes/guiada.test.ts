import { describe, expect, it } from "vitest";
import { crearLlmFalso, ErrorLlm, type PeticionObjeto } from "@/modulos/ia";
import { borradorDesdeEleccion, charlarCreacion, type Eleccion } from "./guiada";

const nera: Eleccion = {
  nombre: "Nera",
  raza: "elfo",
  clase: "explorador",
  trasfondo: "Forastera",
  alineamiento: "Neutral buena",
  asignacion: { fue: 12, des: 15, con: 13, intel: 10, sab: 14, car: 8 },
  habilidades_clase: ["sigilo", "supervivencia", "naturaleza"],
  habilidades_trasfondo: ["atletismo", "perspicacia"],
  trucos: [],
  conjuros: [],
  trasfondo_manual: "forastero",
  elige_trasfondo: null,
  pericias: [],
  equipo_clase: [
    { opcion: "a", elegido: [] },
    { opcion: "a", elegido: [] },
    { opcion: "b", elegido: [] },
  ],
  equipo_trasfondo: ["Un mapa del bosque"],
  historia: "Creció en un bosque que ya no existe.",
};
const ilegal = { ...nera, habilidades_clase: ["sigilo"] };

describe("creación guiada", () => {
  it("mientras falta charlar, solo pregunta", async () => {
    const { llm } = crearLlmFalso([
      { objeto: { mensaje: "¿Te gusta pelear de cerca o de lejos?", personaje: null } },
    ]);
    const r = await charlarCreacion(llm, [{ rol: "jugador", texto: "Quiero ser una heroína" }]);
    expect(r).toMatchObject({
      mensaje: "¿Te gusta pelear de cerca o de lejos?",
      eleccion: null,
      borrador: null,
    });
  });

  it("una explicación larga del jugador entra, y la historia larga que sale de ella también", async () => {
    const larga = "Mi personaje creció en un faro, perdió a su hermana en una tormenta y la busca. ".repeat(
      20,
    );
    const { llm, peticiones } = crearLlmFalso([
      { objeto: { mensaje: "Te propongo a Nera", personaje: { ...nera, historia: larga.slice(0, 1400) } } },
    ]);
    const r = await charlarCreacion(llm, [{ rol: "jugador", texto: larga }]);
    expect(r.borrador?.historia).toHaveLength(1400);
    expect((peticiones[0] as PeticionObjeto<unknown>).maxTokens).toBe(4000);
  });

  it("si la ficha no es legal le pide que la corrija, y el motor calcula los números", async () => {
    const { llm, peticiones } = crearLlmFalso([
      { objeto: { mensaje: "Te propongo a Nera", personaje: ilegal } },
      { objeto: { mensaje: "Te propongo a Nera", personaje: nera } },
    ]);
    const r = await charlarCreacion(llm, [{ rol: "jugador", texto: "Una arquera del bosque" }]);
    expect((peticiones[0] as PeticionObjeto<unknown>).prompt).toContain("Jugador: Una arquera del bosque");
    expect((peticiones[1] as PeticionObjeto<unknown>).prompt).toMatch(/no es legal: Un explorador elige 3/);
    expect(r.usos).toHaveLength(2);
    expect(r.borrador).toMatchObject({
      nombre: "Nera",
      raza: "Elfo",
      nivel: 1,
      pvMax: 11,
      pvActual: 11,
      ca: 16,
      puesto: { armadura: "Cota de escamas", escudo: null },
      monedas: { oro: 10 },
      ataques: [
        "Espada corta (2): +5, 1d6+3 perforante",
        "Arco largo (20 flechas): +5, 1d8+3 perforante",
        "Bastón: +3, 1d6+1 contundente",
      ],
      equipo: [
        "Espada corta (2)",
        "Arco largo (20 flechas)",
        "Bastón",
        "Cota de escamas",
        "Paquete de explorador",
        "Trampa de caza",
        "Trofeo de un animal",
        "Ropa de viaje",
        "Un mapa del bosque",
      ],
    });
  });

  it("los conjuros tienen que ser del manual y de su clase", async () => {
    const mago: Eleccion = {
      ...nera,
      raza: "humano",
      clase: "mago",
      asignacion: { fue: 8, des: 14, con: 13, intel: 15, sab: 12, car: 10 },
      habilidades_clase: ["arcanos", "historia"],
      habilidades_trasfondo: ["sigilo", "perspicacia"],
      equipo_clase: [
        { opcion: "a", elegido: [] },
        { opcion: "b", elegido: [] },
        { opcion: "a", elegido: [] },
      ],
      trucos: ["saeta de fuego", "Luz", "Mano de mago"],
      conjuros: [
        "Proyectil mágico",
        "Escudo",
        "Dormir",
        "Armadura de mago",
        "Detectar magia",
        "Curar heridas",
      ],
    };
    const bien = { ...mago, conjuros: [...mago.conjuros.slice(0, 5), "Alarma"] };
    const { llm, peticiones } = crearLlmFalso([
      { objeto: { mensaje: "Te propongo a Nera", personaje: mago } },
      { objeto: { mensaje: "Te propongo a Nera", personaje: bien } },
    ]);
    const r = await charlarCreacion(llm, [{ rol: "jugador", texto: "Una maga" }]);
    expect((peticiones[0] as PeticionObjeto<unknown>).system).toContain("Proyectil mágico");
    expect((peticiones[1] as PeticionObjeto<unknown>).prompt).toMatch(
      /"Curar heridas" no es un conjuro de nivel 1 de mago\. Opciones: .*Proyectil mágico/,
    );
    expect(r.borrador?.conjuros).toEqual([
      "Saeta de fuego (truco)",
      "Luz (truco)",
      "Mano de mago (truco)",
      "Proyectil mágico",
      "Escudo",
      "Dormir",
      "Armadura de mago",
      "Detectar magia",
      "Alarma",
    ]);
  });

  it("lo que no es de un trasfondo (armas, armadura, magia) se saca aunque la IA lo ponga", () => {
    const equipo_trasfondo = [
      "Bastón de peregrino",
      "Escudo de armas de la familia",
      "Espada larga del abuelo",
      "Anillo que otorga invisibilidad",
      "Amuleto mágico",
      "Armadura de placas",
    ];
    expect(borradorDesdeEleccion({ ...nera, equipo_trasfondo }).equipo.slice(8)).toEqual([
      "Bastón de peregrino",
      "Escudo de armas de la familia",
    ]);
  });

  it("el monje pega con Destreza con el arma simple que elija", () => {
    const monje = borradorDesdeEleccion({
      ...nera,
      clase: "monje",
      habilidades_clase: ["sigilo", "acrobacias"],
      equipo_clase: [
        { opcion: "b", elegido: ["Hacha de mano"] },
        { opcion: "a", elegido: [] },
      ],
    });
    expect(monje.ataques[0]).toBe("Hacha de mano: +5, 1d6+3 cortante");
    expect(monje.ca).toBe(15); // 10 + Des 3 + Sab 2
  });

  it("si tampoco la corrige, avisa con un error claro", async () => {
    const { llm } = crearLlmFalso([
      { objeto: { mensaje: "a", personaje: ilegal } },
      { objeto: { mensaje: "b", personaje: ilegal } },
      { objeto: { mensaje: "c", personaje: ilegal } },
    ]);
    await expect(charlarCreacion(llm, [{ rol: "jugador", texto: "x" }])).rejects.toThrow(ErrorLlm);
  });
});
