import type { EsteTurno } from "./golpes";
import type { Montura } from "./monturas";
import { FUENTES_DE_LUZ, type FuenteDeLuz } from "./luz";
import { reconocerClase, type Clase } from "./clases";
import { bonoCompetencia, modificador, type Atributo } from "./ficha";
import { clasesDe, type ConClases } from "./multiclase";
import { esSubclaseSrd } from "./progresion";
import type { Aliado, Criatura } from "./criaturas";
import type { ConjuroActivo } from "./conjuros-activos";
import type { Modo } from "./dados";
import { activosDe, RASGOS_ACTIVOS, superioridad, tieneDote } from "./rasgos-activos";
import { tieneSubclase } from "./subclases";

// Los rasgos de clase que se gastan o cambian una tirada, con sus números (SRD 5.1). Lo narrativo lo lleva el DM con
// la lista de rasgos de la hoja; los de subclase y las dotes que se usan a propósito, rasgos-activos.ts.

export type Descanso = "corto" | "largo";
/** Un rasgo con usos. `max` null: sin límite (la furia del bárbaro 20). */
export interface Recurso {
  nombre: string;
  max: number | null;
  recupera: Descanso;
}
/** "furia", "ki"… o el id de un rasgo de rasgos-activos.ts con usos propios. */
export type IdRecurso = string;

/** Lo justo de la hoja para saber qué rasgos tiene. */
export interface Quien extends ConClases {
  rasgos?: readonly string[] | null;
  atributos: Record<Atributo, number>;
}

const desde = <T>(nivel: number, tabla: [number, T][]) =>
  tabla.reduce<T | undefined>((r, [n, v]) => (nivel >= n ? v : r), undefined);

/**
 * Los usos máximos de cada rasgo que tiene, por el nivel en cada clase. Canalizar divinidad de clérigo y de paladín
 * no se suman: valen los de la que da más.
 */
export function recursosMaximos(q: Quien): Record<IdRecurso, Recurso> {
  const r: Record<IdRecurso, Recurso> = {};
  for (const c of clasesDe(q))
    for (const [id, x] of Object.entries(recursosDeClase({ ...c, atributos: q.atributos })))
      if ((r[id]?.max ?? 0) < (x.max ?? Infinity)) r[id] = x;
  return { ...r, ...recursosDeSubclase(q) };
}

/** Los usos que dan las subclases y las dotes. */
function recursosDeSubclase(q: Quien) {
  const r: Record<IdRecurso, Recurso> = {};
  const mod = (a: Atributo) => Math.max(1, modificador(q.atributos[a]));
  const poner = (si: boolean, id: IdRecurso, nombre: string, max: number, recupera: Descanso) => {
    if (si) r[id] = { nombre, max, recupera };
  };
  for (const id of activosDe(q)) {
    const { nombre, usos } = RASGOS_ACTIVOS[id];
    if (usos) poner(true, id, nombre, typeof usos.max === "number" ? usos.max : usos.max(q), usos.recupera);
  }
  const s = superioridad(q);
  poner(!!s, "superioridad", `Dados de superioridad (d${s?.caras})`, s?.cuantos ?? 0, "corto");
  poner(tieneDote(q, "Afortunado"), "suerte", "Puntos de suerte", 3, "largo");
  const sub = (c: Clase, nombre: string, nivel = 1) => tieneSubclase(q, c, nombre, nivel);
  poner(sub("brujo", "El Gran Antiguo", 6), "guardia_entropica", "Guardia entrópica", 1, "corto");
  poner(
    sub("clerigo", "Dominio de la Guerra"),
    "clerigo_de_guerra",
    "Clérigo de guerra",
    mod("sab"),
    "largo",
  );
  poner(sub("clerigo", "Dominio de la Luz"), "fulgor_protector", "Fulgor protector", mod("sab"), "largo");
  poner(
    sub("clerigo", "Dominio de la Tempestad"),
    "ira_de_la_tormenta",
    "Ira de la tormenta",
    mod("sab"),
    "largo",
  );
  poner(sub("mago", "Escuela de Ilusión", 10), "ser_ilusorio", "Ser ilusorio", 1, "corto");
  poner(sub("mago", "Escuela de Transmutación", 10), "cambiaformas", "Cambiaformas", 1, "corto");
  poner(
    sub("paladin", "Juramento de los Ancestros", 15),
    "centinela_imperecedero",
    "Centinela imperecedero",
    1,
    "largo",
  );
  return r;
}

function recursosDeClase(q: Quien): Record<IdRecurso, Recurso> {
  const c = reconocerClase(q.clase);
  const n = q.nivel;
  const mod = (a: Atributo) => modificador(q.atributos[a]);
  const sub = (k: Clase) => c === k && esSubclaseSrd(k, q.subclase);
  const r: Record<IdRecurso, Recurso> = {};
  const poner = (id: IdRecurso, nombre: string, max: number | null | undefined, recupera: Descanso) => {
    if (max !== undefined) r[id] = { nombre, max, recupera };
  };
  if (c === "barbaro")
    poner(
      "furia",
      "Furia",
      n >= 20
        ? null
        : desde(n, [
            [1, 2],
            [3, 3],
            [6, 4],
            [12, 5],
            [17, 6],
          ]),
      "largo",
    );
  if (c === "guerrero") {
    poner("segundo_aliento", "Segundo aliento", 1, "corto");
    poner(
      "oleada_de_accion",
      "Oleada de acción",
      desde(n, [
        [2, 1],
        [17, 2],
      ]),
      "corto",
    );
    poner(
      "indomable",
      "Indomable",
      desde(n, [
        [9, 1],
        [13, 2],
        [17, 3],
      ]),
      "largo",
    );
  }
  if (c === "bardo")
    poner("inspiracion_bardica", "Inspiración bárdica", Math.max(1, mod("car")), n >= 5 ? "corto" : "largo");
  if (c === "clerigo")
    poner(
      "canalizar_divinidad",
      "Canalizar divinidad",
      desde(n, [
        [2, 1],
        [6, 2],
        [18, 3],
      ]),
      "corto",
    );
  if (c === "paladin") {
    poner("canalizar_divinidad", "Canalizar divinidad", desde(n, [[3, 1]]), "corto");
    poner("imposicion_de_manos", "Imposición de manos (PV)", 5 * n, "largo");
    poner("sentido_divino", "Sentido divino", Math.max(1, 1 + mod("car")), "largo");
  }
  if (c === "druida") {
    poner("forma_salvaje", "Forma salvaje", n >= 20 ? null : desde(n, [[2, 2]]), "corto");
    if (sub("druida")) poner("recuperacion_natural", "Recuperación natural", desde(n, [[2, 1]]), "largo");
  }
  if (c === "hechicero") poner("puntos_de_hechiceria", "Puntos de hechicería", desde(n, [[2, n]]), "largo");
  if (c === "monje") poner("ki", "Ki", desde(n, [[2, n]]), "corto");
  if (c === "mago") poner("recuperacion_arcana", "Recuperación arcana", 1, "largo");
  if (c === "picaro") poner("golpe_de_suerte", "Golpe de suerte", desde(n, [[20, 1]]), "corto");
  if (sub("brujo")) poner("suerte_del_oscuro", "Suerte del oscuro", desde(n, [[6, 1]]), "corto");
  return r;
}

/** Los usos de hoy: el máximo sale de la hoja; de lo guardado solo cuentan los gastados. */
export function recursosDe(q: Quien, gastados: Record<string, number>) {
  return Object.fromEntries(
    Object.entries(recursosMaximos(q)).map(([id, x]) => [
      id,
      { ...x, usados: Math.max(0, Math.min(x.max ?? Infinity, gastados[id] ?? 0)) },
    ]),
  ) as Record<IdRecurso, Recurso & { usados: number }>;
}

/** Lo que queda después de descansar: el corto solo devuelve los de descanso corto; el largo, todos. */
export const gastadosTrasDescanso = (q: Quien, gastados: Record<string, number>, d: Descanso) =>
  d === "largo"
    ? {}
    : Object.fromEntries(
        Object.entries(gastados).filter(
          ([id]) => id.startsWith("arcano_") || recursosMaximos(q)[id as IdRecurso]?.recupera === "largo",
        ),
      );

export const bonoFuria = (nivel: number) =>
  desde(nivel, [
    [1, 2],
    [9, 3],
    [16, 4],
  ])!;
export const dadosFurtivo = (nivel: number) => `${Math.ceil(nivel / 2)}d6`;
export const dadoInspiracionBardica = (nivel: number) =>
  desde(nivel, [
    [1, 6],
    [5, 8],
    [10, 10],
    [15, 12],
  ])!;
export const dadoArtesMarciales = (nivel: number) =>
  desde(nivel, [
    [1, 4],
    [5, 6],
    [11, 8],
    [17, 10],
  ])!;
/** Canción de descanso: lo que suma el bardo a quien se cura con dados de golpe en el descanso corto. */
export const dadoCancionDeDescanso = (nivel: number) =>
  desde(nivel, [
    [2, 6],
    [9, 8],
    [13, 10],
    [17, 12],
  ]);

/** Cuántos ataques hace con la acción Atacar. */
export function ataquesPorAccion(clase: string, nivel: number) {
  const c = reconocerClase(clase);
  if (c === "guerrero")
    return desde(nivel, [
      [1, 1],
      [5, 2],
      [11, 3],
      [20, 4],
    ])!;
  return ["barbaro", "monje", "paladin", "explorador"].includes(c ?? "") && nivel >= 5 ? 2 : 1;
}

/** Desde qué número natural del d20 es crítico: 19 o 18 para el campeón (Crítico mejorado / superior). */
export function criticoDesde(clase: string, subclase: string | null, nivel: number) {
  if (reconocerClase(clase) !== "guerrero" || !esSubclaseSrd("guerrero", subclase)) return 20;
  return desde(nivel, [
    [1, 20],
    [3, 19],
    [15, 18],
  ])!;
}

/** Crítico brutal del bárbaro: cuántos dados del arma de más en un crítico cuerpo a cuerpo. */
export const dadosCriticoBrutal = (clase: string, nivel: number) =>
  reconocerClase(clase) === "barbaro"
    ? desde(nivel, [
        [1, 0],
        [9, 1],
        [13, 2],
        [17, 3],
      ])!
    : 0;

/** Lo que pega con todas sus clases: Ataque extra no se suma (vale el mayor), el crítico es el más fácil. */
export const golpesDe = (p: ConClases) => {
  const cs = clasesDe(p);
  return {
    ataques: Math.max(...cs.map((c) => ataquesPorAccion(c.clase, c.nivel))),
    criticoDesde: Math.min(...cs.map((c) => criticoDesde(c.clase, c.subclase, c.nivel))),
    brutal: Math.max(...cs.map((c) => dadosCriticoBrutal(c.clase, c.nivel))),
  };
};

/** Castigo divino: 2d8 con un espacio de nivel 1, uno más por nivel (hasta 5d8), +1d8 contra muertos vivientes e infernales. */
export const dadosCastigo = (nivelEspacio: number, contraMalditos: boolean) =>
  `${Math.min(5, 1 + nivelEspacio) + (contraMalditos ? 1 : 0)}d8`;

/** CD de conjuros (y de los rasgos de clase que usan el mismo atributo): 8 + competencia + atributo. */
export const cdDe = (q: Quien, atributo: Atributo) =>
  8 + bonoCompetencia(q.nivel) + modificador(q.atributos[atributo]);

/** Destruir muertos vivientes: hasta qué valor de desafío los destruye el clérigo al expulsarlos (null: no los destruye). */
export const vdDestruirMuertos = (nivel: number) =>
  desde<number | null>(nivel, [
    [1, null],
    [5, 0.5],
    [8, 1],
    [11, 2],
    [14, 3],
    [17, 4],
  ])!;

/** Fuente de magia: cuántos puntos cuesta crear un espacio de cada nivel (hasta el 5). */
export const COSTO_ESPACIO: Record<number, number> = { 1: 2, 2: 3, 3: 5, 4: 6, 5: 7 };

/** Metamagia: cuántos puntos de hechicería cuesta cada una ("duplicado", el nivel del conjuro; 1 si es truco). */
export const METAMAGIA = {
  cuidadoso: 1,
  distante: 1,
  potenciado: 1,
  extendido: 1,
  elevado: 3,
  acelerado: 2,
  sutil: 1,
  duplicado: 0,
} as const;

/** Forma salvaje: el valor de desafío más alto y si puede volar o nadar, según el nivel de druida. */
export function limiteFormaSalvaje(nivel: number, luna = false) {
  const x = desde(nivel, [
    [2, { vd: 0.25, vuela: false, nada: false }],
    [4, { vd: 0.5, vuela: false, nada: true }],
    [8, { vd: 1, vuela: true, nada: true }],
  ]);
  // El Círculo de la Luna: VD 1 desde el nivel 2, y un tercio de su nivel desde el 6.
  return x && luna ? { ...x, vd: Math.max(1, Math.floor(nivel / 3)) } : x;
}

/** Recuperación arcana o natural: en un descanso corto recupera espacios que sumen hasta la mitad de su nivel, ninguno de nivel 6 o más. */
export const topeRecuperacion = (nivel: number) => Math.ceil(nivel / 2);

/** Lo que tiene activo un personaje por sus rasgos (columna `efectos`). */
export interface Efectos {
  /** En furia desde esa ronda (null fuera de combate): dura 10 rondas. */
  furia?: { ronda: number | null };
  arma_sagrada?: { bono: number; ronda: number | null };
  /** Ataque temerario, o esquivar (la acción o la Defensa paciente): hasta que empiece su próximo turno. */
  temerario?: boolean;
  esquiva?: boolean;
  /** Corre en ese turno (claveTurno): con su acción, con una adicional (acción astuta, paso del viento) o las dos. */
  carrera?: { turno: string; accion?: boolean; adicional?: boolean };
  /** Se destrabó en ese turno (claveTurno): al moverse no provoca ataques de oportunidad. */
  destrabado?: string;
  /** Escondido: el total de su Sigilo, contra el que lo buscan. Se le pasa al atacar o lanzar un conjuro. */
  escondido?: number;
  /** Se escondió detrás de algo que el mapa no muestra (niebla, follaje). */
  tapado?: boolean;
  /** Lo que preparó para hacer con su reacción, hasta que empiece su próximo turno. */
  preparada?: string;
  forma?: Forma;
  /** Los conjuros que tiene encima y cambian sus números (Bendecir, Armadura de mago…). */
  conjuros?: ConjuroActivo[];
  /** Lanzó Escudo con su reacción: +5 a la CA hasta que empiece su próximo turno. */
  escudo?: boolean;
  /** Pega con un arma en cada mano (Luchador a dos armas): +1 a la CA. */
  dos_armas?: boolean;
  /** Lo que suma a la CA en este turno (Juego de piernas evasivo). */
  ca_extra?: number;
  /** Fauces de la serpiente de fuego: en este turno (claveTurno) sus golpes llegan más lejos y son de fuego. */
  fauces?: string;
  /** Lo tomaron por sorpresa: pierde su primer turno y no reacciona hasta que pase. */
  sorprendido?: boolean;
  /** El último golpe que recibió, para la reacción de otro que lo cuida. */
  golpe_recibido?: GolpeRecibido;
  /** Lo que cambia su próxima tirada de d20, y se gasta. */
  proxima?: { por: string; ventaja?: boolean; bono?: number; dados?: string }[];
  /** Portento: su próximo d20 sale esto. */
  dado_fijo?: number;
  /** Ataca con ventaja a esos enemigos (los ids del combate): toda la pelea, o ese turno. */
  contra?: { quien: string; por: string; turno?: string; una_vez?: boolean }[];
  /** Conocimiento de las edades: la competencia que tiene por un rato ("habilidad:arcanos"). */
  saber?: string;
  /** Bendición del tramposo: ventaja en Sigilo. */
  sigilo?: boolean;
  /** Guardián arcano: la barrera que recibe el daño primero. */
  guardian?: { pv: number; max: number };
  /** Los dados de Portento que le quedan. */
  portento?: number[];
  /** El dado que suma a su próximo golpe (Ataque en finta, Contraataque, Ordenar ataque). */
  dado_danio?: { por: string; caras: number };
  /** Ágil: a quiénes atacó de cerca en ese turno, que no lo atacan al irse. */
  agil?: { turno: string; de: string[] };
  /** Ya lo atendió un Sanador en este descanso. */
  sanado?: boolean;
  /** Su compañero animal (Señor de las Bestias). */
  companero?: Forma;
  /** Las criaturas que trajo con un conjuro (ver criaturasDe). */
  criaturas?: Criatura[];
  /** (Criaturas) Para quién pelea y qué le ordenaron. */
  aliado?: Aliado;
  /** La munición que tiró en la pelea: después recupera la mitad. */
  tiradas?: Record<string, number>;
  /** El dado de inspiración bárdica es del Colegio del Valor: sirve también para el daño y la CA. */
  inspiracion_valor?: boolean;
  /** (Enemigos) Ataca con desventaja a quien no sea este, hasta terminar su turno. */
  provocado?: string;
  /** (Enemigos) El próximo ataque de alguien que no sea este tiene ventaja. */
  distraido?: string;
  /** (Enemigos) Salva con desventaja contra el próximo conjuro de este. */
  golpe_arcano?: string;
  /** (Enemigos) Ya jugó su turno: la pelea esperaba la reacción de alguien. */
  jugo?: boolean;
  /** (Enemigos) Cuántas veces usó cada poder (un aliento, un conjuro) desde que lo tiene. */
  poderes?: Record<string, number>;
  /** (Enemigos) Lo quemaron: en su próximo turno no se regenera. */
  sin_regenerar?: boolean;
  /** (Enemigos) Malherido y cobarde: se está yendo; y ya se fue. */
  huye?: boolean;
  huyo?: boolean;
  /** (Enemigos) Las acciones legendarias que usó en la ronda, y tras el turno de quién fue la última. */
  legendarias?: { n: number; turno: string };
  /** (Enemigos) Las salvaciones falladas que pasó igual, por legendario. */
  resistidas?: number;
  /** El semiorco ya usó su Resistencia implacable: vuelve con el descanso largo. */
  implacable?: boolean;
  /** Las caras del dado de inspiración bárdica que le dieron. */
  inspiracion_bardica?: number;
  /** Lo que es una vez por turno (ataque furtivo…): en qué turno lo usó. */
  una_vez?: Record<string, string>;
  /** Lo que ya hizo en su turno: con eso se cuentan sus ataques. */
  este_turno?: EsteTurno;
  /** Su animal, montado o no: conserva los PV entre peleas. `de`: cómo figura en lo que lleva. */
  montura?: Montura & { pvMax: number; montado: boolean; de?: string; esquiva?: boolean };
  /** Lo que lleva encendido (antorcha, linterna…): alumbra donde esté. */
  luz?: FuenteDeLuz;
  /** Las horas que le quedan a la antorcha, la vela o el aceite que ya empezó. */
  queda_luz?: Partial<Record<FuenteDeLuz, number>>;
}
/** Un golpe que ya se aplicó, con lo que hace falta para rehacerlo si alguien reacciona. */
export interface GolpeRecibido {
  /** En qué turno del combate fue. */
  turno: string;
  /** El participante que pegó. */
  deId: string;
  de: string;
  /** Los d20 que salieron y con qué modo. */
  d20: number[];
  modo: Modo;
  natural: number;
  total: number;
  ca: number;
  critico: boolean;
  /** El daño que recibió, ya con sus resistencias; y lo que habría sido sin el crítico. */
  danio: number;
  sinCritico: number;
  tipo: string;
  /** Le pegó de lejos. */
  lejos: boolean;
  /** Cómo estaba antes. */
  antes: {
    pv: number;
    temp: number;
    condiciones: string[];
    concentracion: string | null;
    furia?: Efectos["furia"];
    /** Los conjuros suyos que tenían otros encima (los pierden si deja de concentrarse). */
    sostiene: { quien: string; conjuro: ConjuroActivo }[];
  };
  /** Los PV con los que quedó. */
  quedo: number;
  /** Lo dejó a 0 PV. */
  cayo: boolean;
}
export interface Forma {
  nombre: string;
  pv: number;
  pvMax: number;
  ca: number;
  velocidad: number;
  /** Lo que nada, si es una bestia que nada. */
  nado?: number;
  ataque: { nombre: string; bono: number; danio: string; tipo: string };
}

/** Lo activo, en palabras: "en furia", "en forma de Lobo (PV 9/11, CA 13)"… */
export function textoEfectos(e: Efectos): string[] {
  return [
    e.sorprendido && "sorprendido: pierde su primer turno",
    e.conjuros?.length && `con ${e.conjuros.map((x) => x.nombre).join(", ")}`,
    e.escudo && "Escudo: +5 a la CA",
    e.guardian && `guardián arcano (${e.guardian.pv}/${e.guardian.max} PV)`,
    e.portento?.length && `portento: ${e.portento.join(" y ")}`,
    e.proxima?.length && `próxima tirada: ${e.proxima.map((x) => x.por).join(", ")}`,
    e.dado_fijo && `su próximo d20 es un ${e.dado_fijo} (Portento)`,
    e.contra?.length && `ventaja contra uno (${e.contra.map((x) => x.por).join(", ")})`,
    e.sigilo && "ventaja en Sigilo",
    e.saber && `Conocimiento de las edades: sabe ${e.saber.replace("habilidad:", "").replaceAll("_", " ")}`,
    e.provocado && "provocado: ataca a los demás con desventaja",
    e.distraido && "distraído: el próximo ataque de otro tiene ventaja",
    e.companero &&
      `compañero animal: ${e.companero.nombre} (PV ${e.companero.pv}/${e.companero.pvMax}, CA ${e.companero.ca}; ${e.companero.ataque.nombre} +${e.companero.ataque.bono}, ${e.companero.ataque.danio} ${e.companero.ataque.tipo})`,
    e.furia && "en furia",
    e.arma_sagrada && `arma sagrada (+${e.arma_sagrada.bono} al ataque)`,
    e.forma &&
      `en forma de ${e.forma.nombre} (PV ${e.forma.pv}/${e.forma.pvMax}, CA ${e.forma.ca}; ${e.forma.ataque.nombre} +${e.forma.ataque.bono}, ${e.forma.ataque.danio} ${e.forma.ataque.tipo})`,
    e.inspiracion_bardica && `inspiración bárdica (d${e.inspiracion_bardica})`,
    e.temerario && "ataque temerario: lo atacan con ventaja",
    e.esquiva && "esquivando: lo atacan con desventaja",
    e.escondido && `escondido (Sigilo ${e.escondido})`,
    e.preparada && `preparó: ${e.preparada}`,
    e.montura &&
      `${e.montura.montado ? "montado en" : "tiene cerca su montura:"} ${e.montura.nombre} (PV ${e.montura.pv}/${e.montura.pvMax}, CA ${e.montura.ca}, ${e.montura.velocidad} pies)${e.montura.esquiva ? ", que esquiva" : ""}`,
    e.luz && `alumbra con ${FUENTES_DE_LUZ[e.luz].nombre}`,
  ].filter((x): x is string => !!x);
}

/** Lo que dura una pelea: se termina con ella (y con el descanso). */
export const EFECTOS_DE_COMBATE = [
  "furia",
  "arma_sagrada",
  "temerario",
  "esquiva",
  "carrera",
  "una_vez",
  "este_turno",
  "destrabado",
  "escondido",
  "tapado",
  "preparada",
  "escudo",
  "dos_armas",
  "ca_extra",
  "fauces",
  "sorprendido",
  "golpe_recibido",
  "contra",
  "tiradas",
  "dado_danio",
  "agil",
] as const;
