import { describe, expect, it } from "vitest";
import { claseArmadura, reconocerArmadura } from "./index";

describe("armaduras", () => {
  it.each([
    ["Armadura de cuero tachonado", "cuero_tachonado"],
    ["Cuero", "cuero"],
    ["Studded Leather", "cuero_tachonado"],
    ["Cota de malla", "cota_de_malla"],
    ["Camisote de mallas", "camisote_de_mallas"],
    ["Half Plate Armor", "media_armadura"],
    ["Túnica de mago", null],
  ])("reconoce %j", (texto, armadura) => {
    expect(reconocerArmadura(texto)).toBe(armadura);
  });

  it("CA de Franco: cuero tachonado + Des 2 = 14, sin escudo (su PDF dice 16)", () => {
    expect(claseArmadura({ armadura: "cuero_tachonado", modDes: 2, escudo: false })).toBe(14);
  });

  it("la Destreza tiene tope en armaduras medias y no cuenta en las pesadas", () => {
    expect(claseArmadura({ armadura: "coraza", modDes: 4, escudo: false })).toBe(16);
    expect(claseArmadura({ armadura: "placas", modDes: 3, escudo: true })).toBe(20);
  });

  it("sin armadura: 10 + Destreza, también negativa", () => {
    expect(claseArmadura({ armadura: null, modDes: -1, escudo: false })).toBe(9);
  });
});
