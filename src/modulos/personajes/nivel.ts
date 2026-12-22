import { db } from "@/modulos/db";
import {
  ATRIBUTOS,
  clasesDe,
  conjurosPreparados,
  enClase,
  ErrorReglas,
  faltaParaMulticlase,
  leerLineaDeAtaque,
  modificador,
  nivelMaximoDeConjuro,
  NOMBRE_ATRIBUTO,
  NOMBRE_CLASE,
  nivelPorXp,
  queTraeElNivel,
  reconocerClase,
  rngDelSistema,
  subirNivel,
  type Atributo,
  type Clase,
  type ConClases,
  type EleccionNivel,
  type EstadoElecciones,
  type Rng,
} from "@/modulos/reglas";
import { buscarConjuro, CONJUROS } from "./conjuros";
import { ajustarCa, anotarPuesto } from "./equipo";
import { ErrorImportacion } from "./pdf";
import { ataqueDelManual } from "./permitido";
import { QUE_HACE } from "./que-hacen";

// En la ficha un truco va como "Luz (truco)" y el Arcano místico igual. Con multiclase, los de una clase sumada
// llevan además la suya: "Escudo (mago)", "Luz (truco, mago)". Sin clase, son de la primera.
const MARCA = new RegExp(
  ` \\((?:(truco|arcano místico)(?:, )?)?(${Object.values(NOMBRE_CLASE).join("|")})?\\)$`,
);
export const nombreDeConjuro = (c: string) => c.replace(MARCA, "");
const esTruco = (c: string) => MARCA.exec(c)?.[1] === "truco";
/** La clase sumada de la que es (su nombre), o undefined si es de la primera. */
export const claseDelConjuro = (c: string) => MARCA.exec(c)?.[2];
/** Cómo se anota un conjuro de esa clase en la ficha de `p`. */
export function anotarConjuro(p: ConClases, clase: Clase, nombre: string, que?: "truco" | "arcano místico") {
  const marca = [que, clase !== reconocerClase(p.clase) && NOMBRE_CLASE[clase]].filter(Boolean).join(", ");
  return marca ? `${nombre} (${marca})` : nombre;
}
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

/** Un conjuro para elegir, con lo que hace en una línea. */
export type OpcionConjuro = { nombre: string; nivel: number; queHace?: string };
const comoOpcion = ({ nombre, nivel }: OpcionConjuro): OpcionConjuro => ({
  nombre,
  nivel,
  queHace: QUE_HACE.get(nombre),
});

/** Lo que trae el próximo nivel, con los conjuros que puede elegir. null si todavía no le alcanza la XP. */
export type Subida = ReturnType<typeof queTraeElNivel> & {
  /** Niveles que le alcanzan con su XP: se suben de a uno, cada uno con sus elecciones. */
  pendientes: number;
  opciones: { trucos: OpcionConjuro[]; conjuros: OpcionConjuro[]; arcano: OpcionConjuro[] };
};

type ParaSubir = ConClases & {
  xp: number;
  atributos: Record<Atributo, number>;
  conjuros: string[];
  competencias: string[];
  rasgos: string[] | null;
};

/** `en`: la clase en la que subiría (la primera, si no se dice). */
export function subidaDe(p: ParaSubir, en?: Clase): Subida | null {
  if (p.nivel >= 20 || nivelPorXp(p.xp) <= p.nivel || !reconocerClase(p.clase)) return null;
  const t = queTraeElNivel({ ...p, estado: estadoDe(p) }, en);
  const ya = new Set(p.conjuros.map(canonico));
  const libres = CONJUROS.filter(
    (c) => !ya.has(c.nombre) && (t.magia.deCualquierClase || c.clases.includes(t.clase)),
  ).sort(porNivel);
  return {
    ...t,
    pendientes: nivelPorXp(p.xp) - p.nivel,
    opciones: {
      trucos: t.magia.trucos ? libres.filter((c) => c.nivel === 0).map(comoOpcion) : [],
      conjuros: t.magia.conjuros
        ? libres.filter((c) => c.nivel >= 1 && c.nivel <= t.magia.nivelMaximo).map(comoOpcion)
        : [],
      arcano: t.magia.arcano ? libres.filter((c) => c.nivel === t.magia.arcano).map(comoOpcion) : [],
    },
  };
}

/** Las otras clases en las que puede subir (las que ya sumó y las nuevas), y lo que le falta para las demás. */
export type Multiclase = { opciones: Subida[]; faltan: { clase: Clase; falta: string[] }[] };

/** null si no puede subir de nivel. Va aparte de la hoja: son muchos conjuros y solo los usa la ficha. */
export async function verMulticlase(perfilId: string, codigoSala: string): Promise<Multiclase | null> {
  const [f] = await db()`select p.* from personaje p join campania c on c.id = p.campania_id
    where c.codigo_sala = ${codigoSala} and c.deleted_at is null and p.perfil_id = ${perfilId}
      and p.estado <> 'muerto'`;
  if (!f) return null;
  const p = { ...f, atributos: atributosDe(f) } as unknown as ParaSubir;
  if (!subidaDe(p)) return null;
  const r: Multiclase = { opciones: [], faltan: [] };
  for (const clase of Object.keys(NOMBRE_CLASE) as Clase[]) {
    if (clase === reconocerClase(p.clase)) continue;
    const falta = enClase(p, clase).nivel ? [] : faltaParaMulticlase(p, clase, p.atributos);
    if (falta.length) r.faltan.push({ clase, falta });
    else r.opciones.push(subidaDe(p, clase)!);
  }
  // Las que ya tiene, primero.
  r.opciones.sort((a, b) => Number(a.nueva) - Number(b.nueva));
  return r;
}

const atributosDe = (p: Record<string, unknown>) =>
  Object.fromEntries(ATRIBUTOS.map((a) => [a, p[a]])) as Record<Atributo, number>;

/** Clérigo, druida y paladín preparan cada día conjuros de toda su lista: cuántos, de qué nivel y cuáles tiene. */
export type Preparacion = {
  clase: Clase;
  cuantos: number;
  nivelMaximo: number;
  opciones: OpcionConjuro[];
  preparados: string[];
};

/** Una por cada clase suya que prepara (vacío si ninguna). */
export function preparacionesDe(
  p: ConClases & { atributos: Record<Atributo, number>; conjuros: string[] },
): Preparacion[] {
  const mods = Object.fromEntries(ATRIBUTOS.map((a) => [a, modificador(p.atributos[a])])) as Record<
    Atributo,
    number
  >;
  return clasesDe(p).flatMap(({ id: clase, nivel }) => {
    const cuantos = clase && conjurosPreparados(clase, nivel, mods);
    if (!clase || !cuantos) return [];
    const nivelMaximo = nivelMaximoDeConjuro(clase, nivel);
    return {
      clase,
      cuantos,
      nivelMaximo,
      opciones: CONJUROS.filter((c) => c.clases.includes(clase) && c.nivel >= 1 && c.nivel <= nivelMaximo)
        .sort(porNivel)
        .map(comoOpcion),
      preparados: p.conjuros.filter((c) => esPreparadoDe(p, clase, c)).map(canonico),
    };
  });
}

/** Si ese conjuro de la ficha (no un truco) es de los de esa clase. */
const esPreparadoDe = (p: ConClases, clase: Clase, c: string) =>
  !esTruco(c) && claseDelConjuro(c) === (clase === reconocerClase(p.clase) ? undefined : NOMBRE_CLASE[clase]);

/**
 * Cambia los conjuros preparados de una clase (los trucos y los de sus otras clases quedan). Fuera de combate: es lo
 * que se hace al descansar. Sin `clase`, la primera suya que prepara.
 */
export async function prepararConjuros(
  perfilId: string,
  codigoSala: string,
  nombres: string[],
  clase?: Clase,
) {
  return db().begin(async (tx) => {
    const [p] = await tx`select p.*,
        exists (select 1 from combate co where co.campania_id = p.campania_id and co.estado = 'activo') as en_combate
      from personaje p join campania c on c.id = p.campania_id
      where c.codigo_sala = ${codigoSala} and c.deleted_at is null and p.perfil_id = ${perfilId}
        and p.estado <> 'muerto' for update of p`;
    if (!p) throw new ErrorImportacion("Todavía no tenés personaje en esta sala.");
    const pj = { ...p, atributos: atributosDe(p) } as unknown as Parameters<typeof preparacionesDe>[0];
    const prep = preparacionesDe(pj).find((x) => !clase || x.clase === clase);
    if (!prep) throw new ErrorImportacion("Tu clase no prepara conjuros cada día.");
    if (p.en_combate) throw new ErrorImportacion("En pleno combate no se cambian: esperá a que termine.");
    const elegidos = [...new Set(nombres.map(canonico))];
    if (elegidos.length > prep.cuantos)
      throw new ErrorImportacion(`Podés tener ${prep.cuantos} preparados, no ${elegidos.length}.`);
    for (const n of elegidos)
      if (!prep.opciones.some((o) => o.nombre === n))
        throw new ErrorImportacion(`"${n}" no es un conjuro de tu lista de nivel 1 a ${prep.nivelMaximo}.`);
    // shortcut: no lleva la cuenta de los descansos; se cambian fuera de combate, como acuerden con el DM
    await tx`update personaje set conjuros = ${[
      ...p.conjuros.filter((c: string) => !esPreparadoDe(pj, prep.clase, c)),
      ...elegidos.map((n) => anotarConjuro(pj, prep.clase, n)),
    ]},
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
    // Antes de cambiarle nada: qué lleva puesto, para que la CA suba con la Destreza.
    await anotarPuesto(tx, p.id);
    const atributos = atributosDe(p);
    let r;
    try {
      r = subirNivel(
        {
          raza: p.raza,
          clase: p.clase,
          nivel: p.nivel,
          xp: p.xp,
          subclase: p.subclase,
          otras_clases: p.otras_clases,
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
        throw new ErrorImportacion(
          `"${nombre}" no es ${como} que pueda aprender un ${NOMBRE_CLASE[r.clase]}.`,
        );
      if (ya.has(c.nombre)) throw new ErrorImportacion(`Ya tenés ${c.nombre}.`);
      return c.nombre;
    };
    const nuevos = [
      ...r.trucos.map((t) => anotarConjuro(p as never, r.clase, delCatalogo(t, "truco"), "truco")),
      ...r.conjuros.map((c) => anotarConjuro(p as never, r.clase, delCatalogo(c, "conjuro"))),
      ...(r.arcano
        ? [anotarConjuro(p as never, r.clase, delCatalogo(r.arcano, "arcano"), "arcano místico")]
        : []),
    ];
    // Con más competencia o mejores atributos, sus armas pegan mejor (nunca peor que lo que ya tenía anotado).
    const ataques = (p.ataques as string[]).map((linea) => {
      const a = leerLineaDeAtaque(linea);
      const n =
        a &&
        ataqueDelManual(a.nombre, a.danio, {
          clase: p.clase,
          ...r.clases,
          nivel: r.nivel,
          atributos: r.atributos,
          raza: p.raza,
          rasgos: [...((p.rasgos as string[]) ?? []), ...r.rasgos],
        });
      // El estilo de Duelo no cambia el bono, solo el daño.
      const suma = (d: string) => Number(/([+-]\d+)\s*$/.exec(d.replace(/\s/g, ""))?.[1] ?? 0);
      return n && (n.bono > a.bono || (n.bono === a.bono && suma(n.danio) > suma(a.danio))) ? n.linea : linea;
    });
    // Inconsciente sigue en 0: los PV nuevos suben el máximo, no lo despiertan.
    await tx`update personaje set nivel = ${r.nivel}, fue = ${r.atributos.fue}, des = ${r.atributos.des},
        con = ${r.atributos.con}, intel = ${r.atributos.intel}, sab = ${r.atributos.sab}, car = ${r.atributos.car},
        pv_max = pv_max + ${r.pvGanados}, velocidad = velocidad + ${r.piesGanados},
        pv_actual = case when estado = 'consciente' then least(pv_actual + ${r.pvGanados},
          case when agotamiento >= 4 then greatest(1, (pv_max + ${r.pvGanados}) / 2) else pv_max + ${r.pvGanados} end)
          else pv_actual end,
        subclase = ${r.clases.subclase}, otras_clases = ${tx.json(r.clases.otras_clases as never)},
        rasgos = ${tx.json([...((p.rasgos as string[]) ?? []), ...r.rasgos])},
        conjuros = ${[...p.conjuros, ...nuevos]}, ataques = ${ataques},
        competencias = ${[...new Set([...p.competencias, ...r.competencias])]},
        version = version + 1, updated_at = now()
      where id = ${p.id}`;
    const ca = await ajustarCa(tx, p.id);
    const mejoras = ATRIBUTOS.filter((a) => r.atributos[a] !== atributos[a]).map(
      (a) => `${NOMBRE_ATRIBUTO[a]} ${r.atributos[a]}`,
    );
    const extra = [
      ...mejoras,
      ...(r.subclase !== enClase(p as never, r.clase).subclase ? [r.subclase] : []),
      ...(ca !== p.ca ? [`CA ${ca}`] : []),
      ...(r.piesGanados ? [`velocidad ${p.velocidad + r.piesGanados}`] : []),
      ...r.rasgos.filter((x) => x.startsWith("Dote: ")).map((x) => x.split(":").slice(0, 2).join(":")),
      ...(nuevos.length ? [`aprendió ${nuevos.map(nombreDeConjuro).join(", ")}`] : []),
    ];
    const texto = `${p.nombre} subió a nivel ${r.nivel}${r.clases.otras_clases.length ? ` (${NOMBRE_CLASE[r.clase]} ${r.nivelDeClase})` : ""}: +${r.pvGanados} PV${r.tirado ? ` (sacó ${r.tirado} en el d${r.caras})` : ""}${extra.length ? `, ${extra.join(", ")}` : ""}`;
    await tx`insert into evento (campania_id, tipo, actor, datos) values (${p.campania_id}, 'nivel', ${p.id},
      ${tx.json({ texto })})`;
    return { ...r, texto };
  });
}
