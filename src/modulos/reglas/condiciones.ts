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
export function modoDeAtaque(a: { atacante: Lista; objetivo: Lista; cuerpoACuerpo: boolean }): Modo {
  const objetivo = condicionesEfectivas(a.objetivo);
  const modos: Modo[] = [];
  if (alguna(a.atacante, "cegado", "envenenado", "derribado", "restringido", "asustado")) {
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

/** Ventaja o desventaja de una prueba de característica o una salvación según las condiciones. */
export function modoDePrueba(p: {
  condiciones: Lista;
  tipo: "prueba" | "salvacion";
  atributo: Atributo;
}): Modo {
  if (p.tipo === "prueba" && alguna(p.condiciones, "envenenado", "asustado")) return "desventaja";
  if (p.tipo === "salvacion" && p.atributo === "des" && alguna(p.condiciones, "restringido")) {
    return "desventaja";
  }
  return "normal";
}

/** Un golpe a 1,5 m contra alguien paralizado o inconsciente es crítico. */
export const criticoAutomatico = (objetivo: Lista, cuerpoACuerpo: boolean) =>
  cuerpoACuerpo && alguna(objetivo, "paralizado", "inconsciente");

/** Paralizado, petrificado, aturdido o inconsciente fallan solas las salvaciones de Fuerza y Destreza. */
export const fallaSalvacionAutomatica = (c: Lista, atributo: Atributo) =>
  (atributo === "fue" || atributo === "des") &&
  alguna(c, "paralizado", "petrificado", "aturdido", "inconsciente");
