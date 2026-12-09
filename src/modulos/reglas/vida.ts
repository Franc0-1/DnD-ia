import { ErrorReglas, entero, type Rng } from "./azar";

/**
 * suave: un personaje a 0 PV queda inconsciente pero nunca muere (tres fallos lo estabilizan).
 * reglas: muerte de D&D 5e (tres fallos o daño masivo).
 * monstruo: a 0 PV muere (monstruos y PNJ sin importancia, como sugiere el SRD).
 */
export type ModoMuerte = "suave" | "reglas" | "monstruo";

/**
 * Estado de los puntos de golpe. `estado` sale de los PV, no es la condición "inconsciente"
 * (un hechizo de sueño pone la condición sin bajar los PV; eso va en la lista de condiciones).
 */
export interface Vida {
  pv: number;
  pvMax: number;
  pvTemp: number;
  estado: "consciente" | "inconsciente" | "muerto";
  /** Salvaciones de muerte. Con 3 éxitos está estable. */
  exitos: number;
  fallos: number;
}

const ESTADOS = ["consciente", "inconsciente", "muerto"];

/** Rechaza una Vida imposible (por ejemplo, armada a mano desde una fila de la base). */
export function validarVida(v: Vida): Vida {
  const ok =
    [v.pv, v.pvMax, v.pvTemp, v.exitos, v.fallos].every(Number.isInteger) &&
    ESTADOS.includes(v.estado) &&
    v.pvMax >= 1 &&
    v.pv >= 0 &&
    v.pv <= v.pvMax &&
    v.pvTemp >= 0 &&
    v.exitos >= 0 &&
    v.exitos <= 3 &&
    v.fallos >= 0 &&
    v.fallos <= 3 &&
    (v.estado === "consciente") === v.pv > 0;
  if (!ok) throw new ErrorReglas(`Estado de vida inválido: ${JSON.stringify(v)}`);
  return v;
}

export function vidaInicial(pvMax: number): Vida {
  return validarVida({ pv: pvMax, pvMax, pvTemp: 0, estado: "consciente", exitos: 0, fallos: 0 });
}

export const estaEstable = (v: Vida) => v.estado === "inconsciente" && v.exitos >= 3;

function cantidadValida(n: number) {
  if (!Number.isInteger(n) || n < 0) throw new ErrorReglas(`Cantidad inválida: ${n}`);
}

const caer = (v: Vida): Vida => ({ ...v, pv: 0, estado: "inconsciente", exitos: 0, fallos: 0 });
const morir = (v: Vida): Vida => ({ ...v, pv: 0, estado: "muerto" });

/** Aplica daño ya ajustado por resistencias (ver `ajustarDanio`): primero se gastan los PV temporales. */
export function aplicarDanio(v: Vida, cantidad: number, o: { modo: ModoMuerte; critico?: boolean }): Vida {
  validarVida(v);
  cantidadValida(cantidad);
  if (v.estado === "muerto" || cantidad === 0) return v;
  const absorbido = Math.min(v.pvTemp, cantidad);
  const resto = cantidad - absorbido;
  const sinTemp = { ...v, pvTemp: v.pvTemp - absorbido };
  if (resto === 0) return sinTemp;

  if (v.pv > 0) {
    if (resto < v.pv) return { ...sinTemp, pv: v.pv - resto };
    if (o.modo === "monstruo") return morir(sinTemp);
    // Daño masivo: lo que sobra después de llegar a 0 alcanza los PV máximos.
    if (o.modo === "reglas" && resto - v.pv >= v.pvMax) return morir(sinTemp);
    return caer(sinTemp);
  }

  // Ya estaba a 0 PV.
  if (o.modo === "suave") return sinTemp;
  if (o.modo === "monstruo" || resto >= v.pvMax) return morir(sinTemp);
  const fallos = v.fallos + (o.critico ? 2 : 1);
  if (fallos >= 3) return { ...morir(sinTemp), fallos: 3 };
  // Si estaba estable deja de estarlo.
  return { ...sinTemp, fallos, exitos: v.exitos >= 3 ? 0 : v.exitos };
}

/** Curar a alguien a 0 PV lo despierta. A un muerto no lo cura (hace falta revivirlo). */
export function curar(v: Vida, cantidad: number): Vida {
  validarVida(v);
  cantidadValida(cantidad);
  if (v.estado === "muerto" || cantidad === 0) return v;
  const pv = Math.min(v.pvMax, v.pv + cantidad);
  return v.pv === 0 ? { ...v, pv, estado: "consciente", exitos: 0, fallos: 0 } : { ...v, pv };
}

/** Los PV temporales no se suman: se queda el valor más alto. */
export function darPvTemporales(v: Vida, cantidad: number): Vida {
  validarVida(v);
  cantidadValida(cantidad);
  if (v.estado === "muerto") return v;
  return { ...v, pvTemp: Math.max(v.pvTemp, cantidad) };
}

/** Primeros auxilios (Medicina CD 10) o el truco Piedad con los moribundos. */
export function estabilizar(v: Vida): Vida {
  validarVida(v);
  return v.estado === "inconsciente" ? { ...v, exitos: 3, fallos: 0 } : v;
}

/** Quien queda estable sin que lo curen recupera 1 PV (el SRD dice que tarda 1d4 horas). */
export function recuperarEstable(v: Vida): Vida {
  validarVida(v);
  return estaEstable(v) ? { ...v, pv: 1, estado: "consciente", exitos: 0, fallos: 0 } : v;
}

/** Salvación de muerte al empezar el turno a 0 PV. */
export function tirarSalvacionMuerte(
  v: Vida,
  rng: Rng,
  modo: ModoMuerte,
): { vida: Vida; natural: number | null } {
  validarVida(v);
  if (v.estado !== "inconsciente" || estaEstable(v) || modo === "monstruo") return { vida: v, natural: null };
  const natural = entero(rng, 1, 20);
  if (natural === 20) return { vida: { ...v, pv: 1, estado: "consciente", exitos: 0, fallos: 0 }, natural };
  const exitos = v.exitos + (natural >= 10 ? 1 : 0);
  const fallos = v.fallos + (natural === 1 ? 2 : natural < 10 ? 1 : 0);
  if (exitos >= 3) return { vida: estabilizar(v), natural };
  if (fallos >= 3) {
    return { vida: modo === "suave" ? estabilizar(v) : { ...morir(v), fallos: 3 }, natural };
  }
  return { vida: { ...v, exitos, fallos }, natural };
}
