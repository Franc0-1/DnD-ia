import { describe, expect, it } from "vitest";
import { crearLlmFalso, ErrorLlm, type PeticionObjeto } from "@/modulos/ia";
import { charlarCreacion, type Eleccion } from "./guiada";

const nera: Eleccion = {
  nombre: "Nera",
  raza: "elfo",
  clase: "explorador",
  trasfondo: "Forastera",
  alineamiento: "Neutral buena",
  asignacion: { fue: 12, des: 15, con: 13, intel: 10, sab: 14, car: 8 },
  habilidades_clase: ["sigilo", "supervivencia", "naturaleza"],
  habilidades_trasfondo: ["atletismo", "perspicacia"],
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
    });
  });

  it("si tampoco la corrige, avisa con un error claro", async () => {
    const { llm } = crearLlmFalso([
      { objeto: { mensaje: "a", personaje: ilegal } },
      { objeto: { mensaje: "b", personaje: ilegal } },
    ]);
    await expect(charlarCreacion(llm, [{ rol: "jugador", texto: "x" }])).rejects.toThrow(ErrorLlm);
  });
});
