import { ErrorReglas } from "./azar";
import { combinarModos, type Modo } from "./dados";
import type { Atributo } from "./ficha";
import type { Vida } from "./vida";

/** Condiciones del SRD 5.1 (el agotamiento va aparte, porque tiene niveles). */
export const CONDICIONES = [
  "agarrado",
  "asustado",
  "aturdido",
  "cegado",
  "derribado",
  "ensordecido",
  "envenenado",
  "hechizado",
  "incapacitado",
  "inconsciente",
  "invisible",
  "paralizado",
  "petrificado",
  "restringido",
] as const;
export type Condicion = (typeof CONDICIONES)[number];

export const esCondicion = (s: string): s is Condicion => (CONDICIONES as readonly string[]).includes(s);

type Lista = readonly Condicion[];
const alguna = (c: Lista, ...buscadas: Condicion[]) => buscadas.some((b) => c.includes(b));

/**
 * Las condiciones que valen de verdad para alguien: valida las que vienen de la base y suma las que
 * salen de su vida. A 0 PV está inconsciente, y quien está inconsciente además cae derribado.
 */
export function condicionesEfectivas(condiciones: readonly string[], vida?: Vida): Condicion[] {
  const malas = condiciones.filter((c) => !esCondicion(c));
  if (malas.length > 0) throw new ErrorReglas(`Condiciones desconocidas: ${malas.join(", ")}`);
  const set = new Set(condiciones as Lista);
  if (vida && vida.estado === "inconsciente") set.add("inconsciente");
  if (set.has("inconsciente")) set.add("derribado");
  return [...set];
}

/** Incapacitado y todas las condiciones que lo incluyen: no puede actuar ni reaccionar. */
export const puedeActuar = (c: Lista) =>
  !alguna(c, "incapacitado", "paralizado", "petrificado", "aturdido", "inconsciente");

/**
 * Ventaja o desventaja de un ataque según las condiciones de los dos (pasalas por `condicionesEfectivas`).
 * `cuerpoACuerpo`: el atacante está a 1,5 m del objetivo.
 * shortcut: asustado da desventaja siempre; el SRD la limita a cuando ve la fuente del miedo. Se refina en combate (1d).
 */
export function modoDeAtaque(a: {
  atacante: Lista;
  objetivo: Lista;
  cuerpoACuerpo: boolean;
  /** Nivel de agotamiento del atacante: desde el 3, desventaja. */
  agotamiento?: number;
}): Modo {
  const objetivo = condicionesEfectivas(a.objetivo);
  const modos: Modo[] = [];
  if (
    alguna(a.atacante, "cegado", "envenenado", "derribado", "restringido", "asustado") ||
    (a.agotamiento ?? 0) >= 3
  ) {
    modos.push("desventaja");
  }
  if (alguna(a.atacante, "invisible")) modos.push("ventaja");
  if (alguna(objetivo, "cegado", "paralizado", "petrificado", "restringido", "aturdido", "inconsciente")) {
    modos.push("ventaja");
  }
  if (alguna(objetivo, "invisible")) modos.push("desventaja");
  if (alguna(objetivo, "derribado")) modos.push(a.cuerpoACuerpo ? "ventaja" : "desventaja");
  return combinarModos(...modos);
}

/**
 * Ventaja o desventaja de una prueba de característica o una salvación según las condiciones y el agotamiento
 * (nivel 1: desventaja en las pruebas; nivel 3: también en las salvaciones).
 */
export function modoDePrueba(p: {
  condiciones: Lista;
  tipo: "prueba" | "salvacion";
  atributo: Atributo;
  agotamiento?: number;
}): Modo {
  const n = p.agotamiento ?? 0;
  if (p.tipo === "prueba" && (n >= 1 || alguna(p.condiciones, "envenenado", "asustado"))) return "desventaja";
  if (p.tipo === "salvacion" && (n >= 3 || (p.atributo === "des" && alguna(p.condiciones, "restringido")))) {
    return "desventaja";
  }
  return "normal";
}

/** Lo que suma cada nivel de agotamiento (SRD 5.1); los efectos se acumulan y el 6 es la muerte. */
export const NIVELES_AGOTAMIENTO = [
  "",
  "desventaja en las pruebas",
  "velocidad a la mitad",
  "desventaja en ataques y salvaciones",
  "PV máximos a la mitad",
  "velocidad 0",
  "muere",
] as const;

/** Los efectos de ese nivel de agotamiento y los anteriores, en palabras. */
export const textoAgotamiento = (n: number) => NIVELES_AGOTAMIENTO.slice(1, n + 1).join(", ");

/** El agotamiento para mostrar junto a los efectos: ninguna línea si no tiene. */
export const lineaAgotamiento = (n: number) => (n > 0 ? [`agotamiento ${n} (${textoAgotamiento(n)})`] : []);

/** La velocidad con agotamiento: a la mitad desde el nivel 2, 0 desde el 5. */
export const velocidadConAgotamiento = (velocidad: number, n: number) =>
  n >= 5 ? 0 : n >= 2 ? Math.floor(velocidad / 2) : velocidad;

/** Las que dejan la velocidad en 0: no se puede mover (agarrado, restringido, y las que incapacitan). */
export const sinVelocidad = (c: Lista) =>
  alguna(c, "agarrado", "restringido", "paralizado", "petrificado", "aturdido", "inconsciente");

/** Un golpe a 1,5 m contra alguien paralizado o inconsciente es crítico. */
export const criticoAutomatico = (objetivo: Lista, cuerpoACuerpo: boolean) =>
  cuerpoACuerpo && alguna(objetivo, "paralizado", "inconsciente");

/** Paralizado, petrificado, aturdido o inconsciente fallan solas las salvaciones de Fuerza y Destreza. */
export const fallaSalvacionAutomatica = (c: Lista, atributo: Atributo) =>
  (atributo === "fue" || atributo === "des") &&
  alguna(c, "paralizado", "petrificado", "aturdido", "inconsciente");
