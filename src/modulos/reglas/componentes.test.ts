import { describe, expect, it } from "vitest";
import {
  ACEITE,
  ANTORCHAS,
  componenteDe,
  gastarUno,
  pesoDe,
  sirveDeComponente,
  UTILES_DE_SANADOR,
  valorEn,
} from "./index";

describe("lo que se gasta", () => {
  it("antorchas: primero las sueltas, después las del paquete, que se anotan aparte", () => {
    expect(gastarUno(["Antorchas (2)", "Paquete de explorador"], ANTORCHAS)).toEqual({
      equipo: ["Antorchas (1)", "Paquete de explorador"],
      quedan: 11,
    });
    expect(gastarUno(["Antorcha", "Soga"], ANTORCHAS)).toEqual({ equipo: ["Soga"], quedan: 0 });
    const abierto = gastarUno(["Paquete de explorador (raciones: 4)"], ANTORCHAS)!;
    expect(abierto).toEqual({
      equipo: ["Paquete de explorador (sin antorchas) (raciones: 4)", "Antorchas (9)"],
      quedan: 9,
    });
    expect(gastarUno(abierto.equipo, ANTORCHAS)!.equipo[1]).toBe("Antorchas (8)");
    expect(gastarUno(["Paquete de explorador (sin antorchas)"], ANTORCHAS)).toBeNull();
    // El peso no cambia por sacarlas del paquete: 59 = 49 + 10 antorchas.
    expect(pesoDe("Paquete de explorador (sin antorchas)")).toBe(pesoDe("Paquete de explorador")! - 10);
    expect(gastarUno(["Paquete de ladrón"], ACEITE)!.quedan).toBe(1);
  });

  it("útiles de sanador: diez usos", () => {
    const uno = gastarUno(["Útiles de sanador"], UTILES_DE_SANADOR)!;
    expect(uno).toEqual({ equipo: ["Útiles de sanador (9 usos)"], quedan: 9 });
    expect(gastarUno(["Útiles de sanador (1 usos)"], UTILES_DE_SANADOR)).toEqual({ equipo: [], quedan: 0 });
    expect(gastarUno(["Soga"], UTILES_DE_SANADOR)).toBeNull();
  });
});

describe("componentes con precio", () => {
  it("sirve el material que vale lo que pide", () => {
    const k = componenteDe("Revivir")!;
    expect(k).toMatchObject({ po: 300, seGasta: true });
    expect(sirveDeComponente(k, "Diamante (300 po)")).toBe(true);
    expect(sirveDeComponente(k, "Diamante de 50 po")).toBe(false);
    expect(sirveDeComponente(k, "Diamantes")).toBe(true);
    expect(sirveDeComponente(k, "Rubí (500 po)")).toBe(false);
    expect(valorEn("Diamante de 1.000 po")).toBe(1000);
    expect(componenteDe("Bola de fuego")).toBeNull();
  });
});
