import { describe, expect, it } from "vitest";
import { bonoDeTirada, fichaDesdeFila } from "./hoja";

const atributos = { fue: 15, des: 15, con: 14, intel: 9, sab: 10, car: 12 };
const franco = fichaDesdeFila(1, atributos, [
  "salvacion:fue",
  "habilidad:atletismo",
  "habilidad:sigilo",
  "pericia:sigilo",
  "Espadas largas", // texto libre: se ignora
  "habilidad:inventada",
]);

describe("tiradas desde la hoja", () => {
  it("arma la ficha desde las competencias guardadas", () => {
    expect(franco.salvacionesCompetentes).toEqual(["fue"]);
    expect(franco.habilidadesCompetentes).toEqual(["atletismo", "sigilo"]);
    expect(franco.pericias).toEqual(["sigilo"]);
  });

  it("explica de dónde sale cada bono", () => {
    expect(bonoDeTirada(franco, { tipo: "habilidad", habilidad: "atletismo" })).toEqual({
      nombre: "Atletismo",
      atributo: "fue",
      bono: 4,
      desglose: "Fuerza +2 + competencia +2",
    });
    expect(bonoDeTirada(franco, { tipo: "habilidad", habilidad: "sigilo" })).toMatchObject({
      bono: 6,
      desglose: "Destreza +2 + pericia +4",
    });
    expect(bonoDeTirada(franco, { tipo: "habilidad", habilidad: "arcanos" })).toMatchObject({
      bono: -1,
      desglose: "Inteligencia -1",
    });
    expect(bonoDeTirada(franco, { tipo: "salvacion", atributo: "fue" })).toMatchObject({
      nombre: "Salvación de Fuerza",
      bono: 4,
    });
    expect(bonoDeTirada(franco, { tipo: "atributo", atributo: "fue" })).toMatchObject({
      nombre: "Fuerza",
      bono: 2,
    });
  });
});
