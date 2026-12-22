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

  it("Mente escurridiza y Alma de diamante suman competencia en salvaciones", () => {
    const de = (clase: string, nivel: number) =>
      fichaDesdeFila(nivel, franco.atributos, ["salvacion:des"], {}, { clase, nivel, subclase: null })
        .salvacionesCompetentes;
    expect(de("pícaro", 14)).toEqual(["des"]);
    expect(de("pícaro", 15)).toEqual(["des", "sab"]);
    expect(de("monje", 14)).toHaveLength(6);
  });

  it("explica de dónde sale cada bono", () => {
    expect(bonoDeTirada(franco, { tipo: "habilidad", habilidad: "atletismo" })).toMatchObject({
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
