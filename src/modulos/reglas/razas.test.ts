import { describe, expect, it } from "vitest";
import { visionDeRaza } from "./luz";
import { esMediano, esSemiorco, leerRasgos, rasgosDe, rasgosDeRaza, resistenciasDeRaza } from "./razas";

describe("rasgos de la raza y de la hoja", () => {
  it("reconoce la raza escrita de cualquier forma, sin confundir semielfo con elfo", () => {
    expect(rasgosDeRaza("Semielfo").join()).toMatch(/Versátil con habilidades/);
    expect(rasgosDeRaza("Alto elfo").join()).toMatch(/Trance/);
    expect(rasgosDeRaza("Enano de las colinas").join()).toMatch(/veneno/);
    expect(rasgosDeRaza("Dracónido").join()).toMatch(/Aliento/);
    expect(rasgosDeRaza("Pez")).toEqual([]);
  });
  it("junta el título suelto con su línea y no repite lo que la hoja ya dice", () => {
    expect(leerRasgos(["Idiomas:", "Élfico, Común", "Trance", "Furia: pegás más"])).toEqual([
      { nombre: "Idiomas", queHace: "Élfico, Común" },
      { nombre: "Trance", queHace: "" },
      { nombre: "Furia", queHace: "pegás más" },
    ]);
    const r = rasgosDe({
      raza: "Elfo",
      clase: "barbaro",
      subclase: null,
      nivel: 1,
      rasgos: ["Vision en la oscuridad", "Furia: 4 usos"],
    });
    expect(r.filter((x) => x.nombre === "Furia")).toEqual([
      { nombre: "Furia", queHace: "4 usos", de: "hoja" },
    ]);
    expect(r.filter((x) => /^Visi/.test(x.nombre))).toHaveLength(1);
  });

  it("lo que cambia los números: resistencias, el linaje del dracónido y los nombres", () => {
    expect(resistenciasDeRaza({ raza: "Enano de las montañas" })).toEqual(["veneno"]);
    expect(resistenciasDeRaza({ raza: "Tiflin" })).toEqual(["fuego"]);
    expect(resistenciasDeRaza({ raza: "Dracónido", rasgos: ["Linaje dracónico: plata"] })).toEqual(["frio"]);
    expect(resistenciasDeRaza({ raza: "Humano", rasgos: ["Linaje dracónico: plata"] })).toEqual([]);
    expect([esMediano("Mediano piesligeros"), esMediano("Humano"), esSemiorco("Semiorco")]).toEqual([
      true,
      false,
      true,
    ]);
    expect([visionDeRaza("Drow"), visionDeRaza("Elfo"), visionDeRaza("Humano")]).toEqual([120, 60, 0]);
  });
});
