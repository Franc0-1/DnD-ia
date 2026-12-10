import { describe, expect, it } from "vitest";
import { ErrorReglas } from "./azar";
import { enCobre, pagarMonedas, pcDeOro, sumarMonedas, textoMonedas, textoPrecio } from "./monedas";

const bolsa = { cobre: 3, plata: 2, electro: 1, oro: 15, platino: 1 };

describe("monedas", () => {
  it("cuenta todo en cobre y lo muestra con siglas", () => {
    expect(enCobre(bolsa)).toBe(3 + 20 + 50 + 1500 + 1000);
    expect(textoMonedas(bolsa)).toBe("1 ppt, 15 po, 1 pe, 2 pp, 3 pc");
    expect(textoPrecio(pcDeOro(2.5))).toBe("2 po, 5 pp");
    expect(textoMonedas({ cobre: 0, plata: 0, electro: 0, oro: 0, platino: 0 })).toBe("sin monedas");
  });

  it("paga dando cambio, conserva el platino que alcanza y no deja pagar de más", () => {
    const quedan = pagarMonedas(bolsa, pcDeOro(5.5));
    expect(enCobre(quedan)).toBe(enCobre(bolsa) - 550);
    expect(quedan).toEqual({ cobre: 3, plata: 2, electro: 0, oro: 10, platino: 1 });
    expect(pagarMonedas(bolsa, pcDeOro(20)).platino).toBe(0);
    expect(() => pagarMonedas(bolsa, pcDeOro(26))).toThrow(ErrorReglas);
  });

  it("suma como oro, plata y cobre", () => {
    expect(sumarMonedas(bolsa, 1234)).toEqual({ cobre: 7, plata: 5, electro: 1, oro: 27, platino: 1 });
  });
});
