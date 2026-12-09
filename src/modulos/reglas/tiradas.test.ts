import { describe, expect, it } from "vitest";
import { d20s } from "./azar-de-prueba";
import { resolverAtaque, resolverPrueba, resolverSalvacion, tirarDanio } from "./index";

describe("resolverAtaque", () => {
  it("impacta si el total iguala o supera la CA", () => {
    expect(resolverAtaque({ bonoAtaque: 5, ca: 15, rng: d20s(10) }).impacta).toBe(true);
    expect(resolverAtaque({ bonoAtaque: 5, ca: 16, rng: d20s(10) }).impacta).toBe(false);
  });

  it("el 20 natural impacta y es crítico aunque la CA sea imposible", () => {
    expect(resolverAtaque({ bonoAtaque: 0, ca: 30, rng: d20s(20) })).toMatchObject({
      impacta: true,
      critico: true,
    });
  });

  it("el 1 natural falla aunque el bono sobre", () => {
    expect(resolverAtaque({ bonoAtaque: 30, ca: 5, rng: d20s(1) }).impacta).toBe(false);
  });

  it("con ventaja usa el mejor de dos y con desventaja el peor", () => {
    expect(resolverAtaque({ bonoAtaque: 0, ca: 15, rng: d20s(3, 18), modo: "ventaja" }).impacta).toBe(true);
    expect(resolverAtaque({ bonoAtaque: 0, ca: 15, rng: d20s(3, 18), modo: "desventaja" }).impacta).toBe(
      false,
    );
  });

  it("crítico automático solo si impacta", () => {
    const a = (ca: number) => resolverAtaque({ bonoAtaque: 5, ca, rng: d20s(10), criticoAutomatico: true });
    expect(a(12).critico).toBe(true);
    expect(a(25).critico).toBe(false);
  });
});

describe("resolverPrueba", () => {
  it("en pruebas el 20 y el 1 no son automáticos", () => {
    expect(resolverPrueba({ bono: 0, cd: 25, rng: d20s(20) }).exito).toBe(false);
    expect(resolverPrueba({ bono: 15, cd: 15, rng: d20s(1) }).exito).toBe(true);
  });

  it("envenenado tira con desventaja", () => {
    const r = resolverPrueba({ bono: 0, cd: 15, rng: d20s(18, 4), condiciones: ["envenenado"] });
    expect(r.tirada.natural).toBe(4);
    expect(r.exito).toBe(false);
  });
});

describe("resolverSalvacion", () => {
  it("aturdido falla sola la de Destreza, sin tirar", () => {
    expect(
      resolverSalvacion({ bono: 10, cd: 5, atributo: "des", condiciones: ["aturdido"], rng: d20s(20) }),
    ).toEqual({
      tirada: null,
      exito: false,
      automatica: true,
    });
  });

  it("restringido tira la de Destreza con desventaja", () => {
    const r = resolverSalvacion({
      bono: 0,
      cd: 10,
      atributo: "des",
      condiciones: ["restringido"],
      rng: d20s(15, 6),
    });
    expect(r).toMatchObject({ exito: false, automatica: false });
  });

  it("sin condiciones es una tirada normal", () => {
    expect(
      resolverSalvacion({ bono: 2, cd: 12, atributo: "sab", condiciones: [], rng: d20s(10) }).exito,
    ).toBe(true);
  });
});

describe("tirarDanio", () => {
  it("nunca da daño negativo", () => {
    expect(tirarDanio("1d4-10", false, d20s(1)).total).toBe(0);
  });
});
