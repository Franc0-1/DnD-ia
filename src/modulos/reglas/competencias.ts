import {
  armaduraEn,
  claseArmadura,
  esEscudo,
  esRuidosa,
  fuerzaQuePide,
  nombreArmadura,
  pesoArmadura,
  TODAS_LAS_ARMADURAS,
  type PesoArmadura,
} from "./armaduras";
import type { Arma } from "./armas";
import type { Clase } from "./clases";
import { modificador, type Atributo } from "./ficha";
import { clasesDe, enClase, type ConClases } from "./multiclase";

// Qué armas y armaduras sabe usar cada uno (SRD 5.1) y la CA que le da lo que lleva puesto.

/** "todas", o las simples y además las que se nombran. */
type Armas = "todas" | { simples: boolean; ademas: string[] };
interface Sabe {
  armaduras: PesoArmadura[];
  escudos: boolean;
  armas: Armas;
}

export const SIMPLES = [
  ...["Garrote", "Daga", "Gran garrote", "Hacha de mano", "Jabalina", "Martillo ligero", "Maza", "Bastón"],
  ...["Hoz", "Lanza", "Ballesta ligera", "Dardo", "Arco corto", "Honda"],
];
const s = (armaduras: PesoArmadura[], escudos: boolean, armas: Armas): Sabe => ({
  armaduras,
  escudos,
  armas,
});
const simples = (...ademas: string[]): Armas => ({ simples: true, ademas });
const solo = (...ademas: string[]): Armas => ({ simples: false, ademas });
const DE_PICARO = ["Ballesta de mano", "Espada larga", "Estoque", "Espada corta"];
const DE_MAGO = ["Daga", "Dardo", "Honda", "Bastón", "Ballesta ligera"];
const DE_DRUIDA = [
  ...["Garrote", "Daga", "Dardo", "Jabalina", "Maza", "Bastón", "Cimitarra", "Hoz", "Honda", "Lanza"],
];

/** Lo que da empezar en cada clase. */
const AL_EMPEZAR: Record<Clase, Sabe> = {
  barbaro: s(["ligera", "media"], true, "todas"),
  bardo: s(["ligera"], false, simples(...DE_PICARO)),
  brujo: s(["ligera"], false, simples()),
  clerigo: s(["ligera", "media"], true, simples()),
  druida: s(["ligera", "media"], true, solo(...DE_DRUIDA)),
  explorador: s(["ligera", "media"], true, "todas"),
  guerrero: s(["ligera", "media", "pesada"], true, "todas"),
  hechicero: s([], false, solo(...DE_MAGO)),
  mago: s([], false, solo(...DE_MAGO)),
  monje: s([], false, simples("Espada corta")),
  paladin: s(["ligera", "media", "pesada"], true, "todas"),
  picaro: s(["ligera"], false, simples(...DE_PICARO)),
};
/** Lo que cambia si la clase se suma después (multiclase): da menos que empezar en ella. */
const AL_SUMAR: Partial<Record<Clase, Sabe>> = {
  barbaro: s([], true, "todas"),
  bardo: s(["ligera"], false, solo()),
  clerigo: s(["ligera", "media"], true, solo()),
  druida: s(["ligera", "media"], true, solo()),
  guerrero: s(["ligera", "media"], true, "todas"),
  hechicero: s([], false, solo()),
  mago: s([], false, solo()),
  paladin: s(["ligera", "media"], true, "todas"),
  picaro: s(["ligera"], false, solo()),
};

/** Lo que hace falta saber de un personaje: una fila de `personaje` sirve tal cual. */
export type ConEquipo = ConClases & { raza?: string; rasgos?: readonly string[] | null };

const clave = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export const tieneRasgo = (p: Pick<ConEquipo, "rasgos">, patron: RegExp) =>
  (p.rasgos ?? []).some((r) => patron.test(clave(r)));

/** Todo lo que le da competencia: sus clases, su raza, su subclase y sus dotes. */
function fuentes(p: ConEquipo): Sabe[] {
  const r = clave(p.raza ?? "");
  const de = (...cuando: [boolean, Sabe][]) => cuando.flatMap(([si, x]) => (si ? [x] : []));
  const sub = (c: Clase, nivel: number, patron: RegExp) => {
    const x = enClase(p, c);
    return x.nivel >= nivel && patron.test(clave(x.subclase ?? ""));
  };
  const dominadas = (p.rasgos ?? []).flatMap((x) => /^Arma que dominás: (.+)$/.exec(x)?.[1] ?? []);
  return [
    ...clasesDe(p).flatMap(({ id }, i) => (id ? [(i > 0 && AL_SUMAR[id]) || AL_EMPEZAR[id]] : [])),
    ...de(
      [
        /enan|dwarf/.test(r),
        s([], false, solo("Hacha de batalla", "Hacha de mano", "Martillo ligero", "Martillo de guerra")),
      ],
      [
        /(enan|dwarf).*(montan|mountain)|(montan|mountain).*(enan|dwarf)/.test(r),
        s(["ligera", "media"], false, solo()),
      ],
      [/drow|elfo oscuro/.test(r), s([], false, solo("Estoque", "Espada corta", "Ballesta de mano"))],
      [
        /\belf|\balto elf/.test(r) && !/semi|half|oscuro|drow/.test(r),
        s([], false, solo("Espada larga", "Espada corta", "Arco corto", "Arco largo")),
      ],
      [
        sub("clerigo", 1, /vida|life|natural|nature|tempestad|tempest|guerra|war/),
        s(["pesada"], false, solo()),
      ],
      [sub("clerigo", 1, /tempestad|tempest|guerra|war/), s([], false, "todas")],
      [sub("bardo", 3, /valor|valentia/), s(["media"], true, "todas")],
      [tieneRasgo(p, /ligeramente acorazado|lightly armored/), s(["ligera"], false, solo())],
      [tieneRasgo(p, /moderadamente acorazado|moderately armored/), s(["media"], true, solo())],
      [tieneRasgo(p, /fuertemente acorazado|heavily armored/), s(["pesada"], false, solo())],
      // Las cuatro armas de Experto en armas; una hoja importada que no dice cuáles las tiene todas.
      [
        tieneRasgo(p, /(^|: ?)experto en armas(?! de)|weapon master/),
        s([], false, dominadas.length ? solo(...dominadas) : "todas"),
      ],
    ),
  ];
}

/** Si suma su competencia al atacar con esa arma. */
export const sabeUsarArma = (p: ConEquipo, arma: Arma) =>
  // Una clase que no es del manual (hojas viejas): no se le discute.
  clasesDe(p).some((c) => !c.id) ||
  (!arma.largo && tieneRasgo(p, /pacto del filo/)) ||
  fuentes(p).some(
    ({ armas }) =>
      armas === "todas" ||
      armas.ademas.includes(arma.nombre) ||
      (armas.simples && SIMPLES.includes(arma.nombre)),
  );

export const sabeUsarArmadura = (p: ConEquipo, peso: PesoArmadura) =>
  clasesDe(p).some((c) => !c.id) || fuentes(p).some((x) => x.armaduras.includes(peso));

/** La armadura y el escudo que lleva puestos, como figuran en lo que lleva. */
export interface Puesto {
  armadura: string | null;
  escudo: string | null;
}

/** Lo que lleva puesto sin saber usarlo ("cota de malla y escudo"), o null. */
export function puestoAjeno(p: ConEquipo, puesto: Puesto | null | undefined): string | null {
  if (!puesto || clasesDe(p).some((c) => !c.id)) return null;
  const sabe = fuentes(p);
  const armadura = puesto.armadura && armaduraEn(puesto.armadura);
  const partes = [
    armadura &&
      !sabe.some((x) => x.armaduras.includes(pesoArmadura(armadura))) &&
      nombreArmadura(armadura).toLowerCase(),
    puesto.escudo && !sabe.some((x) => x.escudos) && "escudo",
  ].filter(Boolean);
  return partes.length ? partes.join(" y ") : null;
}

/** Experto en armadura media: la media no le hace ruido y le deja sumar hasta 3 de Destreza. */
const expertoEnMedia = (p: ConEquipo) => tieneRasgo(p, /experto en armadura media|medium armor master/);

/** Si lo que lleva puesto hace ruido: desventaja en Sigilo. */
export function armaduraRuidosa(p: ConEquipo, puesto: Puesto | null | undefined) {
  const a = puesto?.armadura ? armaduraEn(puesto.armadura) : null;
  return !!a && esRuidosa(a) && !(pesoArmadura(a) === "media" && expertoEnMedia(p));
}

/** Los pies que pierde por una armadura demasiado pesada para su Fuerza (a los enanos no les pasa). */
export function piesQueQuita(raza: string, fuerza: number, puesto: Puesto | null | undefined) {
  const a = puesto?.armadura ? armaduraEn(puesto.armadura) : null;
  return a && fuerza < fuerzaQuePide(a) && !/enan|dwarf/.test(clave(raza)) ? 10 : 0;
}

/** Lo que suman a la velocidad el Movimiento sin armadura del monje y el Movimiento rápido del bárbaro. */
export const piesDeMonje = (p: ConClases) => {
  const { nivel } = enClase(p, "monje");
  return nivel >= 2 ? 10 + 5 * Math.floor((nivel - 2) / 4) : 0;
};
export const piesDeBarbaro = (p: ConClases) => (enClase(p, "barbaro").nivel >= 5 ? 10 : 0);

/** De eso, lo que pierden por lo que llevan puesto: el monje con armadura o escudo; el bárbaro, con una pesada. */
export function piesSinArmadura(p: ConClases, puesto: Puesto | null | undefined) {
  const a = puesto?.armadura ? armaduraEn(puesto.armadura) : null;
  return (
    (a || puesto?.escudo ? piesDeMonje(p) : 0) + (a && pesoArmadura(a) === "pesada" ? piesDeBarbaro(p) : 0)
  );
}

/** Qué lleva puesto según lo que tiene y la CA que figura en su hoja (personajes de antes); null si no cierra. */
export function deducirPuesto(p: Parameters<typeof caDe>[0], cosas: string[], ca: number): Puesto | null {
  const armaduras = [...cosas.filter((x) => armaduraEn(x)), null];
  const escudos = [...cosas.filter(esEscudo), null];
  for (const armadura of armaduras)
    for (const escudo of escudos) if (caDe(p, { armadura, escudo }) === ca) return { armadura, escudo };
  return null;
}

/**
 * Para una hoja vieja que no dice qué armadura lleva: las del manual que sabe usar y dan justo esa CA, para que el
 * jugador diga cuál es la suya.
 */
export const puestosPosibles = (p: Parameters<typeof caDe>[0], ca: number): Puesto[] =>
  TODAS_LAS_ARMADURAS.flatMap((a) =>
    [null, "Escudo"].map((escudo) => ({ armadura: nombreArmadura(a), escudo })),
  ).filter((x) => caDe(p, x) === ca && !puestoAjeno(p, x));

/** "+1" en el nombre de una armadura o un escudo mágico. */
const magico = (nombre: string | null) => Math.min(3, Number(/\+\s*(\d)/.exec(nombre ?? "")?.[1] ?? 0));

/** La CA con lo que lleva puesto: armadura, Destreza, escudo, Defensa sin armadura y el estilo de defensa. */
export function caDe(p: ConEquipo & { atributos: Record<Atributo, number> }, puesto: Puesto): number {
  const mod = (a: Atributo) => modificador(p.atributos[a]);
  const armadura = puesto.armadura ? armaduraEn(puesto.armadura) : null;
  const deEscudo = magico(puesto.escudo);
  const base = claseArmadura({ armadura, modDes: mod("des"), escudo: !!puesto.escudo });
  if (armadura) {
    const media = pesoArmadura(armadura) === "media" && mod("des") >= 3 && expertoEnMedia(p);
    const defensa = tieneRasgo(p, /estilo.*defensa|fighting style.*defense/);
    return base + (media ? 1 : 0) + (defensa ? 1 : 0) + magico(puesto.armadura) + deEscudo;
  }
  const extra = Math.max(
    0,
    enClase(p, "barbaro").nivel ? mod("con") : 0,
    enClase(p, "monje").nivel && !puesto.escudo ? mod("sab") : 0,
    // Resistencia dracónica: 13 + Destreza.
    enClase(p, "hechicero").srd ? 3 : 0,
  );
  return base + extra + deEscudo;
}
