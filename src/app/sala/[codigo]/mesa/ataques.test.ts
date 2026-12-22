import { describe, expect, it } from "vitest";
import { leerAtaque } from "./ataques";

describe("leerAtaque", () => {
  it("separa nombre, ataque, daño y alcance", () => {
    expect(leerAtaque("Estoque: +5, 1d8+3 perforante")).toEqual({
      nombre: "Estoque",
      tipo: "Cuerpo a cuerpo",
      ataque: "+5",
      danio: "1d8+3 perforante",
      alcance: "5 pies",
      queHace: "Hace de 4 a 11 de daño. Pega de cerca: tenés que estar al lado del enemigo.",
    });
    expect(leerAtaque("Ballesta ligera (20 virotes): +4, 1d8+2 perforante")).toMatchObject({
      tipo: "Distancia",
      alcance: "80/320 pies",
    });
    expect(leerAtaque("Alabarda: -1, 1d10 cortante")).toMatchObject({ ataque: "-1", alcance: "10 pies" });
  });

  it("lo que no tiene esa forma queda como texto", () => {
    expect(leerAtaque("Ataque furtivo 1d6 una vez por turno")).toBeNull();
  });
});
