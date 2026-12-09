import { describe, expect, it } from "vitest";
import { ajustarDanio, ErrorReglas, esTipoDanio } from "./index";

describe("ajustarDanio", () => {
  it("sin defensas no cambia", () => {
    expect(ajustarDanio(9, "fuego")).toBe(9);
  });

  it("resistencia: la mitad, redondeando para abajo", () => {
    expect(ajustarDanio(9, "fuego", { resistencias: ["fuego"] })).toBe(4);
    expect(ajustarDanio(9, "frio", { resistencias: ["fuego"] })).toBe(9);
  });

  it("vulnerabilidad: el doble", () => {
    expect(ajustarDanio(7, "radiante", { vulnerabilidades: ["radiante"] })).toBe(14);
  });

  it("resistencia y vulnerabilidad juntas: primero la mitad y después el doble", () => {
    expect(ajustarDanio(9, "fuego", { resistencias: ["fuego"], vulnerabilidades: ["fuego"] })).toBe(8);
  });

  it("inmunidad gana a todo", () => {
    expect(ajustarDanio(30, "veneno", { inmunidades: ["veneno"], vulnerabilidades: ["veneno"] })).toBe(0);
  });

  it("petrificado resiste todo", () => {
    expect(ajustarDanio(10, "cortante", { condiciones: ["petrificado"] })).toBe(5);
  });

  it("valida tipo y cantidad", () => {
    expect(esTipoDanio("fuego")).toBe(true);
    expect(esTipoDanio("lava")).toBe(false);
    expect(() => ajustarDanio(-1, "fuego")).toThrow(ErrorReglas);
  });
});
