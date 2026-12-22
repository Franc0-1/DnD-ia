import type { Rng } from "./azar";
import { fallaSalvacionAutomatica, modoDePrueba, type Condicion } from "./condiciones";
import { combinarModos, tirar, tirarD20, type Modo, type Tirada, type TiradaD20 } from "./dados";
import type { Atributo } from "./ficha";

export interface ResultadoAtaque {
  tirada: TiradaD20;
  impacta: boolean;
  /** Crítico de verdad: 20 natural o crítico automático. */
  critico: boolean;
}

export interface ResultadoPrueba {
  tirada: TiradaD20;
  exito: boolean;
}

export interface ResultadoSalvacion {
  /** null cuando falló sola, sin tirar. */
  tirada: TiradaD20 | null;
  exito: boolean;
  automatica: boolean;
}

/**
 * Ataque contra una CA. El 1 natural siempre falla y el 20 natural siempre impacta y es crítico.
 * `criticoAutomatico`: el objetivo está paralizado o inconsciente y el ataque es a 1,5 m.
 */
export function resolverAtaque(a: {
  bonoAtaque: number;
  ca: number;
  rng: Rng;
  modo?: Modo;
  criticoAutomatico?: boolean;
  /** Desde qué natural es crítico (y pega siempre): 20, o 19 y 18 para el campeón. */
  criticoDesde?: number;
  /** Un mediano: vuelve a tirar el 1. */
  afortunado?: boolean;
}): ResultadoAtaque {
  const tirada = tirarD20(a.bonoAtaque, a.modo ?? "normal", a.rng, a.afortunado);
  const natural = tirada.natural >= (a.criticoDesde ?? 20);
  const impacta = !tirada.natural1 && (natural || tirada.total >= a.ca);
  return { tirada, impacta, critico: impacta && (natural || a.criticoAutomatico === true) };
}

/** Prueba de característica contra una CD. El 20 y el 1 no son automáticos. */
export function resolverPrueba(p: {
  bono: number;
  cd: number;
  rng: Rng;
  modo?: Modo;
  atributo?: Atributo;
  condiciones?: readonly Condicion[];
}): ResultadoPrueba {
  const porCondicion = p.condiciones
    ? modoDePrueba({ condiciones: p.condiciones, tipo: "prueba", atributo: p.atributo ?? "fue" })
    : "normal";
  const tirada = tirarD20(p.bono, combinarModos(p.modo ?? "normal", porCondicion), p.rng);
  return { tirada, exito: tirada.total >= p.cd };
}

/** Tirada de salvación. Algunas condiciones la hacen fallar sola o le dan desventaja. */
export function resolverSalvacion(p: {
  bono: number;
  cd: number;
  atributo: Atributo;
  condiciones: readonly Condicion[];
  rng: Rng;
  modo?: Modo;
}): ResultadoSalvacion {
  if (fallaSalvacionAutomatica(p.condiciones, p.atributo))
    return { tirada: null, exito: false, automatica: true };
  const porCondicion = modoDePrueba({ condiciones: p.condiciones, tipo: "salvacion", atributo: p.atributo });
  const tirada = tirarD20(p.bono, combinarModos(p.modo ?? "normal", porCondicion), p.rng);
  return { tirada, exito: tirada.total >= p.cd, automatica: false };
}

/** Daño de un ataque. Nunca es negativo, aunque el modificador lo sea. */
export function tirarDanio(expresion: string, critico: boolean, rng: Rng): Tirada {
  const t = tirar(expresion, rng, { critico });
  return { ...t, total: Math.max(0, t.total) };
}
