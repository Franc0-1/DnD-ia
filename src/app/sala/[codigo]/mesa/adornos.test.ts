import { describe, expect, it } from "vitest";
import { partirTirada } from "./adornos";

describe("partir el texto de una tirada", () => {
  it("saca qué se tiró, el total y la cuenta", () => {
    expect(partirTirada("Nera tiró Atletismo: 17 contra 15 (dado 12, +5) · éxito")).toEqual({
      que: "Atletismo",
      total: 17,
      cuenta: "contra 15 (dado 12, +5) · éxito",
    });
    expect(partirTirada("Nera tiró 2d6+3: 11 (4 y 4)")).toMatchObject({ que: "2d6+3", total: 11 });
    expect(partirTirada("Nera tiró ataque a Goblin 2 con Daga: 9 contra CA 13 (dado 4, +5)")).toMatchObject({
      que: "ataque a Goblin 2 con Daga",
      total: 9,
    });
  });
  it("lo que no trae un total queda como está", () => {
    expect(partirTirada("Nera tiró dado de golpe (d8+2): recupera 7 PV")).toBeNull();
  });
});
