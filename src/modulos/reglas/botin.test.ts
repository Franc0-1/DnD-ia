import { describe, expect, it } from "vitest";
import { crearRng } from "./azar";
import { OBJETOS_MAGICOS, tirarBotin } from "./botin";

describe("botín al azar", () => {
  it("un botín mayor siempre trae un objeto mágico, de rareza acorde al nivel", () => {
    const rng = crearRng(42);
    for (let i = 0; i < 200; i++) {
      const b = tirarBotin(2, "mayor", rng);
      expect(b.objeto).not.toBeNull();
      expect(["comun", "poco_comun", "raro"]).toContain(b.objeto!.rareza);
      expect(b.po).toBeGreaterThanOrEqual(12);
      expect(b.po).toBeLessThanOrEqual(72);
    }
    for (let i = 0; i < 100; i++) expect(tirarBotin(18, "mayor", rng).objeto!.rareza).toMatch(/raro/);
  });

  it("uno menor casi nunca trae magia, y las monedas escalan con el nivel", () => {
    const rng = crearRng(7);
    const tiradas = Array.from({ length: 400 }, () => tirarBotin(5, "menor", rng));
    const magicos = tiradas.filter((b) => b.objeto).length;
    expect(magicos).toBeGreaterThan(0);
    expect(magicos).toBeLessThan(50);
    expect(tiradas.every((b) => b.po >= 5 && b.po <= 30 && b.po % 5 === 0)).toBe(true);
  });

  it("hay objetos de cada rareza", () => {
    for (const r of ["comun", "poco_comun", "raro", "muy_raro"])
      expect(OBJETOS_MAGICOS.some((o) => o.rareza === r)).toBe(true);
  });
});
