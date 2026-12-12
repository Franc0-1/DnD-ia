import { describe, expect, it } from "vitest";
import { comerDe, danioDeCaida, diasSinComer, racionesEn, salto, viaje } from "./index";

describe("viaje", () => {
  it("millas, horas, días y marcha forzada", () => {
    expect(viaje(8, "normal")).toEqual({ millas: 24, horas: 8, dias: 1, cdMarcha: null });
    expect(viaje(8, "lento")).toEqual({ millas: 24, horas: 12, dias: 2, cdMarcha: null });
    expect(viaje(4, "rapido")).toEqual({ millas: 12, horas: 3, dias: 1, cdMarcha: null });
    expect(viaje(12, "normal", 10)).toEqual({ millas: 36, horas: 12, dias: 2, cdMarcha: 12 });
    // Si el viaje termina antes de pasar las 8 horas, no hay marcha forzada.
    expect(viaje(2, "normal", 12).cdMarcha).toBeNull();
    expect(() => viaje(1, "normal", 0)).toThrow();
  });

  it("comida", () => {
    expect([8, 10, 14, 20].map(diasSinComer)).toEqual([2, 3, 5, 8]);
    expect(diasSinComer(1)).toBe(1);
    expect(
      ["Raciones (5 días)", "3 raciones", "Raciones", "Paquete de explorador", "Gran hacha"].map(racionesEn),
    ).toEqual([5, 3, 1, 10, 0]);
    expect(comerDe("Raciones (2 días)")).toBe("Raciones (1 día)");
    expect(comerDe("Raciones")).toBeNull();
    expect(comerDe("Paquete de explorador")).toBe("Paquete de explorador (raciones: 9)");
    expect(racionesEn("Paquete de explorador (raciones: 9)")).toBe(9);
    expect(comerDe("Paquete de explorador (raciones: 1)")).toBe("Paquete de explorador (sin raciones)");
    expect(racionesEn("Paquete de explorador (sin raciones)")).toBe(0);
    expect(() => comerDe("Gran hacha")).toThrow();
  });

  it("caídas y saltos", () => {
    expect([5, 10, 25, 300].map(danioDeCaida)).toEqual([null, "1d6", "2d6", "20d6"]);
    expect(salto(16, "largo", true)).toBe(16);
    expect(salto(16, "largo", false)).toBe(8);
    expect(salto(16, "alto", true)).toBe(6);
    expect(salto(8, "alto", false)).toBe(1);
  });
});
