import { describe, expect, it } from "vitest";
import { acercar, encuadrar } from "./camara";

const mapa = { ancho: 30, alto: 18 };
const celu = { ancho: 360, alto: 540 };

describe("cámara del mapa", () => {
  it("no se aleja más que el mapa entero ni se corre afuera del borde", () => {
    const lejos = encuadrar({ x: 0, y: 0, lado: 1 }, mapa, celu);
    expect(lejos).toMatchObject({ lado: 12, x: 15, y: 9 });
    // De entrada llena la ventana; en la esquina se frena en el borde.
    const entrada = encuadrar({ x: 1, y: 1, lado: null }, mapa, celu);
    expect(entrada).toMatchObject({ lado: 30, x: 6, y: 9 });
  });

  it("al acercar, lo que está bajo el dedo queda en su lugar", () => {
    const c = { x: 15, y: 9, lado: 40 };
    const punto = { x: 100, y: -50 };
    const bajoElDedo = (k: { x: number; lado: number | null }) => k.x + punto.x / k.lado!;
    const cerca = acercar(c, 1.5, punto, mapa, celu);
    expect(cerca.lado).toBe(60);
    expect(bajoElDedo(cerca)).toBeCloseTo(bajoElDedo(c));
    expect(acercar(c, 100, punto, mapa, celu).lado).toBe(80);
  });
});
