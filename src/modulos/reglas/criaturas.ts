// Las criaturas que traen los conjuros: cuántas y cuáles según el espacio que se gasta. SRD 5.1 (CC BY 4.0).

/** Lo que hace una criatura en su turno, hasta que le digan otra cosa. `a`: a quién (su lugar en la pelea). */
export const ORDENES = ["atacar", "proteger", "quieto", "ayudar"] as const;
export type QueOrden = (typeof ORDENES)[number];
export interface Mandato {
  que: QueOrden;
  a?: string;
}

/** Una criatura que acompaña a un personaje, dentro y fuera de la pelea. */
export interface Criatura {
  id: string;
  nombre: string;
  /** Su slug en el catálogo. */
  monstruo: string;
  pv: number;
  pvMax: number;
  conjuro: string;
  /** Se va si su dueño deja de concentrarse. */
  concentracion?: boolean;
  /** (Muertos vivientes) Ya pasó una noche: si no renueva el control antes de la próxima, lo pierde. */
  vence?: boolean;
  /** Lo que suman sus golpes al daño (el nigromante de nivel 6). */
  masDanio?: number;
  orden: Mandato;
}

/** Lo que tiene de más en la pelea quien pelea para un personaje. */
export interface Aliado {
  /** El personaje. */
  dueno: string;
  /** Su lugar en `criaturas` del dueño; sin esto es el compañero animal del explorador. */
  criatura?: string;
  conjuro?: string;
  concentracion?: boolean;
  /** Juega pegado al turno de su dueño, y no con su propia iniciativa. */
  tras?: boolean;
  masDanio?: number;
  /** El ataque del compañero animal, que lo manda el explorador con su acción. */
  ataque?: { nombre: string; bono: number; danio: string; tipo: string };
  orden: Mandato;
}

/** Las que tiene ahora: las de un conjuro que ya no sostiene se fueron. */
export const criaturasDe = (pj: { efectos?: unknown; concentracion?: unknown }): Criatura[] =>
  ((pj.efectos as { criaturas?: Criatura[] } | null)?.criaturas ?? []).filter(
    (x) => !x.concentracion || pj.concentracion === x.conjuro,
  );

/** Sus nombres, para la ficha; [] si no tiene. */
export const lineaCriaturas = (pj: Parameters<typeof criaturasDe>[0]) => {
  const suyas = criaturasDe(pj);
  return suyas.length ? [`lo acompañan: ${suyas.map((x) => x.nombre).join(", ")}`] : [];
};

type Bicho = { slug: string; tipo: string; vd: number };

/** Los familiares de siempre, y los que suma el Pacto de la cadena (que sí pueden pelear). */
export const FAMILIARES = [
  "arania",
  "buho",
  "caballo-de-mar",
  "cangrejo",
  "comadreja",
  "cuervo",
  "gato",
  "halcon",
  "lagarto",
  "murcielago",
  "pez",
  "pulpo",
  "rana",
  "rata",
  "serpiente-venenosa",
];
export const FAMILIARES_DE_LA_CADENA = ["diablillo", "quasit", "duendecillo", "pseudodragon"];

/** De desafío 2 viene una; de 1, dos; de 1/2, cuatro; de 1/4 o menos, ocho. */
const porDesafio = (vd: number) => (vd <= 0.25 ? 8 : vd <= 0.5 ? 4 : vd <= 1 ? 2 : vd <= 2 ? 1 : 0);
const varios = (tipo: string, suben: number[]) => (m: Bicho, n: number) =>
  m.tipo === tipo ? porDesafio(m.vd) * (1 + suben.filter((x) => n >= x).length) : 0;
const uno = (tipos: string[], tope: (n: number) => number) => (m: Bicho, n: number) =>
  tipos.includes(m.tipo) && m.vd > 0 && m.vd <= tope(n) ? 1 : 0;
/** Cuánto ocupa cada objeto de los diez que se pueden animar. */
const TAMANIO_OBJETO: Record<string, number> = {
  "objeto-diminuto": 1,
  "objeto-pequenio": 1,
  "objeto-mediano": 2,
  "objeto-grande": 4,
  "objeto-enorme": 8,
};
const INSECTOS: Record<string, number> = {
  "ciempies-gigante": 10,
  "avispa-gigante": 5,
  "arania-gigante": 3,
  "escorpion-gigante": 1,
};

export interface Invocacion {
  /** Cuántas de esas vienen con un espacio de ese nivel; 0 si no puede ser. */
  cuantas: (m: Bicho, nivel: number) => number;
  /** Darles una orden gasta la acción adicional de su dueño. */
  adicional?: boolean;
  /** Son muertos vivientes: el control dura un día y se renueva. A cuántos, con un espacio de ese nivel. */
  renueva?: (nivel: number) => number;
  /** Juegan en el turno de su dueño. */
  tras?: boolean;
}

export const INVOCACIONES: Record<string, Invocacion> = {
  "Encontrar familiar": {
    cuantas: (m) => (FAMILIARES.includes(m.slug) || FAMILIARES_DE_LA_CADENA.includes(m.slug) ? 1 : 0),
  },
  "Conjurar animales": { cuantas: varios("bestia", [5, 7, 9]) },
  "Conjurar elementales menores": { cuantas: varios("elemental", [6, 8]) },
  "Conjurar seres de los bosques": { cuantas: varios("feérico", [6, 8]) },
  "Conjurar elemental": { cuantas: uno(["elemental"], (n) => n) },
  "Conjurar ser feérico": { cuantas: uno(["feérico", "bestia"], (n) => n) },
  "Conjurar celestial": { cuantas: uno(["celestial"], (n) => (n >= 9 ? 5 : 4)) },
  "Reanimar a los muertos": {
    cuantas: (m, n) => (["esqueleto", "zombi"].includes(m.slug) ? 1 + 2 * (n - 3) : 0),
    adicional: true,
    renueva: (n) => 4 + 2 * (n - 3),
  },
  "Crear muerto viviente": {
    cuantas: (m, n) =>
      m.slug === "necrofago"
        ? n - 3
        : ["necrario", "tumulario"].includes(m.slug) && n >= 8
          ? n - 6
          : m.slug === "momia" && n >= 9
            ? 2
            : 0,
    adicional: true,
    renueva: (n) => n - 3,
  },
  "Insecto gigante": { cuantas: (m) => INSECTOS[m.slug] ?? 0, tras: true },
  "Animar los objetos": {
    cuantas: (m, n) => Math.floor((10 + 2 * (n - 5)) / (TAMANIO_OBJETO[m.slug] ?? Infinity)),
    adicional: true,
  },
};
/**
 * Cuántas vienen de cada una. Con una sola clase y sin cantidad, todas las que se pueda; mezcladas, cada una ocupa su
 * parte. Un texto si no puede ser.
 */
export function repartir(
  conjuro: string,
  nivel: number,
  pedidas: { m: Bicho & { nombre: string }; cantidad?: number }[],
  /** Las que suma un rasgo (el nigromante de nivel 6 reanima una más). */
  mas = 0,
): number[] | string {
  const def = INVOCACIONES[conjuro]!;
  const max = pedidas.map(({ m }) => {
    const n = def.cuantas(m, nivel);
    return n ? n + mas : 0;
  });
  const mal = pedidas.find((_, i) => !max[i]);
  if (mal) return `${mal.m.nombre} no viene con ${conjuro} a nivel ${nivel}`;
  const son = pedidas.map((x, i) => x.cantidad ?? (pedidas.length === 1 ? max[i]! : 1));
  if (son.reduce((s, n, i) => s + n / max[i]!, 0) > 1.0001)
    return `son demasiadas: a nivel ${nivel} vienen hasta ${pedidas.map((x, i) => `${max[i]} ${x.m.nombre}`).join(" o ")}`;
  return son;
}
