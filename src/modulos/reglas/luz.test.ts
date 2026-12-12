import { describe, expect, it } from "vitest";
import { aLaVistaConLuz, iluminacion, veCasilla, visionDeRaza, type Mapa } from "./index";

// 9 de ancho por 3 de alto, con una pared en E2 (x 4, y 1).
const m: Mapa = { tipo: "cueva", filas: [".........", "....#....", "........."] };

describe("luz", () => {
  it("una antorcha alumbra 20 pies brillante y 20 tenue, y la pared la corta", () => {
    const luces = iluminacion(m, "oscuridad", [{ pos: { x: 0, y: 0 }, fuente: "antorcha" }]);
    expect(luces.slice(0, 9)).toBe("222221111");
    // La pared misma se ve iluminada; detrás de ella, en la misma fila, no llega.
    expect(luces.slice(9, 18)).toBe("222220000");
    expect(iluminacion(m, "tenue", [])).toBe("1".repeat(27));
    expect(iluminacion(m, "brillante", [])).toBe("2".repeat(27));
  });

  it("en la oscuridad se ve lo alumbrado y, con visión en la oscuridad, hasta su alcance", () => {
    const luces = iluminacion(m, "oscuridad", []);
    expect(veCasilla(m, luces, { x: 0, y: 0 }, 0, { x: 1, y: 0 })).toBe(false);
    expect(veCasilla(m, luces, { x: 0, y: 0 }, 60, { x: 8, y: 0 })).toBe(true);
    expect(veCasilla(m, luces, { x: 0, y: 0 }, 30, { x: 8, y: 0 })).toBe(false);
    // La visión en la oscuridad no atraviesa paredes.
    expect(veCasilla(m, luces, { x: 0, y: 1 }, 60, { x: 8, y: 1 })).toBe(false);
    const conVela = iluminacion(m, "oscuridad", [{ pos: { x: 8, y: 2 }, fuente: "vela" }]);
    expect(aLaVistaConLuz(m, conVela, [{ pos: { x: 0, y: 2 }, oscuridad: 0 }]).slice(18)).toBe("100000111");
  });

  it("las razas con visión en la oscuridad", () => {
    expect(
      ["Alto Elfo", "Enano", "Semiorco", "Tiflin", "Humano", "Mediano", "Dracónido"].map(visionDeRaza),
    ).toEqual([60, 60, 60, 60, 0, 0, 0]);
  });
});
