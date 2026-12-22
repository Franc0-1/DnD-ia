import { describe, expect, it } from "vitest";
import { avanzar, costoDeVida, ErrorReglas, textoProyecto, type Proyecto } from "./index";

const malla: Proyecto = {
  tipo: "artesania",
  que: "Cota de malla",
  objeto: "armadura",
  total: 7500,
  hecho: 0,
};

describe("tiempo libre", () => {
  it("el costo de vida descuenta lo que cubre el trabajo", () => {
    expect(costoDeVida("modesto", 10)).toBe(1000);
    expect(costoDeVida("modesto", 10, 100)).toBe(0);
    // Fabricando, la vida cómoda sale a mitad de precio.
    expect(costoDeVida("comodo", 10, 100)).toBe(1000);
    expect(costoDeVida("pobre", 10, 400)).toBe(0);
  });

  it("fabricar avanza 5 po por día y por persona, sin pasarse", () => {
    const v = avanzar(malla, 5);
    expect(v).toMatchObject({ usados: 5, listo: false });
    expect(textoProyecto(v.proyecto)).toBe("Fabrica Cota de malla: 25 po de 75 po (faltan 10 días)");
    expect(avanzar(v.proyecto, 30, 2)).toMatchObject({ usados: 5, listo: true, proyecto: { hecho: 7500 } });
    expect(() => avanzar(malla, 0)).toThrow(ErrorReglas);
  });

  it("aprender lleva 250 días", () => {
    const enano: Proyecto = { tipo: "idioma", que: "Enano", total: 250, hecho: 240 };
    expect(avanzar(enano, 5)).toMatchObject({ usados: 5, listo: false });
    expect(avanzar(enano, 30)).toMatchObject({ usados: 10, listo: true });
    expect(textoProyecto(enano)).toBe("Aprende el idioma Enano: 240 de 250 días");
  });
});
