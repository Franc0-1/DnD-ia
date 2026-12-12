import { db } from "@/modulos/db";
import {
  ATRIBUTOS,
  conjurosPreparados,
  ErrorReglas,
  modificador,
  nivelMaximoDeConjuro,
  NOMBRE_ATRIBUTO,
  nivelPorXp,
  queTraeElNivel,
  reconocerClase,
  rngDelSistema,
  subirNivel,
  type Atributo,
  type EleccionNivel,
  type EstadoElecciones,
  type Rng,
} from "@/modulos/reglas";
import { buscarConjuro, CONJUROS } from "./conjuros";
import { ErrorImportacion } from "./pdf";

/** "Luz (truco)" → "Luz": así se anotan los trucos (y el Arcano místico) en la ficha. */
export const nombreDeConjuro = (c: string) => c.replace(/ \((truco|arcano místico)\)$/, "");
const esTruco = (c: string) => c.endsWith(" (truco)");
const canonico = (c: string) => buscarConjuro(nombreDeConjuro(c))?.nombre ?? c;

/** Lo que ya tiene, para no repetir elecciones y para sus requisitos. */
const estadoDe = (p: {
  competencias: string[];
  rasgos: string[] | null;
  conjuros: string[];
}): EstadoElecciones => ({
  competencias: p.competencias,
  rasgos: p.rasgos ?? [],
  trucos: p.conjuros.filter(esTruco).map(canonico),
});

const porNivel = (a: { nivel: number; nombre: string }, b: { nivel: number; nombre: string }) =>
  a.nivel - b.nivel || a.nombre.localeCompare(b.nombre);

/** Lo que trae el próximo nivel, con los conjuros que puede elegir. null si todavía no le alcanza la XP. */
export type Subida = ReturnType<typeof queTraeElNivel> & {
  /** Niveles que le alcanzan con su XP: se suben de a uno, cada uno con sus elecciones. */
  pendientes: number;
  opciones: { trucos: string[]; conjuros: { nombre: string; nivel: number }[]; arcano: string[] };
};

export function subidaDe(p: {
  clase: string;
  nivel: number;
  xp: number;
  subclase: string | null;
  atributos: Record<Atributo, number>;
  conjuros: string[];
  competencias: string[];
  rasgos: string[] | null;
}): Subida | null {
  if (p.nivel >= 20 || nivelPorXp(p.xp) <= p.nivel || !reconocerClase(p.clase)) return null;
  const t = queTraeElNivel({ ...p, estado: estadoDe(p) });
  const ya = new Set(p.conjuros.map(canonico));
  const libres = CONJUROS.filter(
    (c) => !ya.has(c.nombre) && (t.magia.deCualquierClase || c.clases.includes(t.clase)),
  ).sort(porNivel);
  return {
    ...t,
    pendientes: nivelPorXp(p.xp) - p.nivel,
    opciones: {
      trucos: t.magia.trucos ? libres.filter((c) => c.nivel === 0).map((c) => c.nombre) : [],
      conjuros: t.magia.conjuros
        ? libres
            .filter((c) => c.nivel >= 1 && c.nivel <= t.magia.nivelMaximo)
            .map(({ nombre, nivel }) => ({ nombre, nivel }))
        : [],
      arcano: t.magia.arcano ? libres.filter((c) => c.nivel === t.magia.arcano).map((c) => c.nombre) : [],
    },
  };
}

/** Clérigo, druida y paladín preparan cada día conjuros de toda su lista: cuántos, de qué nivel y cuáles tiene. */
export type Preparacion = {
  cuantos: number;
  nivelMaximo: number;
  opciones: { nombre: string; nivel: number }[];
  preparados: string[];
};

export function preparacionDe(p: {
  clase: string;
  nivel: number;
  atributos: Record<Atributo, number>;
  conjuros: string[];
}): Preparacion | null {
  const clase = reconocerClase(p.clase);
  const mods = Object.fromEntries(ATRIBUTOS.map((a) => [a, modificador(p.atributos[a])])) as Record<
    Atributo,
    number
  >;
  const cuantos = clase && conjurosPreparados(clase, p.nivel, mods);
  if (!clase || !cuantos) return null;
  const nivelMaximo = nivelMaximoDeConjuro(clase, p.nivel);
  return {
    cuantos,
    nivelMaximo,
    opciones: CONJUROS.filter((c) => c.clases.includes(clase) && c.nivel >= 1 && c.nivel <= nivelMaximo)
      .sort(porNivel)
      .map(({ nombre, nivel }) => ({ nombre, nivel })),
    preparados: p.conjuros.filter((c) => !esTruco(c)).map(canonico),
  };
}

/** Cambia los conjuros preparados (los trucos quedan). Fuera de combate: es lo que se hace al descansar. */
export async function prepararConjuros(perfilId: string, codigoSala: string, nombres: string[]) {
  return db().begin(async (tx) => {
    const [p] = await tx`select p.*,
        exists (select 1 from combate co where co.campania_id = p.campania_id and co.estado = 'activo') as en_combate
      from personaje p join campania c on c.id = p.campania_id
      where c.codigo_sala = ${codigoSala} and c.deleted_at is null and p.perfil_id = ${perfilId}
        and p.estado <> 'muerto' for update of p`;
    if (!p) throw new ErrorImportacion("Todavía no tenés personaje en esta sala.");
    const atributos = Object.fromEntries(ATRIBUTOS.map((a) => [a, p[a]])) as Record<Atributo, number>;
    const prep = preparacionDe({ clase: p.clase, nivel: p.nivel, atributos, conjuros: p.conjuros });
    if (!prep) throw new ErrorImportacion("Tu clase no prepara conjuros cada día.");
    if (p.en_combate) throw new ErrorImportacion("En pleno combate no se cambian: esperá a que termine.");
    const elegidos = [...new Set(nombres.map(canonico))];
    if (elegidos.length > prep.cuantos)
      throw new ErrorImportacion(`Podés tener ${prep.cuantos} preparados, no ${elegidos.length}.`);
    for (const n of elegidos)
      if (!prep.opciones.some((o) => o.nombre === n))
        throw new ErrorImportacion(`"${n}" no es un conjuro de tu lista de nivel 1 a ${prep.nivelMaximo}.`);
    // shortcut: no lleva la cuenta de los descansos; se cambian fuera de combate, como acuerden con el DM
    await tx`update personaje set conjuros = ${[...p.conjuros.filter(esTruco), ...elegidos]},
        version = version + 1, updated_at = now()
      where id = ${p.id}`;
    return { preparados: elegidos };
  });
}

/**
 * El jugador sube su personaje un nivel con lo que eligió en la ficha. Queda en el registro de la mesa,
 * así el DM y el grupo se enteran.
 */
export async function subirDeNivel(
  perfilId: string,
  codigoSala: string,
  eleccion: EleccionNivel,
  rng: Rng = rngDelSistema,
) {
  return db().begin(async (tx) => {
    const [p] = await tx`select p.* from personaje p join campania c on c.id = p.campania_id
      where c.codigo_sala = ${codigoSala} and c.deleted_at is null and p.perfil_id = ${perfilId}
        and p.estado <> 'muerto' for update of p`;
    if (!p) throw new ErrorImportacion("Todavía no tenés personaje en esta sala.");
    const atributos = Object.fromEntries(ATRIBUTOS.map((a) => [a, p[a]])) as Record<Atributo, number>;
    let r;
    try {
      r = subirNivel(
        {
          clase: p.clase,
          nivel: p.nivel,
          xp: p.xp,
          subclase: p.subclase,
          atributos,
          estado: estadoDe({ competencias: p.competencias, rasgos: p.rasgos, conjuros: p.conjuros }),
        },
        eleccion,
        rng,
      );
    } catch (e) {
      if (e instanceof ErrorReglas) throw new ErrorImportacion(e.message);
      throw e;
    }
    // Los conjuros nuevos, del catálogo: de su clase (o de cualquiera, con Secretos mágicos), del nivel que le toca.
    const ya = new Set(p.conjuros.map(canonico));
    const delCatalogo = (nombre: string, que: "truco" | "conjuro" | "arcano") => {
      const c = buscarConjuro(nombre);
      const [min, max] =
        que === "truco"
          ? [0, 0]
          : que === "arcano"
            ? [r.magia.arcano!, r.magia.arcano!]
            : [1, r.magia.nivelMaximo];
      const como =
        que === "truco"
          ? "un truco"
          : min === max
            ? `un conjuro de nivel ${min}`
            : `un conjuro de nivel ${min} a ${max}`;
      if (
        !c ||
        c.nivel < min ||
        c.nivel > max ||
        (!(que === "conjuro" && r.magia.deCualquierClase) && !c.clases.includes(r.clase))
      )
        throw new ErrorImportacion(`"${nombre}" no es ${como} que pueda aprender un ${r.clase}.`);
      if (ya.has(c.nombre)) throw new ErrorImportacion(`Ya tenés ${c.nombre}.`);
      return c.nombre;
    };
    const nuevos = [
      ...r.trucos.map((t) => `${delCatalogo(t, "truco")} (truco)`),
      ...r.conjuros.map((c) => delCatalogo(c, "conjuro")),
      ...(r.arcano ? [`${delCatalogo(r.arcano, "arcano")} (arcano místico)`] : []),
    ];
    // Inconsciente sigue en 0: los PV nuevos suben el máximo, no lo despiertan.
    await tx`update personaje set nivel = ${r.nivel}, fue = ${r.atributos.fue}, des = ${r.atributos.des},
        con = ${r.atributos.con}, intel = ${r.atributos.intel}, sab = ${r.atributos.sab}, car = ${r.atributos.car},
        pv_max = pv_max + ${r.pvGanados},
        pv_actual = case when estado = 'consciente' then least(pv_actual + ${r.pvGanados},
          case when agotamiento >= 4 then greatest(1, (pv_max + ${r.pvGanados}) / 2) else pv_max + ${r.pvGanados} end)
          else pv_actual end,
        subclase = ${r.subclase}, rasgos = ${tx.json([...((p.rasgos as string[]) ?? []), ...r.rasgos])},
        conjuros = ${[...p.conjuros, ...nuevos]},
        competencias = ${[...new Set([...p.competencias, ...r.competencias])]},
        version = version + 1, updated_at = now()
      where id = ${p.id}`;
    const mejoras = ATRIBUTOS.filter((a) => r.atributos[a] !== atributos[a]).map(
      (a) => `${NOMBRE_ATRIBUTO[a]} ${r.atributos[a]}`,
    );
    const extra = [
      ...mejoras,
      ...(r.subclase !== p.subclase ? [r.subclase] : []),
      ...r.rasgos.filter((x) => x.startsWith("Dote: ")).map((x) => x.split(":").slice(0, 2).join(":")),
      ...(nuevos.length ? [`aprendió ${nuevos.map(nombreDeConjuro).join(", ")}`] : []),
    ];
    const texto = `${p.nombre} subió a nivel ${r.nivel}: +${r.pvGanados} PV${r.tirado ? ` (sacó ${r.tirado} en el d${r.caras})` : ""}${extra.length ? `, ${extra.join(", ")}` : ""}`;
    await tx`insert into evento (campania_id, tipo, actor, datos) values (${p.campania_id}, 'nivel', ${p.id},
      ${tx.json({ texto })})`;
    return { ...r, texto };
  });
}
