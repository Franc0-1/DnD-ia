import { describe, expect, it } from "vitest";
import { d20s } from "./azar-de-prueba";
import {
  aplicarDanio,
  curar,
  darPvTemporales,
  ErrorReglas,
  estabilizar,
  estaEstable,
  recuperarEstable,
  tirarSalvacionMuerte,
  validarVida,
  vidaInicial,
  type Vida,
} from "./index";

const reglas = { modo: "reglas" } as const;
const suave = { modo: "suave" } as const;
const monstruo = { modo: "monstruo" } as const;
const caido = (v: Partial<Vida> = {}): Vida => ({ ...vidaInicial(12), pv: 0, estado: "inconsciente", ...v });
const muerto = (): Vida => ({ ...vidaInicial(12), pv: 0, estado: "muerto" });

describe("validarVida", () => {
  it.each<[string, Partial<Vida>]>([
    ["consciente a 0 PV", { pv: 0 }],
    ["inconsciente con PV", { estado: "inconsciente" }],
    ["PV negativos", { pv: -5, estado: "inconsciente" }],
    ["más PV que el máximo", { pv: 20 }],
    ["PV temporales NaN", { pvTemp: NaN }],
    ["7 fallos", { pv: 0, estado: "inconsciente", fallos: 7 }],
    ["estado desconocido", { estado: "dormido" as Vida["estado"] }],
  ])("rechaza %s", (_, cambio) => {
    expect(() => validarVida({ ...vidaInicial(12), ...cambio })).toThrow(ErrorReglas);
    expect(() => aplicarDanio({ ...vidaInicial(12), ...cambio }, 1, reglas)).toThrow(ErrorReglas);
  });
});

describe("daño", () => {
  it("resta PV", () => {
    expect(aplicarDanio(vidaInicial(12), 5, reglas)).toMatchObject({ pv: 7, estado: "consciente" });
  });

  it("los PV temporales se gastan primero", () => {
    const v = darPvTemporales(vidaInicial(12), 5);
    expect(aplicarDanio(v, 3, reglas)).toMatchObject({ pv: 12, pvTemp: 2 });
    expect(aplicarDanio(v, 8, reglas)).toMatchObject({ pv: 9, pvTemp: 0 });
  });

  it("los PV temporales no se suman: queda el mayor, y un muerto no recibe", () => {
    expect(darPvTemporales(darPvTemporales(vidaInicial(12), 5), 3).pvTemp).toBe(5);
    expect(darPvTemporales(muerto(), 5).pvTemp).toBe(0);
  });

  it("a 0 PV queda inconsciente", () => {
    expect(aplicarDanio(vidaInicial(12), 12, reglas)).toMatchObject({ pv: 0, estado: "inconsciente" });
  });

  it("daño masivo: si lo que sobra alcanza los PV máximos, muere (solo en modo reglas)", () => {
    expect(aplicarDanio(vidaInicial(12), 24, reglas).estado).toBe("muerto");
    expect(aplicarDanio(vidaInicial(12), 23, reglas).estado).toBe("inconsciente");
    expect(aplicarDanio(vidaInicial(12), 100, suave).estado).toBe("inconsciente");
  });

  it("el daño masivo se cuenta después de los PV temporales", () => {
    const v = darPvTemporales(vidaInicial(12), 5);
    expect(aplicarDanio(v, 28, reglas).estado).toBe("inconsciente");
    expect(aplicarDanio(v, 29, reglas).estado).toBe("muerto");
  });

  it("un monstruo muere al llegar a 0 PV", () => {
    expect(aplicarDanio(vidaInicial(7), 7, monstruo)).toMatchObject({ pv: 0, estado: "muerto" });
    expect(aplicarDanio(vidaInicial(7), 6, monstruo)).toMatchObject({ pv: 1, estado: "consciente" });
  });

  it("recibir daño a 0 PV suma un fallo, o dos si es crítico", () => {
    expect(aplicarDanio(caido(), 1, reglas).fallos).toBe(1);
    expect(aplicarDanio(caido(), 1, { ...reglas, critico: true }).fallos).toBe(2);
    expect(aplicarDanio(caido({ fallos: 2 }), 1, reglas).estado).toBe("muerto");
  });

  it("un crítico con un fallo ya anotado mata y deja los fallos en 3", () => {
    expect(aplicarDanio(caido({ fallos: 1 }), 1, { ...reglas, critico: true })).toMatchObject({
      estado: "muerto",
      fallos: 3,
    });
  });

  it("a 0 PV, un golpe que iguala los PV máximos mata", () => {
    expect(aplicarDanio(caido(), 12, reglas).estado).toBe("muerto");
  });

  it("si estaba estable deja de estarlo (en modo suave sigue estable)", () => {
    const v = aplicarDanio(caido({ exitos: 3 }), 1, reglas);
    expect(estaEstable(v)).toBe(false);
    expect(v.fallos).toBe(1);
    expect(estaEstable(aplicarDanio(caido({ exitos: 3 }), 1, suave))).toBe(true);
  });

  it("en modo suave el daño a 0 PV no hace nada más", () => {
    expect(aplicarDanio(caido(), 50, suave)).toEqual(caido());
  });

  it("no acepta cantidades negativas ni con decimales", () => {
    expect(() => aplicarDanio(vidaInicial(12), -3, reglas)).toThrow(ErrorReglas);
    expect(() => aplicarDanio(vidaInicial(12), 1.5, reglas)).toThrow(ErrorReglas);
  });
});

describe("curación y estabilización", () => {
  it("no pasa de los PV máximos", () => {
    expect(curar({ ...vidaInicial(12), pv: 10 }, 5).pv).toBe(12);
  });

  it("despierta al que estaba a 0 PV y borra sus salvaciones", () => {
    expect(curar(caido({ exitos: 1, fallos: 2 }), 3)).toMatchObject({
      pv: 3,
      estado: "consciente",
      exitos: 0,
      fallos: 0,
    });
  });

  it("a un muerto no lo cura", () => {
    expect(curar(muerto(), 10)).toEqual(muerto());
  });

  it("estabilizar deja al caído estable, y al consciente igual", () => {
    expect(estaEstable(estabilizar(caido({ fallos: 2 })))).toBe(true);
    expect(estabilizar(vidaInicial(12))).toEqual(vidaInicial(12));
  });

  it("el estable se recupera con 1 PV; el que no está estable, no", () => {
    expect(recuperarEstable(caido({ exitos: 3 }))).toMatchObject({ pv: 1, estado: "consciente" });
    expect(recuperarEstable(caido({ exitos: 1 }))).toEqual(caido({ exitos: 1 }));
  });
});

describe("salvaciones de muerte", () => {
  it("10 o más es éxito, menos de 10 es fallo, 1 son dos fallos", () => {
    expect(tirarSalvacionMuerte(caido(), d20s(10), "reglas").vida.exitos).toBe(1);
    expect(tirarSalvacionMuerte(caido(), d20s(9), "reglas").vida.fallos).toBe(1);
    expect(tirarSalvacionMuerte(caido(), d20s(1), "reglas").vida.fallos).toBe(2);
  });

  it("un 20 lo levanta con 1 PV", () => {
    expect(tirarSalvacionMuerte(caido({ fallos: 2 }), d20s(20), "reglas").vida).toMatchObject({
      pv: 1,
      estado: "consciente",
    });
  });

  it("tres éxitos lo estabilizan, borran los fallos y ya no tira más", () => {
    const v = tirarSalvacionMuerte(caido({ exitos: 2, fallos: 2 }), d20s(10), "reglas").vida;
    expect(v).toMatchObject({ exitos: 3, fallos: 0 });
    expect(tirarSalvacionMuerte(v, d20s(1), "reglas")).toEqual({ vida: v, natural: null });
  });

  it("tres fallos: muere en modo reglas, queda estable en modo suave", () => {
    expect(tirarSalvacionMuerte(caido({ fallos: 2 }), d20s(5), "reglas").vida.estado).toBe("muerto");
    expect(estaEstable(tirarSalvacionMuerte(caido({ fallos: 2 }), d20s(5), "suave").vida)).toBe(true);
  });

  it("no tira el consciente, el muerto ni un monstruo", () => {
    expect(tirarSalvacionMuerte(vidaInicial(12), d20s(1), "reglas").natural).toBeNull();
    expect(tirarSalvacionMuerte(muerto(), d20s(1), "reglas").natural).toBeNull();
    expect(tirarSalvacionMuerte(caido(), d20s(1), "monstruo").natural).toBeNull();
  });
});
