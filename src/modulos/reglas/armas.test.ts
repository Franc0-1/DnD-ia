import { describe, expect, it } from "vitest";
import { leerLineaDeAtaque, queHaceArma, reconocerArma } from "./armas";

describe("armas del manual", () => {
  it("reconoce la más específica, en castellano o inglés", () => {
    const nombre = (t: string) => reconocerArma(t)?.nombre ?? null;
    expect(nombre("Ballesta de mano")).toBe("Ballesta de mano");
    expect(nombre("Gran hacha")).toBe("Gran hacha");
    expect(nombre("4 jabalinas")).toBe("Jabalina");
    expect(nombre("Longsword")).toBe("Espada larga");
    expect(nombre("Lanza de caballería")).toBe("Lanza de caballería");
    expect(nombre("Rayo láser")).toBeNull();
  });

  it("explica en criollo y lee la línea de la hoja", () => {
    expect(queHaceArma(reconocerArma("Espada larga")!)).toMatch(/de cerca.*dos manos hace 1d10/);
    expect(queHaceArma(reconocerArma("Arco corto")!)).toMatch(/80 pies.*320 con desventaja/);
    expect(leerLineaDeAtaque("Estoque: +5, 1d8 + 3 perforante")).toEqual({
      nombre: "Estoque",
      bono: 5,
      danio: "1d8+3",
      tipo: "perforante",
    });
    expect(leerLineaDeAtaque("Ataque furtivo 1d6")).toBeNull();
  });
});
