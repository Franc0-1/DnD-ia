import { describe, expect, it } from "vitest";
import { mapaLlano, nombreCasilla } from "./grilla";
import { calorDeZona, casillasDeZona, dadosDeZona, ZONAS } from "./zonas";

const m = mapaLlano();
const en = (cual: string, l: Parameters<typeof casillasDeZona>[1]) =>
  casillasDeZona(ZONAS[cual]!, l, m).map(nombreCasilla);

describe("zonas", () => {
  it("ocupa las casillas de su forma", () => {
    expect(en("Nube de dagas", { centro: { x: 3, y: 3 } })).toEqual(["D4"]);
    expect(en("Grasa", { centro: { x: 3, y: 3 } })).toEqual(["D4", "E4", "D5", "E5"]);
    expect(en("Telaraña", { centro: { x: 3, y: 3 } })).toHaveLength(16);
    expect(en("Espíritus guardianes", { centro: { x: 5, y: 4 } })).toHaveLength(49);
    // La ráfaga sale del lanzador (que queda afuera) y tiene dos casillas de ancho o tres si va por el medio.
    const rafaga = en("Ráfaga de viento", { centro: { x: 0, y: 3 }, hacia: { x: 5, y: 3 } });
    expect(rafaga).toContain("L4");
    expect(rafaga).not.toContain("A4");
  });

  it("un muro no deja huecos en diagonal, y se cierra en círculo", () => {
    expect(en("Muro de piedra", { centro: { x: 0, y: 0 }, hacia: { x: 2, y: 2 } })).toEqual([
      "A1",
      "B1",
      "B2",
      "C2",
      "C3",
    ]);
    const c = en("Muro de fuego", { centro: { x: 5, y: 4 }, circulo: true });
    expect(c).toHaveLength(16);
    expect(c).not.toContain("F5");
  });

  it("no pasa las paredes, y el muro de fuego quema de un solo lado", () => {
    const pared = { ...m, filas: m.filas.map((f) => f.slice(0, 5) + "#" + f.slice(6)) };
    expect(
      casillasDeZona(ZONAS["Nube brumosa"]!, { centro: { x: 3, y: 3 } }, pared).every((c) => c.x < 5),
    ).toBe(true);
    const l = { centro: { x: 0, y: 3 }, hacia: { x: 11, y: 3 } };
    expect(calorDeZona(ZONAS["Muro de fuego"]!, l, { x: 4, y: 6 }, m).every((c) => c.y > 3 && c.y < 6)).toBe(
      true,
    );
  });

  it("suma dados por nivel", () => {
    expect(dadosDeZona(ZONAS["Rayo de luna"]!.entrar!, 2)).toBe("2d10+2d10");
    expect(dadosDeZona(ZONAS.Grasa!.entrar!, 2)).toBe("");
  });
});
