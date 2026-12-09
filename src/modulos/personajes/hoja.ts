import { db } from "@/modulos/db";
import {
  ATRIBUTOS,
  bonoCompetencia,
  calcularFicha,
  esAtributo,
  esHabilidad,
  HABILIDADES,
  modificador,
  NOMBRE_ATRIBUTO,
  NOMBRE_HABILIDAD,
  rngDelSistema,
  tirarD20,
  type Atributo,
  type Ficha,
  type Habilidad,
  type Rng,
  type TiradaD20,
} from "@/modulos/reglas";
import { ErrorImportacion } from "./pdf";

export type Tirable =
  | { tipo: "habilidad"; habilidad: Habilidad }
  | { tipo: "salvacion"; atributo: Atributo }
  | { tipo: "atributo"; atributo: Atributo };

export interface Hoja {
  id: string;
  nombre: string;
  raza: string;
  clase: string;
  nivel: number;
  pvActual: number;
  pvMax: number;
  pvTemp: number;
  /** consciente, inconsciente o muerto. */
  estado: string;
  ca: number;
  velocidad: number;
  ficha: Ficha;
  calculo: ReturnType<typeof calcularFicha>;
}

/** Arma la ficha del motor de reglas desde la columna `competencias` (salvacion:, habilidad:, pericia:). */
export function fichaDesdeFila(
  nivel: number,
  atributos: Record<Atributo, number>,
  competencias: string[],
): Ficha {
  const con = (prefijo: string) =>
    competencias.filter((c) => c.startsWith(prefijo)).map((c) => c.slice(prefijo.length));
  return {
    nivel,
    atributos,
    salvacionesCompetentes: con("salvacion:").filter(esAtributo),
    habilidadesCompetentes: con("habilidad:").filter(esHabilidad),
    pericias: con("pericia:").filter(esHabilidad),
  };
}

/** Qué se tira, con qué bono y de dónde sale ese bono (para explicárselo al jugador). */
export function bonoDeTirada(f: Ficha, t: Tirable) {
  const atributo = t.tipo === "habilidad" ? HABILIDADES[t.habilidad] : t.atributo;
  const mod = modificador(f.atributos[atributo]);
  const prof = bonoCompetencia(f.nivel);
  const veces =
    t.tipo === "habilidad"
      ? f.pericias?.includes(t.habilidad)
        ? 2
        : f.habilidadesCompetentes.includes(t.habilidad)
          ? 1
          : 0
      : t.tipo === "salvacion" && f.salvacionesCompetentes.includes(t.atributo)
        ? 1
        : 0;
  const signo = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
  const partes = [`${NOMBRE_ATRIBUTO[atributo]} ${signo(mod)}`];
  if (veces === 1) partes.push(`competencia +${prof}`);
  if (veces === 2) partes.push(`pericia +${2 * prof}`);
  const nombre =
    t.tipo === "habilidad"
      ? NOMBRE_HABILIDAD[t.habilidad]
      : t.tipo === "salvacion"
        ? `Salvación de ${NOMBRE_ATRIBUTO[t.atributo]}`
        : NOMBRE_ATRIBUTO[t.atributo];
  return { nombre, atributo, bono: mod + veces * prof, desglose: partes.join(" + ") };
}

async function filaPersonaje(perfilId: string, codigoSala: string) {
  const [p] = await db()`select p.*, c.id as campania_id from personaje p
    join campania c on c.id = p.campania_id
    where c.codigo_sala = ${codigoSala} and c.deleted_at is null
      and p.perfil_id = ${perfilId} and p.estado <> 'muerto'`;
  return p;
}

/** La hoja del jugador en esa sala, o null si todavía no tiene personaje. */
export async function verHoja(perfilId: string, codigoSala: string): Promise<Hoja | null> {
  const p = await filaPersonaje(perfilId, codigoSala);
  if (!p) return null;
  const atributos = Object.fromEntries(ATRIBUTOS.map((a) => [a, p[a]])) as Record<Atributo, number>;
  const ficha = fichaDesdeFila(p.nivel, atributos, p.competencias);
  return {
    id: p.id,
    nombre: p.nombre,
    raza: p.raza,
    clase: p.clase,
    nivel: p.nivel,
    pvActual: p.pv_actual,
    pvMax: p.pv_max,
    pvTemp: p.pv_temp,
    estado: p.estado,
    ca: p.ca,
    velocidad: p.velocidad,
    ficha,
    calculo: calcularFicha(ficha),
  };
}

export interface ResultadoTirada {
  nombre: string;
  bono: number;
  desglose: string;
  tirada: TiradaD20;
}

/** Tira en el servidor (el jugador no elige el dado) y lo deja en el registro de la campaña. */
export async function tirarDesdeHoja(
  perfilId: string,
  codigoSala: string,
  que: Tirable,
  rng: Rng = rngDelSistema,
): Promise<ResultadoTirada> {
  const p = await filaPersonaje(perfilId, codigoSala);
  if (!p) throw new ErrorImportacion("Todavía no tenés personaje en esta sala.");
  const atributos = Object.fromEntries(ATRIBUTOS.map((a) => [a, p[a]])) as Record<Atributo, number>;
  const { nombre, bono, desglose } = bonoDeTirada(fichaDesdeFila(p.nivel, atributos, p.competencias), que);
  const tirada = tirarD20(bono, "normal", rng);
  await db()`insert into evento (campania_id, tipo, actor, datos) values (${p.campania_id}, 'tirada', ${p.id},
    ${db().json({ que, nombre, bono, d20: tirada.d20, natural: tirada.natural, total: tirada.total })})`;
  return { nombre, bono, desglose, tirada };
}
