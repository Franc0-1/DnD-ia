import { describe, expect, it } from "vitest";
import { encuadrar } from "./encuadre";

describe("encuadrar la foto", () => {
  const vertical = { ancho: 1000, alto: 2000 };
  it("tapa el cuadrado entero aunque se la corra del todo", () => {
    for (const zoom of [1, 1.7, 3])
      for (const x of [-1, 0, 0.5, 1, 2])
        for (const y of [-1, 0, 0.5, 1, 2]) {
          const e = encuadrar(vertical, 256, zoom, { x, y });
          expect(e.izquierda).toBeLessThanOrEqual(1e-9);
          expect(e.arriba).toBeLessThanOrEqual(1e-9);
          expect(e.izquierda + e.ancho).toBeGreaterThanOrEqual(256 - 1e-9);
          expect(e.arriba + e.alto).toBeGreaterThanOrEqual(256 - 1e-9);
        }
  });
  it("sin zoom, el lado corto entra justo y se elige qué parte del largo se ve", () => {
    const e = encuadrar(vertical, 256, 1, { x: 0.5, y: 0 });
    expect(e).toMatchObject({ ancho: 256, alto: 512, izquierda: 0, arriba: 0 });
  });
});
