import { describe, expect, it } from "vitest";
import {
  ARMAS,
  caDeHoy,
  cambiarMunicion,
  CONJUROS_CON_EFECTO,
  fuerzaParaCargar,
  IDS_ACTIVOS,
  municionDe,
  municionEn,
  porQueNoPega,
  RASGOS_ACTIVOS,
  reconocerArma,
  resistenciasDeSubclase,
  sumaDeConjuros,
  tieneActivo,
  tieneEvasion,
  type ConjuroActivo,
  type Golpe,
  type Quien,
} from "./index";

const con = (...nombres: string[]) => ({
  conjuros: nombres.map((nombre): ConjuroActivo => ({ nombre, de: "x", concentracion: false, nivel: 1 })),
});

describe("conjuros que cambian números", () => {
  const q = { modDes: 2, puesto: null, magia: 0 };
  it("Armadura de mago es 13 + Destreza sin armadura, y no baja la CA de quien ya tiene más", () => {
    expect(caDeHoy(12, con("Armadura de mago"), q)).toBe(15);
    expect(caDeHoy(17, con("Armadura de mago"), q)).toBe(17);
    expect(
      caDeHoy(14, con("Armadura de mago"), { ...q, puesto: { armadura: "Cuero", escudo: null } as never }),
    ).toBe(14);
  });
  it("Escudo suma 5, Escudo de la fe 2, Piel robliza no deja bajar de 16; el mismo conjuro no se acumula", () => {
    expect(caDeHoy(12, { escudo: true }, q)).toBe(17);
    expect(caDeHoy(12, con("Escudo de la fe", "Escudo de la fe"), q)).toBe(14);
    expect(caDeHoy(12, con("Piel robliza"), q)).toBe(16);
    expect(caDeHoy(12, con("Piel robliza", "Escudo de la fe"), q)).toBe(18);
  });
  it("Bendecir suma un d4 y Perdición lo resta", () => {
    expect(sumaDeConjuros(con("Bendecir", "Perdición")).d4.map((x) => x.signo)).toEqual([1, -1]);
    expect(CONJUROS_CON_EFECTO.Perdición!.salva).toBe("car");
  });
});

describe("munición", () => {
  it("solo la gastan los arcos, las ballestas, las hondas y las cerbatanas", () => {
    const gastan = ARMAS.filter((a) => municionDe(a)).map((a) => a.nombre);
    expect(gastan.length).toBe(7);
    expect(municionDe(reconocerArma("Jabalina"))).toBeNull();
  });
  it("lee cuánta hay y la descuenta donde está escrita", () => {
    const flechas = municionDe(reconocerArma("Arco largo"))!;
    expect(municionEn(["Arco largo", "Flechas (12)"], flechas)?.total).toBe(12);
    expect(municionEn(["Carcaj con 20 flechas"], flechas)?.total).toBe(20);
    expect(municionEn(["Arco largo"], flechas)).toBeNull();
    expect(cambiarMunicion(["Carcaj con 20 flechas"], flechas, -1)).toEqual(["Carcaj con 19 flechas"]);
    expect(cambiarMunicion(["Flechas (1)"], flechas, -3)).toEqual(["Flechas (0)"]);
  });
});

describe("rasgos de subclase", () => {
  const quien = (clase: string, subclase: string, nivel: number, rasgos: string[] = []) =>
    ({
      clase,
      subclase,
      nivel,
      rasgos,
      atributos: { fue: 10, des: 10, con: 10, intel: 10, sab: 10, car: 10 },
    }) as unknown as Quien;
  it("cada rasgo es de su subclase, desde su nivel", () => {
    for (const id of IDS_ACTIVOS) {
      const { de } = RASGOS_ACTIVOS[id];
      if ("dote" in de) expect(tieneActivo(quien("guerrero", "", 4, [`Dote: ${de.dote}`]), id)).toBe(true);
      else {
        expect(tieneActivo(quien(de.clase, de.subclase, de.nivel), id), id).toBe(true);
        if (de.nivel > 1) expect(tieneActivo(quien(de.clase, de.subclase, de.nivel - 1), id), id).toBe(false);
      }
    }
  });
  it("Evasión a nivel 7 de pícaro y monje; el Oso en furia resiste todo menos lo psíquico y carga el doble", () => {
    expect(tieneEvasion(quien("pícaro", "", 7))).toBe(true);
    expect(tieneEvasion(quien("pícaro", "", 6))).toBe(false);
    const oso = quien("bárbaro", "Senda del Guerrero Totémico", 3, ["Tótem: Oso"]);
    expect(resistenciasDeSubclase(oso, true)).toContain("fuego");
    expect(resistenciasDeSubclase(oso, true)).not.toContain("psiquico");
    expect(resistenciasDeSubclase(oso, false)).toEqual([]);
    expect(fuerzaParaCargar(15, { rasgos: ["Aspecto: Oso"] })).toBe(30);
  });
  it("Descarga son muchos ataques con una sola acción, y Rompehordas no gasta la suya", () => {
    const cazador = quien("explorador", "Cazador", 11) as never;
    const golpe = (uso: Golpe["uso"]): Golpe => ({ turno: "1", uso, con: "Arco largo" });
    const varios = Array.from({ length: 6 }, () => golpe("varios"));
    expect(porQueNoPega(cazador, { clave: "1" } as never, varios)).toBeNull();
    expect(porQueNoPega(cazador, { clave: "1" } as never, [...varios, golpe("arma")])).toMatch(/ya usó/);
    expect(
      porQueNoPega(cazador, { clave: "1" } as never, [golpe("arma"), golpe("arma"), golpe("aparte")]),
    ).toBeNull();
  });
});
