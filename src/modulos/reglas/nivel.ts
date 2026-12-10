import { entero, ErrorReglas, type Rng } from "./azar";
import { dadoDeGolpe, reconocerClase } from "./clases";
import {
  aplicarElecciones,
  eleccionesDeClase,
  eleccionesDeSubclase,
  type EstadoElecciones,
} from "./elecciones";
import { ATRIBUTOS, bonoCompetencia, modificador, nivelPorXp, XP_POR_NIVEL, type Atributo } from "./ficha";
import {
  DOTE_SRD,
  esSubclaseSrd,
  magiaDelNivel,
  RASGOS_DE_CLASE,
  rasgosDeSubclaseHasta,
  SUBCLASES,
} from "./progresion";

/** XP que hace falta para llegar a ese nivel (SRD 5.1). */
export function xpParaNivel(nivel: number): number {
  bonoCompetencia(nivel); // valida que vaya de 1 a 20
  return XP_POR_NIVEL[nivel - 1]!;
}

/** Niveles en los que la clase mejora sus atributos (+2 a uno o +1 a dos). */
export function mejoraEnNivel(clase: string, nivel: number): boolean {
  const extra = { guerrero: [6, 14], picaro: [10] } as Record<string, number[]>;
  return [4, 8, 12, 16, 19, ...(extra[reconocerClase(clase) ?? ""] ?? [])].includes(nivel);
}

export type MejoraAtributos =
  | { tipo: "dos_a_uno"; atributo: Atributo }
  | { tipo: "uno_a_dos"; atributos: [Atributo, Atributo] }
  /** En lugar de mejorar atributos: la dote del SRD (Apresador) u otra acordada con el DM, por su nombre. */
  | { tipo: "dote"; dote: string };

export interface EleccionNivel {
  /** Promedio (lo recomendado) o tirar el dado de golpe. */
  pv: "promedio" | "tirar";
  mejora?: MejoraAtributos;
  /** Cuando le toca elegirla: la del SRD o una propia, por su nombre. */
  subclase?: string;
  /** Los nombres de los trucos y conjuros nuevos (los valida el servidor contra el catálogo). */
  trucos?: string[];
  conjuros?: string[];
  /** Brujo en el 11, 13, 15 y 17: el conjuro de su Arcano místico. */
  arcano?: string;
  /** Lo elegido en cada elección del nivel (estilo de combate, invocaciones...), por su id. */
  elecciones?: Record<string, string[]>;
}

/** Los PV que da un nivel: el dado de golpe (o su promedio) más la Constitución, como mínimo 1. */
export const pvPorNivel = (caras: number, modCon: number, tirado?: number) =>
  Math.max(1, (tirado ?? caras / 2 + 1) + modCon);

/** Lo que trae el nivel siguiente, antes de elegir: para guiar al jugador y para validar. */
export function queTraeElNivel(p: {
  clase: string;
  nivel: number;
  subclase: string | null;
  atributos: Record<Atributo, number>;
  /** Lo que ya tiene: competencias, rasgos y trucos (para las elecciones). */
  estado: EstadoElecciones;
}) {
  const clase = reconocerClase(p.clase);
  if (!clase) throw new ErrorReglas(`Clase desconocida: "${p.clase}"`);
  const nivel = p.nivel + 1;
  const sub = SUBCLASES[clase];
  const eligeSubclase = !p.subclase && nivel >= sub.nivel;
  const mods = Object.fromEntries(ATRIBUTOS.map((a) => [a, modificador(p.atributos[a])])) as Record<
    Atributo,
    number
  >;
  return {
    clase,
    nivel,
    caras: dadoDeGolpe(clase),
    mejora: mejoraEnNivel(clase, nivel),
    competencia: bonoCompetencia(nivel),
    rasgos: RASGOS_DE_CLASE[clase][nivel] ?? [],
    /** null si no le toca; si le toca, la del SRD con lo que da y lo que se elige hasta este nivel. */
    subclaseSrd: eligeSubclase
      ? {
          nombre: sub.nombre,
          rasgos: rasgosDeSubclaseHasta(clase, nivel),
          elecciones: eleccionesDeSubclase(clase, nivel, true, p.estado),
        }
      : null,
    /** Lo que se elige en este nivel por la clase (y por la subclase del SRD, si ya la tiene). */
    elecciones: [
      ...eleccionesDeClase(clase, nivel, p.estado),
      ...(!eligeSubclase && esSubclaseSrd(clase, p.subclase)
        ? eleccionesDeSubclase(clase, nivel, false, p.estado)
        : []),
    ],
    /** Lo que suma su subclase en este nivel, si ya la tiene y es la del SRD. */
    rasgosDeSubclase: !eligeSubclase && esSubclaseSrd(clase, p.subclase) ? (sub.rasgos[nivel] ?? []) : [],
    magia: magiaDelNivel(clase, nivel, mods),
  };
}

/**
 * Sube un nivel: valida que la XP alcance y la elección, aplica la mejora de atributos y calcula los PV.
 * Si la Constitución sube, los niveles anteriores también ganan PV (1 por nivel por cada punto de modificador).
 */
export function subirNivel(
  p: {
    clase: string;
    nivel: number;
    xp: number;
    subclase: string | null;
    atributos: Record<Atributo, number>;
    estado: EstadoElecciones;
  },
  e: EleccionNivel,
  rng: Rng,
) {
  if (p.nivel >= 20) throw new ErrorReglas("Ya está en el nivel máximo.");
  const t = queTraeElNivel(p);
  const { nivel, caras } = t;
  if (nivelPorXp(p.xp) < nivel)
    throw new ErrorReglas(`Todavía no le alcanza: necesita ${xpParaNivel(nivel)} XP y tiene ${p.xp}.`);
  const atributos = { ...p.atributos };
  const rasgos = [...t.rasgos, ...t.rasgosDeSubclase];
  if (t.mejora) {
    if (!e.mejora) throw new ErrorReglas(`En el nivel ${nivel} mejora sus atributos: elegí cuáles.`);
    if (e.mejora.tipo === "dote") {
      const dote = e.mejora.dote.trim();
      if (!dote || dote.length > 60) throw new ErrorReglas("Escribí el nombre de la dote (hasta 60 letras).");
      const srd = dote.toLowerCase() === DOTE_SRD.nombre.toLowerCase();
      if (srd && atributos[DOTE_SRD.requisito.atributo] < DOTE_SRD.requisito.minimo)
        throw new ErrorReglas(`${DOTE_SRD.nombre} pide Fuerza ${DOTE_SRD.requisito.minimo} o más.`);
      rasgos.push(`Dote: ${srd ? DOTE_SRD.texto : `${dote} (acordada con el DM)`}`);
    } else {
      const suma: [Atributo, number][] =
        e.mejora.tipo === "dos_a_uno"
          ? [[e.mejora.atributo, 2]]
          : [
              [e.mejora.atributos[0], 1],
              [e.mejora.atributos[1], 1],
            ];
      if (e.mejora.tipo === "uno_a_dos" && e.mejora.atributos[0] === e.mejora.atributos[1])
        throw new ErrorReglas("Con +1 a dos atributos, tienen que ser dos distintos.");
      for (const [a, n] of suma) {
        if (!ATRIBUTOS.includes(a)) throw new ErrorReglas(`Atributo desconocido: ${a}`);
        atributos[a] += n;
        if (atributos[a] > 20) throw new ErrorReglas("Un atributo no puede pasar de 20 subiendo de nivel.");
      }
    }
  } else if (e.mejora) throw new ErrorReglas(`En el nivel ${nivel} no se mejoran atributos.`);

  let subclase = p.subclase;
  if (t.subclaseSrd) {
    subclase = e.subclase?.trim() || null;
    if (!subclase || subclase.length > 60)
      throw new ErrorReglas("Elegí tu subclase (o escribí la que acordaste con el DM).");
    if (esSubclaseSrd(t.clase, subclase)) rasgos.push(...t.subclaseSrd.rasgos);
  } else if (e.subclase) throw new ErrorReglas("En este nivel no se elige subclase.");
  const pendientes = [
    ...t.elecciones,
    ...(t.subclaseSrd && esSubclaseSrd(t.clase, subclase) ? t.subclaseSrd.elecciones : []),
  ];
  const elegido = aplicarElecciones(pendientes, e.elecciones);
  rasgos.push(...elegido.rasgos);
  if (!!t.magia.arcano !== !!e.arcano?.trim())
    throw new ErrorReglas(
      t.magia.arcano
        ? `Elegí el conjuro de nivel ${t.magia.arcano} de tu Arcano místico.`
        : "En este nivel no hay Arcano místico.",
    );

  const trucos = [...new Set(e.trucos ?? [])];
  const conjuros = [...new Set(e.conjuros ?? [])];
  if (trucos.length !== t.magia.trucos || conjuros.length !== t.magia.conjuros)
    throw new ErrorReglas(
      `En este nivel suma ${t.magia.trucos} trucos y ${t.magia.conjuros} conjuros nuevos, distintos.`,
    );

  const antes = modificador(p.atributos.con);
  const ahora = modificador(atributos.con);
  const tirado = e.pv === "tirar" ? entero(rng, 1, caras) : undefined;
  const pvDelNivel = pvPorNivel(caras, ahora, tirado);
  return {
    ...t,
    atributos,
    tirado,
    pvGanados: pvDelNivel + (ahora - antes) * p.nivel,
    rasgos,
    competencias: elegido.competencias,
    subclase,
    trucos,
    conjuros,
    arcano: e.arcano?.trim() || null,
  };
}
