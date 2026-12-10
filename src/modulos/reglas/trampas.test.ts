import { describe, expect, it } from "vitest";
import { crearRng } from "./azar";
import { crearTrampa, PELIGROS } from "./trampas";

describe("trampas", () => {
  it("la CD sale del peligro y el daño del nivel del grupo", () => {
    for (let s = 1; s <= 20; s++) {
      const leve = crearTrampa("leve", 1, crearRng(s));
      expect(leve.cd).toBeGreaterThanOrEqual(10);
      expect(leve.cd).toBeLessThanOrEqual(11);
      expect(leve.danio).toBe("1d10");
      const mortal = crearTrampa("mortal", 3, crearRng(s));
      expect(mortal.cd).toBeGreaterThanOrEqual(16);
      expect(mortal.danio).toBe("4d10");
    }
    expect(crearTrampa("peligrosa", 5, crearRng(1)).danio).toBe("4d10");
    expect(crearTrampa("peligrosa", 11, crearRng(1)).danio).toBe("10d10");
    expect(crearTrampa("mortal", 20, crearRng(1)).danio).toBe("24d10");
    expect(PELIGROS).toHaveLength(3);
  });

  it("si el DM pide una en particular, sale esa con su salvación y su tipo de daño", () => {
    expect(crearTrampa("leve", 1, crearRng(1), "Dardos envenenados")).toMatchObject({
      nombre: "Dardos envenenados",
      salvacion: "con",
      tipo: "veneno",
    });
  });
});
