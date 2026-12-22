import { describe, expect, it } from "vitest";
import { espaciosDe, espaciosMaximos } from "./espacios";

describe("espacios de conjuro", () => {
  it("lanzador completo, medio lanzador, brujo y quien no lanza", () => {
    expect(espaciosMaximos("Mago", 1)).toEqual({ 1: 2 });
    expect(espaciosMaximos("clérigo", 5)).toEqual({ 1: 4, 2: 3, 3: 2 });
    expect(espaciosMaximos("wizard", 20)).toEqual({ 1: 4, 2: 3, 3: 3, 4: 3, 5: 3, 6: 2, 7: 2, 8: 1, 9: 1 });
    expect(espaciosMaximos("paladín", 1)).toEqual({});
    expect(espaciosMaximos("paladín", 2)).toEqual({ 1: 2 });
    expect(espaciosMaximos("explorador", 5)).toEqual({ 1: 4, 2: 2 });
    expect(espaciosMaximos("brujo", 1)).toEqual({ 1: 1 });
    expect(espaciosMaximos("brujo", 5)).toEqual({ 3: 2 });
    expect(espaciosMaximos("brujo", 11)).toEqual({ 5: 3 });
    expect(espaciosMaximos("guerrero", 10)).toEqual({});
    expect(espaciosMaximos("clase inventada", 3)).toEqual({});
  });

  it("los usados se guardan; el máximo sale del nivel (al subir, aparecen los nuevos)", () => {
    expect(espaciosDe({ clase: "mago", subclase: null, nivel: 3 }, { 1: { max: 2, usados: 2 } })).toEqual({
      1: { max: 4, usados: 2 },
      2: { max: 2, usados: 0 },
    });
    expect(espaciosDe({ clase: "mago", subclase: null, nivel: 1 }, { 1: { max: 4, usados: 3 } })).toEqual({
      1: { max: 2, usados: 2 },
    });
  });
});
