import { describe, expect, it } from "vitest";
import { carga, pesoDe, pesoMonedas, velocidadConCarga } from "./index";

describe("peso", () => {
  it("lo que pesa cada línea del equipo", () => {
    expect(
      [
        "Gran hacha",
        "4 jabalinas",
        "Arco corto (20 flechas)",
        "Ballesta ligera (20 virotes)",
        "Cota de malla",
        "Armadura de cuero tachonado",
        "Escudo",
        "Paquete de explorador",
        "Paquete de explorador (raciones: 9)",
        "Paquete de explorador (sin raciones)",
        "Raciones (5 días)",
        "Cuerda de cáñamo (50 pies)",
        "Un barco de juguete",
      ].map(pesoDe),
    ).toEqual([7, 8, 3, 6.5, 55, 13, 6, 59, 57, 39, 10, 10, null]);
  });

  it("capacidad y velocidad", () => {
    expect(pesoMonedas(150)).toBe(3);
    expect(carga(10, 150)).toEqual({ libras: 150, capacidad: 150, velocidadMaxima: null });
    expect(carga(10, 151).velocidadMaxima).toBe(5);
    expect(carga(10, 301).velocidadMaxima).toBe(0);
    expect(velocidadConCarga(30, 5)).toBe(5);
    expect(velocidadConCarga(30, null)).toBe(30);
  });
});
