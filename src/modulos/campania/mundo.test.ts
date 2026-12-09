import { describe, expect, it } from "vitest";
import { TABLAS, tirarIngredientes } from "./index";

describe("ingredientes del mundo", () => {
  it("la misma semilla repite el mundo", () => {
    expect(tirarIngredientes(12345)).toEqual(tirarIngredientes(12345));
  });

  it("dos semillas dan mundos distintos", () => {
    expect(tirarIngredientes(1)).not.toEqual(tirarIngredientes(2));
  });

  it("elige una fila válida de cada tabla", () => {
    const i = tirarIngredientes(987654321);
    for (const [tabla, filas] of Object.entries(TABLAS)) {
      expect(filas).toContain(i[tabla as keyof typeof TABLAS]);
    }
  });

  it("con muchas semillas aparecen todas las filas", () => {
    const vistos = new Set(Array.from({ length: 500 }, (_, s) => tirarIngredientes(s).villano));
    expect(vistos.size).toBe(TABLAS.villano.length);
  });
});
