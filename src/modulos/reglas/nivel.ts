import { entero, ErrorReglas, type Rng } from "./azar";
import { dadoDeGolpe, reconocerClase, type Clase } from "./clases";
import { CONJUROS_INICIALES } from "./creacion";
import {
  aplicarElecciones,
  eleccionesDeClase,
  eleccionesDeSubclase,
  type EstadoElecciones,
} from "./elecciones";
import { clasesDe, COMPETENCIAS_AL_SUMAR, enClase, faltaParaMulticlase, type ConClases } from "./multiclase";
import { ATRIBUTOS, bonoCompetencia, modificador, nivelPorXp, XP_POR_NIVEL, type Atributo } from "./ficha";
import {
  DOTE_SRD,
  conjurosPreparados,
  magiaDelNivel,
  nivelMaximoDeConjuro,
  RASGOS_DE_CLASE,
  RASGOS_DE_NIVEL_1,
  SUBCLASES,
} from "./progresion";
import { sabeUsarArmadura, tieneRasgo } from "./competencias";
import { rasgosHasta, subclaseDe, subclasesDe } from "./subclases";
import { esEnanoDeLasColinas } from "./razas";
import { dotesDe, enElManual, OTRAS_DOTES } from "./manual";
import { NOMBRE_ATRIBUTO, NOMBRE_CLASE } from "./textos";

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
  /** En lugar de mejorar atributos: una dote del Manual del Jugador, por su nombre. */
  | { tipo: "dote"; dote: string };

export interface EleccionNivel {
  /** En qué clase sube: una que ya tiene o una nueva (multiclase). Sin decirlo, en la primera. */
  clase?: Clase;
  /** Promedio (lo recomendado) o tirar el dado de golpe. */
  pv: "promedio" | "tirar";
  mejora?: MejoraAtributos;
  /** Cuando le toca elegirla: la del SRD u otra del Manual del Jugador, por su nombre. */
  subclase?: string;
  /** Los nombres de los trucos y conjuros nuevos (los valida el servidor contra el catálogo). */
  trucos?: string[];
  conjuros?: string[];
  /** Brujo en el 11, 13, 15 y 17: el conjuro de su Arcano místico. */
  arcano?: string;
  /** El que aprende sus conjuros puede cambiar uno por otro (lo valida el servidor contra el catálogo). */
  cambio?: { deja: string; aprende: string };
  /** Lo elegido en cada elección del nivel (estilo de combate, invocaciones...), por su id. */
  elecciones?: Record<string, string[]>;
}

/** Los PV que da un nivel: el dado de golpe (o su promedio) más la Constitución, como mínimo 1. */
export const pvPorNivel = (caras: number, modCon: number, tirado?: number) =>
  Math.max(1, (tirado ?? caras / 2 + 1) + modCon);

/** Lo que la raza, la subclase o una dote suman a los PV en cada nivel: enano de las colinas, dracónico, Vigoroso. */
export const pvDeMas = (p: ConClases & { raza?: string; rasgos?: readonly string[] | null }) => ({
  porNivel:
    (tieneRasgo(p, /(^|: ?)vigoroso\b|\btough\b/) ? 2 : 0) + (esEnanoDeLasColinas(p.raza ?? "") ? 1 : 0),
  porHechicero: /dracon|draconic/i.test(sinTildes(enClase(p, "hechicero").subclase ?? "")) ? 1 : 0,
});
const sinTildes = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "");

/** Los pies que suma su clase (el monje sin armadura y el bárbaro) y la dote Ágil. */
export function piesDeMas(p: ConClases & { rasgos?: readonly string[] | null }) {
  const monje = enClase(p, "monje").nivel;
  return (
    // shortcut: no mira si lleva armadura (el monje la pierde con cualquiera; el bárbaro, con una pesada).
    (monje >= 2 ? 10 + 5 * Math.floor((monje - 2) / 4) : 0) +
    (enClase(p, "barbaro").nivel >= 5 ? 10 : 0) +
    (tieneRasgo(p, /(^|: ?)(agil|movil|mobile)\b/) ? 10 : 0)
  );
}

/** Los trucos y conjuros que da sumar una clase lanzadora en su nivel 1 (los que preparan, no aprenden). */
function magiaAlSumar(clase: Clase, mod: Record<Atributo, number>) {
  const inicial = CONJUROS_INICIALES[clase];
  return {
    trucos: inicial?.trucos ?? 0,
    conjuros: typeof inicial?.conjuros === "number" ? inicial.conjuros : 0,
    nivelMaximo: nivelMaximoDeConjuro(clase, 1),
    deCualquierClase: false,
    arcano: null,
    preparados: conjurosPreparados(clase, 1, mod),
  };
}

/**
 * Lo que trae el nivel siguiente, antes de elegir: para guiar al jugador y para validar. `en`: la clase en la que
 * sube (la primera, si no se dice). Los rasgos salen del nivel en esa clase; la competencia, del total.
 */
export function queTraeElNivel(
  p: ConClases & {
    atributos: Record<Atributo, number>;
    /** Lo que ya tiene: competencias, rasgos y trucos (para las elecciones). */
    estado: EstadoElecciones;
  },
  en?: Clase,
) {
  const clase = en ?? reconocerClase(p.clase);
  if (!clase) throw new ErrorReglas(`Clase desconocida: "${p.clase}"`);
  const { nivel: antes, subclase } = enClase(p, clase);
  const nivel = antes + 1;
  const nueva = antes === 0;
  const sub = SUBCLASES[clase];
  const eligeSubclase = !subclase && nivel >= sub.nivel;
  const laSuya = subclaseDe(clase, subclase);
  // Defensa sin armadura no se gana dos veces.
  const yaSinArmadura = clasesDe(p).some((c) => c.id === "barbaro" || c.id === "monje");
  const alSumar = [
    ...(COMPETENCIAS_AL_SUMAR[clase]
      ? [`Competencias de ${NOMBRE_CLASE[clase]}: ${COMPETENCIAS_AL_SUMAR[clase]}`]
      : []),
    ...RASGOS_DE_NIVEL_1[clase].filter((r) => !yaSinArmadura || !r.startsWith("Defensa sin armadura")),
  ];
  const mods = Object.fromEntries(ATRIBUTOS.map((a) => [a, modificador(p.atributos[a])])) as Record<
    Atributo,
    number
  >;
  return {
    clase,
    /** El nivel total al que llega, el que alcanza en esta clase y si la suma recién ahora. */
    nivel: p.nivel + 1,
    nivelDeClase: nivel,
    nueva,
    caras: dadoDeGolpe(clase),
    mejora: mejoraEnNivel(clase, nivel),
    competencia: bonoCompetencia(p.nivel + 1),
    // Lo que ya tiene por otra clase (el ataque extra) no se repite.
    rasgos: (nueva ? alSumar : (RASGOS_DE_CLASE[clase][nivel] ?? [])).filter(
      (r) => !p.estado.rasgos.includes(r),
    ),
    /** null si no le toca; si le toca, todas (la recomendada primero) con lo que dan y se elige hasta este nivel. */
    subclases: eligeSubclase
      ? subclasesDe(clase).map((s) => ({
          nombre: s.nombre,
          rasgos: rasgosHasta(s, nivel),
          elecciones: eleccionesDeSubclase(s, nivel, true, p.estado),
        }))
      : null,
    /** Lo que se elige en este nivel por la clase (y por la subclase, si ya la tiene). */
    elecciones: [
      ...eleccionesDeClase(clase, nivel, p.estado),
      ...(laSuya ? eleccionesDeSubclase(laSuya, nivel, false, p.estado) : []),
    ],
    /** Lo que suma su subclase en este nivel, si ya la tiene. */
    rasgosDeSubclase: laSuya?.rasgos[nivel] ?? [],
    magia: nueva ? magiaAlSumar(clase, mods) : magiaDelNivel(clase, nivel, mods),
  };
}

/**
 * Sube un nivel: valida que la XP alcance y la elección, aplica la mejora de atributos y calcula los PV.
 * Si la Constitución sube, los niveles anteriores también ganan PV (1 por nivel por cada punto de modificador).
 */
export function subirNivel(
  p: ConClases & {
    raza?: string;
    xp: number;
    atributos: Record<Atributo, number>;
    estado: EstadoElecciones;
  },
  e: EleccionNivel,
  rng: Rng,
) {
  if (p.nivel >= 20) throw new ErrorReglas("Ya está en el nivel máximo.");
  const t = queTraeElNivel(p, e.clase);
  const { nivel, caras } = t;
  const falta = t.nueva ? faltaParaMulticlase(p, t.clase, p.atributos) : [];
  if (falta.length)
    throw new ErrorReglas(`Para sumar ${NOMBRE_CLASE[t.clase]} te falta: ${falta.join(", ")}.`);
  if (nivelPorXp(p.xp) < nivel)
    throw new ErrorReglas(`Todavía no le alcanza: necesita ${xpParaNivel(nivel)} XP y tiene ${p.xp}.`);
  const atributos = { ...p.atributos };
  const rasgos = [...t.rasgos, ...t.rasgosDeSubclase];
  if (t.mejora) {
    if (!e.mejora) throw new ErrorReglas(`En el nivel ${nivel} mejora sus atributos: elegí cuáles.`);
    if (e.mejora.tipo === "dote") {
      const dote = enElManual(e.mejora.dote, [DOTE_SRD.nombre, ...Object.keys(OTRAS_DOTES)]);
      if (!dote) throw new ErrorReglas("Elegí una dote de la lista del manual.");
      if (dotesDe(p.estado.rasgos).includes(dote)) throw new ErrorReglas(`Ya tenés la dote ${dote}.`);
      const pide = OTRAS_DOTES[dote]?.pide;
      if (Array.isArray(pide) && !pide.some((a) => atributos[a] >= 13))
        throw new ErrorReglas(`${dote} pide ${pide.map((a) => NOMBRE_ATRIBUTO[a]).join(" o ")} 13 o más.`);
      if (
        pide === "conjuros" &&
        !p.estado.trucos.length &&
        !clasesDe(p).some((c) => c.id && nivelMaximoDeConjuro(c.id, c.nivel) > 0)
      )
        throw new ErrorReglas(`${dote} es para quien lanza conjuros.`);
      if (pide && typeof pide === "object" && "armadura" in pide && !sabeUsarArmadura(p, pide.armadura))
        throw new ErrorReglas(`${dote} pide saber usar armadura ${pide.armadura}.`);
      const srd = dote === DOTE_SRD.nombre;
      if (srd && atributos[DOTE_SRD.requisito.atributo] < DOTE_SRD.requisito.minimo)
        throw new ErrorReglas(`${DOTE_SRD.nombre} pide Fuerza ${DOTE_SRD.requisito.minimo} o más.`);
      rasgos.push(`Dote: ${srd ? DOTE_SRD.texto : `${dote} (del manual)`}`);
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

  let subclase = enClase(p, t.clase).subclase;
  let deSubclase: NonNullable<typeof t.subclases>[number] | undefined;
  if (t.subclases) {
    subclase = enElManual(
      e.subclase ?? "",
      t.subclases.map((s) => s.nombre),
    );
    deSubclase = t.subclases.find((s) => s.nombre === subclase);
    if (!deSubclase) throw new ErrorReglas("Elegí tu subclase de la lista del manual.");
    rasgos.push(...deSubclase.rasgos);
  } else if (e.subclase) throw new ErrorReglas("En este nivel no se elige subclase.");
  const elegido = aplicarElecciones([...t.elecciones, ...(deSubclase?.elecciones ?? [])], e.elecciones);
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

  const otras = p.otras_clases ?? [];
  const primera = t.clase === reconocerClase(p.clase);
  const antes = modificador(p.atributos.con);
  const ahora = modificador(atributos.con);
  const tirado = e.pv === "tirar" ? entero(rng, 1, caras) : undefined;
  const pvDelNivel = pvPorNivel(caras, ahora, tirado);
  const clases = {
    subclase: primera ? subclase : p.subclase,
    otras_clases: t.nueva
      ? [...otras, { clase: t.clase, subclase, nivel: 1 }]
      : otras.map((o) => (o.clase === t.clase ? { ...o, subclase, nivel: o.nivel + 1 } : o)),
  };
  const eraAntes = { ...p, rasgos: p.estado.rasgos };
  const esAhora = { ...p, ...clases, nivel, rasgos: [...p.estado.rasgos, ...rasgos] };
  // Lo que da por nivel vale también para los anteriores: al tomar Vigoroso, +2 por cada nivel que ya tenía.
  const deMas = (q: typeof eraAntes) => {
    const x = pvDeMas(q);
    return x.porNivel * q.nivel + x.porHechicero * enClase(q, "hechicero").nivel;
  };
  return {
    ...t,
    atributos,
    tirado,
    pvGanados: pvDelNivel + (ahora - antes) * p.nivel + deMas(esAhora) - deMas(eraAntes),
    piesGanados: piesDeMas(esAhora) - piesDeMas(eraAntes),
    rasgos,
    competencias: elegido.competencias,
    subclase,
    /** Cómo quedan guardadas sus clases. */
    clases,
    trucos,
    conjuros,
    arcano: e.arcano?.trim() || null,
  };
}
