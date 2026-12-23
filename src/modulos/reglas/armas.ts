import type { Atributo } from "./ficha";
import { modificador } from "./ficha";

/** Un arma del SRD 5.1: lo que pega, con qué atributo y hasta dónde llega (en pies). */
export interface Arma {
  nombre: string;
  claves: RegExp;
  dado: string;
  tipo: "contundente" | "cortante" | "perforante";
  /** "fino": el mejor entre Fuerza y Destreza. */
  atributo: "fue" | "des" | "fino";
  /** El dado a dos manos, si se puede usar con una o con dos. */
  versatil?: string;
  /** Cuerpo a cuerpo: 5 o 10 pies. A distancia: el alcance normal. */
  alcance: number;
  /** A distancia: hasta dónde llega con desventaja. */
  largo?: number;
  /** Cuerpo a cuerpo que además se puede tirar: [normal, con desventaja]. */
  arrojadiza?: [number, number];
  ligera?: boolean;
  /** Pide las dos manos: no se usa con el escudo puesto. */
  dosManos?: boolean;
  /** Pesada: medianos y gnomos la usan con desventaja. */
  pesada?: boolean;
}

const a = (
  nombre: string,
  claves: RegExp,
  dado: string,
  tipo: Arma["tipo"],
  atributo: Arma["atributo"],
  extra: Partial<Arma> = {},
): Arma => ({ nombre, claves, dado, tipo, atributo, alcance: 5, ...extra });

// De la más específica a la más general: "ballesta de mano" antes que "ballesta", "gran hacha" antes que "hacha".
export const ARMAS: Arma[] = [
  a("Ballesta de mano", /ballesta de mano|hand crossbow/, "1d6", "perforante", "des", {
    alcance: 30,
    largo: 120,
  }),
  a("Ballesta pesada", /ballesta pesada|heavy crossbow/, "1d10", "perforante", "des", {
    pesada: true,
    dosManos: true,
    alcance: 100,
    largo: 400,
  }),
  a("Ballesta ligera", /ballesta|crossbow/, "1d8", "perforante", "des", {
    alcance: 80,
    largo: 320,
    dosManos: true,
  }),
  a("Arco largo", /arco largo|longbow/, "1d8", "perforante", "des", {
    alcance: 150,
    largo: 600,
    pesada: true,
    dosManos: true,
  }),
  a("Arco corto", /\barco\b|shortbow/, "1d6", "perforante", "des", {
    alcance: 80,
    largo: 320,
    dosManos: true,
  }),
  a("Honda", /\bhonda\b|\bsling\b/, "1d4", "contundente", "des", { alcance: 30, largo: 120 }),
  a("Dardo", /\bdardos?\b|\bdarts?\b/, "1d4", "perforante", "fino", { alcance: 20, largo: 60 }),
  a("Cerbatana", /cerbatana|blowgun/, "1", "perforante", "des", { alcance: 25, largo: 100 }),
  a("Gran hacha", /gran hacha|greataxe/, "1d12", "cortante", "fue", { pesada: true, dosManos: true }),
  a("Hacha de mano", /hachas? de mano|handaxe/, "1d6", "cortante", "fue", {
    arrojadiza: [20, 60],
    ligera: true,
  }),
  a("Hacha de batalla", /\bhacha\b|battleaxe/, "1d8", "cortante", "fue", { versatil: "1d10" }),
  a("Espadón", /gran ?espada|mandoble|espadon|greatsword/, "2d6", "cortante", "fue", {
    pesada: true,
    dosManos: true,
  }),
  a("Espada larga", /espadas? largas?|longsword/, "1d8", "cortante", "fue", { versatil: "1d10" }),
  a("Espada corta", /espadas? cortas?|shortsword/, "1d6", "perforante", "fino", { ligera: true }),
  a("Estoque", /estoque|rapier/, "1d8", "perforante", "fino"),
  a("Cimitarra", /cimitarra|scimitar/, "1d6", "cortante", "fino", { ligera: true }),
  a("Gran garrote", /gran garrote|gran clava|greatclub/, "1d8", "contundente", "fue", { dosManos: true }),
  a("Garrote", /garrote|\bclava\b|\bclub\b/, "1d4", "contundente", "fue", { ligera: true }),
  a("Daga", /\bdagas?\b|\bdaggers?\b/, "1d4", "perforante", "fino", { arrojadiza: [20, 60], ligera: true }),
  a("Jabalina", /jabalinas?|javelin/, "1d6", "perforante", "fue", { arrojadiza: [30, 120] }),
  a("Martillo ligero", /martillo ligero|light hammer/, "1d4", "contundente", "fue", {
    arrojadiza: [20, 60],
    ligera: true,
  }),
  a("Martillo de guerra", /martillo de guerra|warhammer/, "1d8", "contundente", "fue", { versatil: "1d10" }),
  a("Mazo", /\bmazo\b|atarraga|\bmaul\b/, "2d6", "contundente", "fue", { pesada: true, dosManos: true }),
  a("Maza", /\bmaza\b|\bmace\b/, "1d6", "contundente", "fue"),
  a("Lucero del alba", /lucero del alba|morningstar/, "1d8", "perforante", "fue"),
  a("Mangual", /mangual|mayal|\bflail\b/, "1d8", "contundente", "fue"),
  a("Bastón", /\bbaston\b|quarterstaff/, "1d6", "contundente", "fue", { versatil: "1d8" }),
  a("Hoz", /\bhoz\b|sickle/, "1d4", "cortante", "fue", { ligera: true }),
  a("Lanza de caballería", /lanza de caballeria|\blance\b/, "1d12", "perforante", "fue", { alcance: 10 }),
  a("Lanza", /\blanza\b|\bspear\b/, "1d6", "perforante", "fue", { versatil: "1d8", arrojadiza: [20, 60] }),
  a("Tridente", /tridente|trident/, "1d6", "perforante", "fue", { versatil: "1d8", arrojadiza: [20, 60] }),
  a("Alabarda", /alabarda|halberd/, "1d10", "cortante", "fue", { alcance: 10, pesada: true, dosManos: true }),
  a("Guja", /\bguja\b|glaive/, "1d10", "cortante", "fue", { alcance: 10, pesada: true, dosManos: true }),
  a("Pico de guerra", /pic[ao] de guerra|war pick/, "1d8", "perforante", "fue"),
  a("Pica", /\bpica\b|\bpike\b/, "1d10", "perforante", "fue", { alcance: 10, pesada: true, dosManos: true }),
  a("Látigo", /latigo|\bwhip\b/, "1d4", "cortante", "fino", { alcance: 10 }),
];

const sinTildes = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** El arma del manual que nombra ese texto ("Espada larga", "4 jabalinas"), o null si no es ninguna. */
export const reconocerArma = (texto: string): Arma | null =>
  ARMAS.find((x) => x.claves.test(sinTildes(texto))) ?? null;

/** El modificador con el que pega un arma. */
export const modDeArma = (arma: Pick<Arma, "atributo">, atributos: Record<Atributo, number>) =>
  arma.atributo === "fino"
    ? Math.max(modificador(atributos.fue), modificador(atributos.des))
    : modificador(atributos[arma.atributo]);

/** Una línea de ataque de la hoja ("Estoque: +5, 1d8+3 perforante") en partes; null si no tiene esa forma. */
export function leerLineaDeAtaque(linea: string) {
  const m = /^(.+?):?\s*([+-]\s*\d+)\s*,\s*(\d+d\d+(?:\s*[+-]\s*\d+)?|\d+(?:\s*[+-]\s*\d+)?)\s*(.*)$/i.exec(
    linea.trim(),
  );
  return m
    ? {
        nombre: m[1]!.trim(),
        bono: Number(m[2]!.replace(/\s/g, "")),
        danio: m[3]!.replace(/\s/g, ""),
        tipo: m[4]!.trim(),
      }
    : null;
}

/** Qué hace un arma, en una o dos frases para quien no conoce las reglas. */
export function queHaceArma(arma: Arma): string {
  const partes = [
    arma.largo
      ? `Dispara de lejos: hasta ${arma.alcance} pies sin problemas, y hasta ${arma.largo} con desventaja. Con un enemigo pegado a vos también tirás con desventaja.`
      : arma.alcance > 5
        ? "Pega de cerca y llega más lejos que las demás: hasta dos casillas."
        : "Pega de cerca: tenés que estar al lado del enemigo.",
    arma.arrojadiza &&
      `También la podés tirar hasta ${arma.arrojadiza[0]} pies (${arma.arrojadiza[1]} con desventaja).`,
    arma.versatil && `Con las dos manos hace ${arma.versatil} en vez de ${arma.dado}.`,
    arma.pesada && "Es pesada: a medianos y gnomos les queda grande (atacan con desventaja).",
    arma.dosManos && "Pide las dos manos: no se puede usar con un escudo puesto.",
    arma.ligera && "Es ligera: con otra igual en la otra mano pegás una vez más.",
  ];
  return partes.filter(Boolean).join(" ");
}
