import { db } from "@/modulos/db";
import {
  aprendeConjuros,
  ATRIBUTOS,
  clasesDe,
  conjurosPreparados,
  conjurosSiempreListos,
  DEL_PATRON,
  enClase,
  ErrorReglas,
  faltaParaMulticlase,
  leerLineaDeAtaque,
  modificador,
  nivelMaximoDeConjuro,
  NOMBRE_ATRIBUTO,
  NOMBRE_CLASE,
  nivelPorXp,
  PREFIJOS_DE_CONJUROS,
  queTraeElNivel,
  reconocerClase,
  ritualesDeSubclase,
  rngDelSistema,
  subclaseDe,
  subirNivel,
  tieneSubclase,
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
export const esTruco = (c: string) => MARCA.exec(c)?.[1] === "truco";
/** La clase sumada de la que es (su nombre), o undefined si es de la primera. */
export const claseDelConjuro = (c: string) => MARCA.exec(c)?.[2];
/** Cómo se anota un conjuro de esa clase en la ficha de `p`. */
export function anotarConjuro(p: ConClases, clase: Clase, nombre: string, que?: "truco" | "arcano místico") {
  const marca = [que, clase !== reconocerClase(p.clase) && NOMBRE_CLASE[clase]].filter(Boolean).join(", ");
  return marca ? `${nombre} (${marca})` : nombre;
}
export const canonico = (c: string) => buscarConjuro(nombreDeConjuro(c))?.nombre ?? c;

/** Lo que ya tiene, para no repetir elecciones y para sus requisitos. */
export const estadoDe = (p: {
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
export const comoOpcion = ({ nombre, nivel }: OpcionConjuro): OpcionConjuro => ({
  nombre,
  nivel,
  queHace: QUE_HACE.get(nombre),
});

/** Lo que trae el próximo nivel, con los conjuros que puede elegir. null si todavía no le alcanza la XP. */
export type Subida = ReturnType<typeof queTraeElNivel> & {
  /** Niveles que le alcanzan con su XP: se suben de a uno, cada uno con sus elecciones. */
  pendientes: number;
  opciones: { trucos: OpcionConjuro[]; conjuros: OpcionConjuro[]; arcano: OpcionConjuro[] };
  /** Los que aprenden sus conjuros pueden cambiar uno por nivel: cuáles puede dejar y por cuáles. null si no. */
  cambio: { deja: OpcionConjuro[]; aprende: OpcionConjuro[] } | null;
};

/** Caballero y bribón arcanos: sus dos escuelas, y cuántos de sus conjuros pueden ser de otras (uno en el 3, 8, 14 y 20). */
export const escuelasArcanas = (clase: Clase) =>
  clase === "guerrero" ? ["abjuración", "evocación"] : ["encantamiento", "ilusión"];
export const libresArcanos = (nivel: number) => 1 + [8, 14, 20].filter((n) => n <= nivel).length;

/** Los conjuros de esa clase que puede cambiar al llegar a `nivel` en ella, y por cuáles. */
function cambioDe(p: ParaSubir, clase: Clase, nivel: number, ya: ReadonlySet<string>): Subida["cambio"] {
  const arcana =
    clase === "guerrero" || clase === "picaro"
      ? tieneSubclase(p, clase, clase === "guerrero" ? "Caballero arcano" : "Bribón arcano", 3)
      : false;
  if (!arcana && !aprendeConjuros(clase)) return null;
  const deja = p.conjuros
    .filter((c) => esPreparadoDe(p, clase, c))
    .flatMap((c) => buscarConjuro(nombreDeConjuro(c)) ?? [])
    .sort(porNivel);
  if (!deja.length) return null;
  const maximo = nivelMaximoDeConjuro(clase, nivel, arcana);
  const aprende = CONJUROS.filter(
    (c) =>
      c.nivel >= 1 &&
      c.nivel <= maximo &&
      !ya.has(c.nombre) &&
      (arcana
        ? c.clases.includes("mago")
        : c.clases.includes(clase) || delPatron(p, clase).includes(c.nombre)),
  ).sort(porNivel);
  return { deja: deja.map(comoOpcion), aprende: aprende.map(comoOpcion) };
}

/** Valida el cambio y devuelve los conjuros de la ficha con el nuevo en el lugar del que deja. */
function cambiarConjuro(
  p: ParaSubir,
  clase: Clase,
  nivel: number,
  { deja, aprende }: { deja: string; aprende: string },
) {
  const cambio = cambioDe(p, clase, nivel, new Set(yaTiene(p)));
  if (!cambio) throw new ErrorImportacion("Tu clase no cambia conjuros al subir de nivel.");
  const [viejo, nuevo] = [canonico(deja), canonico(aprende)];
  if (!cambio.deja.some((c) => c.nombre === viejo))
    throw new ErrorImportacion(`"${deja}" no es un conjuro de ${NOMBRE_CLASE[clase]} que puedas dejar.`);
  if (!cambio.aprende.some((c) => c.nombre === nuevo))
    throw new ErrorImportacion(`"${aprende}" no es un conjuro que puedas aprender en su lugar.`);
  if (clase === "guerrero" || clase === "picaro") {
    const escuelas = escuelasArcanas(clase);
    const deOtra = (n: string) => !escuelas.includes(buscarConjuro(n)!.escuela);
    const quedan = cambio.deja.filter((c) => c.nombre !== viejo && deOtra(c.nombre)).length;
    if (deOtra(nuevo) && quedan >= libresArcanos(nivel))
      throw new ErrorImportacion(
        `${nuevo} no es de ${escuelas.join(" ni ")}, y ya tenés todos los de otras escuelas que podés.`,
      );
  }
  return p.conjuros.map((c) =>
    esPreparadoDe(p, clase, c) && canonico(c) === viejo ? anotarConjuro(p, clase, nuevo) : c,
  );
}
const yaTiene = (p: ParaSubir) => [
  ...p.conjuros.map(canonico),
  ...conjurosSiempreListos(p).map((c) => c.nombre),
];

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
  const ya = new Set(yaTiene(p));
  const libres = CONJUROS.filter(
    (c) =>
      !ya.has(c.nombre) &&
      (t.magia.deCualquierClase || c.clases.includes(t.clase) || delPatron(p, t.clase).includes(c.nombre)),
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
    cambio: t.nueva ? null : cambioDe(p, t.clase, t.nivelDeClase, ya),
  };
}

/** Los que su patrón le suma a la lista del brujo. */
const delPatron = (p: ConClases, clase: Clase) =>
  (clase === "brujo" && DEL_PATRON[subclaseDe(clase, enClase(p, clase).subclase)?.nombre ?? ""]) || [];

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

export const atributosDe = (p: Record<string, unknown>) =>
  Object.fromEntries(ATRIBUTOS.map((a) => [a, p[a]])) as Record<Atributo, number>;

/**
 * Clérigo, druida y paladín preparan cada día conjuros de toda su lista, y el mago de su libro: cuántos, de qué
 * nivel y cuáles tiene.
 */
export type Preparacion = {
  clase: Clase;
  cuantos: number;
  nivelMaximo: number;
  opciones: OpcionConjuro[];
  preparados: string[];
  /** Un mago que todavía no eligió: por ahora los tiene todos. */
  sinElegir: boolean;
};
type ConConjuros = ConClases & { conjuros: string[]; rasgos?: string[] | null; preparados?: string[] | null };

/** Una por cada clase suya que prepara (vacío si ninguna). */
export function preparacionesDe(p: ConConjuros & { atributos: Record<Atributo, number> }): Preparacion[] {
  const siempre = conjurosSiempreListos(p).map((c) => c.nombre);
  const mods = Object.fromEntries(ATRIBUTOS.map((a) => [a, modificador(p.atributos[a])])) as Record<
    Atributo,
    number
  >;
  return clasesDe(p).flatMap(({ id: clase, nivel }) => {
    const cuantos = clase && conjurosPreparados(clase, nivel, mods);
    if (!clase || !cuantos) return [];
    const nivelMaximo = nivelMaximoDeConjuro(clase, nivel);
    const suyos = p.conjuros.filter((c) => esPreparadoDe(p, clase, c)).map(canonico);
    const mago = clase === "mago";
    return {
      clase,
      cuantos,
      nivelMaximo,
      opciones: CONJUROS.filter((c) =>
        mago
          ? suyos.includes(c.nombre)
          : c.clases.includes(clase) && c.nivel >= 1 && c.nivel <= nivelMaximo && !siempre.includes(c.nombre),
      )
        .sort(porNivel)
        .map(comoOpcion),
      preparados: suyos.filter((c) =>
        mago ? !p.preparados || p.preparados.includes(c) : !siempre.includes(c),
      ),
      sinElegir: mago && !p.preparados,
    };
  });
}

/** Los conjuros que eligió por una dote, su pacto o su subclase ("Conjuro de iniciado: Escudo"). */
export const elegidosPorRasgo = (rasgos: readonly string[]) =>
  PREFIJOS_DE_CONJUROS.flatMap((x) =>
    rasgos.filter((r) => r.startsWith(`${x}: `)).flatMap((r) => r.slice(x.length + 2).split(", ")),
  );

/** Los que tiene en la hoja pero solo puede lanzar como rituales: los de Ritualista y los del libro sin preparar. */
export function ritualesDe(p: ConConjuros): string[] {
  const listos = conjurosListos(p).map(canonico);
  return [...new Set([...p.conjuros.map(canonico), ...ritualesDeSubclase(p)])].filter(
    (c) => !listos.includes(c) && buscarConjuro(c)?.ritual,
  );
}

/**
 * Los conjuros que puede lanzar hoy, como van en la ficha: los suyos (el mago, solo los que preparó de su libro) y los
 * que su subclase le tiene siempre listos.
 */
export function conjurosListos(p: ConConjuros): string[] {
  const deRitual =
    p.rasgos?.flatMap((r) => /^Rituales del libro: (.+)$/.exec(r)?.[1]?.split(", ") ?? []) ?? [];
  const suyos = p.conjuros.filter(
    (c) =>
      !deRitual.includes(canonico(c)) &&
      (!p.preparados ||
        !enClase(p, "mago").nivel ||
        !esPreparadoDe(p, "mago", c) ||
        p.preparados.includes(canonico(c))),
  );
  const ya = suyos.map(canonico);
  return [
    ...suyos,
    ...conjurosSiempreListos(p)
      .filter((c) => !ya.includes(c.nombre))
      .map((c) => anotarConjuro(p, c.clase, c.nombre, c.truco ? "truco" : undefined)),
  ];
}

/** Si ese conjuro de la ficha (no un truco) es de los de esa clase. */
const esPreparadoDe = (p: ConClases & { rasgos?: string[] | null }, clase: Clase, c: string) =>
  !esTruco(c) &&
  MARCA.exec(c)?.[1] !== "arcano místico" &&
  !elegidosPorRasgo(p.rasgos ?? []).includes(canonico(c)) &&
  claseDelConjuro(c) === (clase === reconocerClase(p.clase) ? undefined : NOMBRE_CLASE[clase]);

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
        throw new ErrorImportacion(
          prep.clase === "mago"
            ? `"${n}" no está en tu libro.`
            : `"${n}" no es un conjuro de tu lista de nivel 1 a ${prep.nivelMaximo}.`,
        );
    // shortcut: no lleva la cuenta de los descansos; se cambian fuera de combate, como acuerden con el DM
    if (prep.clase === "mago") {
      await tx`update personaje set preparados = ${elegidos}, version = version + 1, updated_at = now()
        where id = ${p.id}`;
      return { preparados: elegidos };
    }
    await tx`update personaje set conjuros = ${[
      ...p.conjuros.filter((c: string) => !esPreparadoDe(pj, prep.clase, c)),
      ...elegidos.map((n) => anotarConjuro(pj, prep.clase, n)),
    ]},
        version = version + 1, updated_at = now()
      where id = ${p.id}`;
    return { preparados: elegidos };
  });
}

/** Sus ataques anotados, con los números de hoy si son mejores que los que tenía. */
export const ataquesAlDia = (ataques: string[], p: Parameters<typeof ataqueDelManual>[2]) =>
  ataques.map((linea) => {
    const a = leerLineaDeAtaque(linea);
    const n = a && ataqueDelManual(a.nombre, a.danio, p);
    // El estilo de Duelo no cambia el bono, solo el daño.
    const suma = (d: string) => Number(/([+-]\d+)\s*$/.exec(d.replace(/\s/g, ""))?.[1] ?? 0);
    return n && (n.bono > a.bono || (n.bono === a.bono && suma(n.danio) > suma(a.danio))) ? n.linea : linea;
  });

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
        (!(que === "conjuro" && r.magia.deCualquierClase) &&
          !c.clases.includes(r.clase) &&
          !delPatron(p as never, r.clase).includes(c.nombre))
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
    if (nuevos.some((c) => eleccion.cambio && canonico(c) === canonico(eleccion.cambio.aprende)))
      throw new ErrorImportacion(`${eleccion.cambio!.aprende} ya lo elegiste entre los nuevos.`);
    const suyos = eleccion.cambio
      ? cambiarConjuro(p as never, r.clase, r.nivelDeClase, eleccion.cambio)
      : (p.conjuros as string[]);
    // Con más competencia o mejores atributos, sus armas pegan mejor (nunca peor que lo que ya tenía anotado).
    const ataques = ataquesAlDia(p.ataques, {
      clase: p.clase,
      ...r.clases,
      nivel: r.nivel,
      atributos: r.atributos,
      raza: p.raza,
      rasgos: [...((p.rasgos as string[]) ?? []), ...r.rasgos],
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
        conjuros = ${[...suyos, ...nuevos]}, ataques = ${ataques},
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
      ...(eleccion.cambio
        ? [`cambió ${canonico(eleccion.cambio.deja)} por ${canonico(eleccion.cambio.aprende)}`]
        : []),
    ];
    const texto = `${p.nombre} subió a nivel ${r.nivel}${r.clases.otras_clases.length ? ` (${NOMBRE_CLASE[r.clase]} ${r.nivelDeClase})` : ""}: +${r.pvGanados} PV${r.tirado ? ` (sacó ${r.tirado} en el d${r.caras})` : ""}${extra.length ? `, ${extra.join(", ")}` : ""}`;
    await tx`insert into evento (campania_id, tipo, actor, datos) values (${p.campania_id}, 'nivel', ${p.id},
      ${tx.json({ texto })})`;
    return { ...r, texto };
  });
}
