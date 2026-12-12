import { describe, expect, it } from "vitest";
import {
  condicionesEfectivas,
  criticoAutomatico,
  ErrorReglas,
  esCondicion,
  fallaSalvacionAutomatica,
  modoDeAtaque,
  modoDePrueba,
  puedeActuar,
  textoAgotamiento,
  velocidadConAgotamiento,
  vidaInicial,
} from "./index";

describe("condicionesEfectivas", () => {
  it("valida nombres que vienen de la base o de la IA", () => {
    expect(esCondicion("derribado")).toBe(true);
    expect(esCondicion("borracho")).toBe(false);
    expect(() => condicionesEfectivas(["borracho"])).toThrow(ErrorReglas);
  });

  it("a 0 PV suma inconsciente y derribado", () => {
    const caido = { ...vidaInicial(10), pv: 0, estado: "inconsciente" as const };
    expect(condicionesEfectivas(["envenenado"], caido).sort()).toEqual([
      "derribado",
      "envenenado",
      "inconsciente",
    ]);
    expect(condicionesEfectivas([], vidaInicial(10))).toEqual([]);
  });

  it("dormido por magia (inconsciente con PV) también cae derribado", () => {
    expect(condicionesEfectivas(["inconsciente"], vidaInicial(10)).sort()).toEqual([
      "derribado",
      "inconsciente",
    ]);
  });
});

describe("modoDeAtaque", () => {
  it("atacar a un derribado: ventaja de cerca, desventaja de lejos", () => {
    expect(modoDeAtaque({ atacante: [], objetivo: ["derribado"], cuerpoACuerpo: true })).toBe("ventaja");
    expect(modoDeAtaque({ atacante: [], objetivo: ["derribado"], cuerpoACuerpo: false })).toBe("desventaja");
  });

  it("a un inconsciente: ventaja de cerca, normal de lejos (está derribado)", () => {
    expect(modoDeAtaque({ atacante: [], objetivo: ["inconsciente"], cuerpoACuerpo: true })).toBe("ventaja");
    expect(modoDeAtaque({ atacante: [], objetivo: ["inconsciente"], cuerpoACuerpo: false })).toBe("normal");
  });

  it.each([
    ["invisible", "desventaja"],
    ["restringido", "ventaja"],
    ["petrificado", "ventaja"],
    ["paralizado", "ventaja"],
    ["hechizado", "normal"],
  ] as const)("objetivo %s: %s", (condicion, modo) => {
    expect(modoDeAtaque({ atacante: [], objetivo: [condicion], cuerpoACuerpo: false })).toBe(modo);
  });

  it("ventaja y desventaja de distintas condiciones se cancelan", () => {
    expect(modoDeAtaque({ atacante: ["envenenado"], objetivo: ["cegado"], cuerpoACuerpo: true })).toBe(
      "normal",
    );
    expect(modoDeAtaque({ atacante: ["invisible"], objetivo: [], cuerpoACuerpo: false })).toBe("ventaja");
  });
});

describe("pruebas y salvaciones", () => {
  it("envenenado o asustado: desventaja en pruebas, no en salvaciones", () => {
    expect(modoDePrueba({ condiciones: ["envenenado"], tipo: "prueba", atributo: "fue" })).toBe("desventaja");
    expect(modoDePrueba({ condiciones: ["asustado"], tipo: "prueba", atributo: "car" })).toBe("desventaja");
    expect(modoDePrueba({ condiciones: ["envenenado"], tipo: "salvacion", atributo: "con" })).toBe("normal");
  });

  it("restringido: desventaja en salvaciones de Destreza", () => {
    expect(modoDePrueba({ condiciones: ["restringido"], tipo: "salvacion", atributo: "des" })).toBe(
      "desventaja",
    );
    expect(modoDePrueba({ condiciones: ["restringido"], tipo: "salvacion", atributo: "sab" })).toBe("normal");
  });

  it("aturdido falla solo las salvaciones de Fuerza y Destreza", () => {
    expect(fallaSalvacionAutomatica(["aturdido"], "des")).toBe(true);
    expect(fallaSalvacionAutomatica(["aturdido"], "sab")).toBe(false);
  });
});

describe("acciones", () => {
  it("incapacitado y sus variantes no pueden actuar", () => {
    expect(puedeActuar(["envenenado"])).toBe(true);
    expect(puedeActuar(["aturdido"])).toBe(false);
    expect(puedeActuar(["inconsciente"])).toBe(false);
  });

  it("golpe de cerca a un paralizado o inconsciente es crítico", () => {
    expect(criticoAutomatico(["paralizado"], true)).toBe(true);
    expect(criticoAutomatico(["paralizado"], false)).toBe(false);
    expect(criticoAutomatico(["derribado"], true)).toBe(false);
  });
});

describe("agotamiento", () => {
  it("se acumula: pruebas, velocidad, ataques y salvaciones", () => {
    const prueba = (n: number) =>
      modoDePrueba({ condiciones: [], tipo: "prueba", atributo: "fue", agotamiento: n });
    const salva = (n: number) =>
      modoDePrueba({ condiciones: [], tipo: "salvacion", atributo: "con", agotamiento: n });
    expect([prueba(0), prueba(1), salva(2), salva(3)]).toEqual([
      "normal",
      "desventaja",
      "normal",
      "desventaja",
    ]);
    expect([0, 1, 2, 4, 5].map((n) => velocidadConAgotamiento(30, n))).toEqual([30, 30, 15, 15, 0]);
    const ataque = (n: number) =>
      modoDeAtaque({ atacante: [], objetivo: [], cuerpoACuerpo: true, agotamiento: n });
    expect([ataque(2), ataque(3)]).toEqual(["normal", "desventaja"]);
    expect(textoAgotamiento(2)).toBe("desventaja en las pruebas, velocidad a la mitad");
  });
});
