import "server-only";
import { z } from "zod";
import { db } from "@/modulos/db";
import { ErrorSala } from "@/modulos/campania";
import type { Conjuro } from "@/modulos/personajes";
import {
  alcanzables,
  criaturasDe,
  curar,
  distanciaPies,
  entero,
  esPared,
  FAMILIARES_DE_LA_CADENA,
  INVOCACIONES,
  nombreCasilla,
  ORDENES,
  pasoHacia,
  repartir,
  rngDelSistema,
  tieneSubclase,
  bonoCompetencia,
  tirar,
  type Aliado,
  type Casilla,
  type Criatura,
  type Mandato,
} from "@/modulos/reglas";
import {
  ALCANCE_CUERPO_A_CUERPO,
  buscar,
  cargar,
  combateActivo,
  enPie,
  esEnemigo,
  gastarAccion,
  genteDe,
  guardarEfectosDe,
  guardarExpiran,
  ocupadas,
  puedeReaccionar,
  gastarReaccion,
  restantes,
  seLeAcerca,
  verFin,
  type Combate,
  type DatosMonstruo,
  type Participante,
} from "./combate";
import { alcanceDe, ataquesDe, golpear, irA, jugarEnemigo, type Resultado } from "./enemigos";
import {
  dados,
  efectosDe,
  ErrorHerramienta,
  guardarEfectos,
  guardarVida,
  herramienta,
  nombrePersonaje,
  normalizar,
  personaje,
  vidaDe,
  type Contexto,
} from "./herramienta";
import { textoCasillas } from "./zonas";

// Las criaturas que pelean para un personaje: las que trae un conjuro, el familiar y el compañero animal. Viven en los
// efectos del dueño (`criaturas`, `companero`) y, en la pelea, además tienen su ficha y su turno.

type Pj = Record<string, unknown>;

export const duenoDe = (co: Combate, p: Participante) =>
  [...co.participantes.values()].find((x) => x.personajeId === p.aliado?.dueno);
export const esFamiliar = (p: Participante) => p.aliado?.conjuro === "Encontrar familiar";
/** Por su cuenta no ataca: el familiar, y el compañero animal (se lo manda el explorador con su acción). */
const soloAcompania = (p: Participante) => !p.aliado!.criatura || esFamiliar(p);
export const companeroEnPelea = (co: Combate, dueno: Participante) =>
  [...co.participantes.values()].find((p) => p.aliado?.dueno === dueno.personajeId && !p.aliado?.criatura);

/** Las órdenes que entiende. */
export const ordenesDe = (p: Participante): Mandato["que"][] =>
  esFamiliar(p) ? ["ayudar", "proteger", "quieto"] : ["atacar", "proteger", "quieto"];

/** "Lobo de Ana", o con número si hay más de uno. */
function nombrar(base: string, cantidad: number, usados: Set<string>) {
  const nombres: string[] = [];
  for (let n = 1; nombres.length < cantidad; n++) {
    const x = cantidad === 1 && n === 1 ? base : `${base} ${n}`;
    if (usados.has(x)) continue;
    usados.add(x);
    nombres.push(x);
  }
  return nombres;
}

export const CON_CRIATURAS = {
  criaturas: z
    .array(
      z.object({
        monstruo: z
          .string()
          .min(1)
          .describe("Del catálogo: 'lobo', 'esqueleto', 'búho', 'objeto animado grande'"),
        cantidad: z
          .number()
          .int()
          .min(1)
          .max(32)
          .optional()
          .describe("Sin el dato, todas las que trae el conjuro"),
      }),
    )
    .max(6)
    .optional()
    .describe(
      "Solo los conjuros que traen criaturas (Conjurar animales, Reanimar a los muertos, Encontrar familiar, Animar los objetos…): cuáles. En combate aparecen cerca de 'donde', o de quien lo lanza",
    ),
  renovar: z
    .boolean()
    .default(false)
    .describe(
      "Reanimar a los muertos o Crear muerto viviente para seguir controlando a los que ya tiene, en vez de crear otros",
    ),
};

/** El conjuro trae criaturas: quedan con el personaje y, si hay pelea, entran con su propia iniciativa. */
export async function invocar(
  c: Contexto,
  nombre: string,
  cj: Conjuro,
  nivel: number,
  e: { criaturas?: { monstruo: string; cantidad?: number }[]; renovar: boolean; donde?: string },
) {
  const def = INVOCACIONES[cj.nombre];
  if (!def) return null;
  const pj = await personaje(c, nombre);
  const ef = { ...efectosDe(pj) };
  let suyas = criaturasDe(pj);
  if (e.renovar) {
    if (!def.renueva) throw new ErrorHerramienta(`${cj.nombre} no se renueva así: pasá 'criaturas'.`);
    let quedan = def.renueva(nivel);
    const siguen: string[] = [];
    suyas = suyas.map((x) => {
      if (x.conjuro !== cj.nombre || quedan <= 0) return x;
      quedan--;
      siguen.push(x.nombre);
      return { ...x, vence: false };
    });
    if (!siguen.length)
      throw new ErrorHerramienta(`${nombre} no tiene a nadie de ${cj.nombre} para controlar.`);
    await guardarEfectos(c, pj.id as string, { ...ef, criaturas: suyas });
    return { siguen_bajo_su_control: siguen, efecto: "un día más" };
  }
  const catalogo = (await c.tx`select slug, nombre, tipo, vd, datos from monstruo`).map((m) => ({
    slug: m.slug as string,
    nombre: m.nombre as string,
    tipo: m.tipo as string,
    vd: Number(m.vd),
    datos: m.datos as DatosMonstruo,
  }));
  const deLaCadena = ((pj.rasgos as string[] | null) ?? []).some((x) =>
    /pacto de la cadena|pact of the chain/i.test(x),
  );
  const puede = catalogo.filter(
    (m) =>
      def.cuantas(m, nivel) > 0 &&
      (deLaCadena || cj.nombre !== "Encontrar familiar" || !FAMILIARES_DE_LA_CADENA.includes(m.slug)),
  );
  const opciones = `Pueden ser (cuántas): ${puede.map((m) => `${m.nombre} (${def.cuantas(m, nivel)})`).join(", ")}.`;
  if (!e.criaturas?.length)
    throw new ErrorHerramienta(`Preguntale a ${nombre} qué trae y pasalo en 'criaturas'. ${opciones}`);
  const pedidas = e.criaturas.map((x) => {
    const n = normalizar(x.monstruo);
    const m = puede.find((y) =>
      [normalizar(y.nombre), y.slug].some((k) => k === n || `${k}s` === n || `${k}es` === n),
    );
    if (!m)
      throw new ErrorHerramienta(`"${x.monstruo}" no viene con ${cj.nombre} a nivel ${nivel}. ${opciones}`);
    return { m, cantidad: x.cantidad };
  });
  // Esclavos no muertos (nigromante 6): una más, con más vida y golpes más fuertes.
  const nigromante =
    cj.nombre === "Reanimar a los muertos" && tieneSubclase(pj as never, "mago", "Escuela de Nigromancia", 6);
  const son = repartir(cj.nombre, nivel, pedidas, nigromante ? 1 : 0);
  if (typeof son === "string") throw new ErrorHerramienta(`${son}. ${opciones}`);

  // El familiar es uno solo: el nuevo reemplaza al que tenía. Y las de este mismo conjuro, si lo sostenía, se fueron.
  const seVan = suyas.filter(
    (x) =>
      (cj.nombre === "Encontrar familiar" && x.conjuro === cj.nombre) ||
      (cj.concentracion && x.conjuro === cj.nombre),
  );
  suyas = suyas.filter((x) => !seVan.includes(x));
  const co = await cargar(c.tx, c.campaniaId, true);
  if (co)
    for (const p of co.participantes.values())
      if (p.aliado && seVan.some((x) => x.id === p.aliado!.criatura)) await seVa(c, p);
  const usados = new Set([
    ...suyas.map((x) => x.nombre),
    ...[...(co?.participantes.values() ?? [])].map((x) => x.nombre),
  ]);
  const nuevas = pedidas.flatMap(({ m }, i) => {
    const pv = m.datos.pv + (nigromante ? (pj.nivel as number) : 0);
    return nombrar(`${m.nombre} de ${nombre}`, son[i]!, usados).map((x): Criatura => ({
      id: crypto.randomUUID(),
      nombre: x,
      monstruo: m.slug,
      pv,
      pvMax: pv,
      conjuro: cj.nombre,
      ...(cj.concentracion && { concentracion: true }),
      ...(nigromante && { masDanio: bonoCompetencia(pj.nivel as number) }),
      orden: { que: cj.nombre === "Encontrar familiar" ? "ayudar" : "atacar" },
    }));
  });
  await guardarEfectos(c, pj.id as string, { ...ef, criaturas: [...suyas, ...nuevas] });
  const yo = co && [...co.participantes.values()].find((x) => x.personajeId === pj.id);
  const entraron = yo ? await entran(c, co, yo, nuevas, casillaDe(e.donde)) : null;
  return {
    criaturas: nuevas.map((x) => x.nombre),
    ...(entraron && {
      aparecen: entraron.length
        ? textoCasillas(entraron.flatMap((x) => (x.pos ? [x.pos] : [])))
        : "no hay lugar para ninguna",
      ...(entraron.length < nuevas.length && {
        no_entran: `${nuevas.length - entraron.length} (no hay lugar)`,
      }),
      orden: "ya figuran en el orden de la pelea y juegan solas en su turno, dentro de pasar_turno",
    }),
    efecto:
      cj.nombre === "Encontrar familiar"
        ? "El familiar no ataca; en la pelea ayuda (ventaja al próximo ataque de su dueño). El jugador le da órdenes desde su panel."
        : "Hacen caso a quien las trajo: el jugador les da órdenes desde su panel (o vos con criaturas).",
  };
}

const casillaDe = (x: string | undefined): Casilla | null =>
  x ? { x: x.toUpperCase().charCodeAt(0) - 65, y: Number(x.slice(1)) - 1 } : null;

/** Deja de pelear: se borra del mapa (sin haber muerto). */
async function seVa(c: Contexto, p: Participante) {
  Object.assign(p, { pv: 0, estado: "caido" });
  await c.tx`update participante set pv_actual = 0, updated_at = now() where id = ${p.id}`;
}

/** Entran a la pelea las criaturas de `yo`, cerca de `donde` (o de él), cada tanda con su iniciativa. */
async function entran(
  c: Contexto,
  co: Combate,
  yo: Participante,
  quienes: (Pick<Criatura, "nombre" | "monstruo" | "pv" | "pvMax" | "orden"> &
    Partial<Criatura> & { ca?: number; ataque?: Aliado["ataque"] })[],
  donde: Casilla | null,
) {
  if (!quienes.length) return [];
  const monstruos =
    await c.tx`select id, slug, datos from monstruo where slug = any(${quienes.map((x) => x.monstruo)})`;
  const centro = donde ?? yo.pos;
  const todas = [...ocupadas(co, yo), ...(yo.pos ? [yo.pos] : [])];
  const libre = (k: Casilla) => !esPared(co.mapa, k) && !todas.some((o) => o.x === k.x && o.y === k.y);
  const lugares = centro
    ? [...(libre(centro) ? [centro] : []), ...alcanzables(centro, Infinity, todas, co.mapa)].sort(
        (a, b) => distanciaPies(a, centro) - distanciaPies(b, centro),
      )
    : null;
  const caben = lugares ? quienes.slice(0, lugares.length) : quienes;
  const ini = new Map(
    (await c.tx`select id, iniciativa from participante where combate_id = ${co.id}`).map((f) => [
      f.id as string,
      f.iniciativa as number | null,
    ]),
  );
  const tiradas = new Map<string, number>();
  const pos: Casilla[] = [];
  const filas: { id: string; nombre: string; pos: Casilla | null }[] = [];
  for (const [i, x] of caben.entries()) {
    const m = monstruos.find((y) => y.slug === x.monstruo)!;
    const d = m.datos as DatosMonstruo;
    const tras = !x.conjuro || !!INVOCACIONES[x.conjuro]?.tras;
    if (!tiradas.has(m.id)) tiradas.set(m.id, entero(c.rng, 1, 20) + d.iniciativa);
    const aliado: Aliado = {
      dueno: yo.personajeId!,
      ...(x.id && { criatura: x.id, conjuro: x.conjuro }),
      ...(x.concentracion && { concentracion: true }),
      ...(tras && { tras }),
      ...(x.masDanio && { masDanio: x.masDanio }),
      ...(x.ataque && { ataque: x.ataque }),
      orden: x.orden,
    };
    const iniciativa = tras ? (ini.get(yo.id) ?? 0) : tiradas.get(m.id)!;
    const id = crypto.randomUUID();
    const lugar = lugares?.[i] ?? null;
    if (lugar) pos.push(lugar);
    await c.tx`insert into participante (id, combate_id, monstruo_id, nombre, iniciativa, pv_actual, pv_max, ca, pos_x, pos_y, efectos)
      values (${id}, ${co.id}, ${m.id}, ${x.nombre}, ${iniciativa}, ${x.pv}, ${x.pvMax}, ${x.ca ?? d.ca},
        ${lugar?.x ?? null}, ${lugar?.y ?? null}, ${c.tx.json({ aliado } as never)})`;
    filas.push({ id, nombre: x.nombre, pos: lugar });
    // Detrás de su dueño, o donde le toque; los que empatan juegan después.
    const en = tras
      ? co.orden.indexOf(yo.id) + 1
      : co.orden.findIndex((k) => (ini.get(k) ?? Infinity) < iniciativa);
    const lugarEnOrden = en < 0 ? co.orden.length : en;
    co.orden.splice(lugarEnOrden, 0, id);
    ini.set(id, iniciativa);
    if (!co.faltanIniciativa && lugarEnOrden <= co.indice) co.indice++;
  }
  await c.tx`update combate set orden = ${co.orden}::uuid[], turno_idx = ${co.indice}, version = version + 1,
    updated_at = now() where id = ${co.id}`;
  return filas;
}

/** Empieza una pelea: entran las criaturas que cada uno ya tenía, y el compañero animal del explorador. */
export async function entranLasDeTodos(c: Contexto, co: Combate) {
  const entraron: string[] = [];
  for (const yo of [...co.participantes.values()]) {
    if (!yo.personajeId) continue;
    const pj = await personaje(c, yo.nombre);
    const b = efectosDe(pj).companero;
    const [m] = b ? await c.tx`select slug from monstruo where nombre = ${b.nombre}` : [];
    const suyas = [
      ...criaturasDe(pj),
      ...(b && m
        ? [
            {
              ...b,
              nombre: `${b.nombre} de ${yo.nombre}`,
              monstruo: m.slug as string,
              orden: { que: "proteger" as const },
            },
          ]
        : []),
    ];
    const filas = await entran(c, (await cargar(c.tx, c.campaniaId, true))!, yo, suyas, null);
    entraron.push(...filas.map((x) => x.nombre));
  }
  return entraron;
}

/** Los que juegan pegados a su dueño van detrás de él, haya sacado lo que haya sacado. */
export function trasSuDueno(co: Combate, orden: string[]) {
  const tras = [...co.participantes.values()].filter((p) => p.aliado?.tras);
  const r = orden.filter((id) => !tras.some((p) => p.id === id));
  for (const p of tras) r.splice(r.indexOf(duenoDe(co, p)?.id ?? "") + 1 || r.length, 0, p.id);
  return r;
}

/** Terminó la pelea: cada dueño se queda con las que siguen en pie, con la vida que tienen. */
export async function guardarCriaturas(c: Contexto, co: Combate) {
  const filas = await c.tx`select pv_actual, efectos->'aliado' as aliado from participante
    where combate_id = ${co.id} and efectos ? 'aliado'`;
  for (const dueno of new Set(filas.map((f) => (f.aliado as Aliado).dueno))) {
    const suyas = filas.filter((f) => f.aliado.dueno === dueno);
    const [pj] = await c.tx`select efectos, concentracion from personaje where id = ${dueno}`;
    const ef = { ...efectosDe(pj!) };
    ef.criaturas = criaturasDe(pj!).flatMap((x) => {
      const f = suyas.find((y) => y.aliado.criatura === x.id);
      return !f
        ? [x]
        : f.pv_actual > 0
          ? [{ ...x, pv: f.pv_actual, orden: { que: f.aliado.orden.que } }]
          : [];
    });
    if (!ef.criaturas.length) delete ef.criaturas;
    const b = suyas.find((f) => !f.aliado.criatura);
    if (b && ef.companero) {
      if (b.pv_actual > 0) ef.companero = { ...ef.companero, pv: b.pv_actual };
      else delete ef.companero;
    }
    await guardarEfectos(c, dueno, ef);
  }
}

/** Las que se fueron con la concentración de su dueño (la base ya lo anotó): se enteran los que están en la pelea. */
export async function revisarInvocadas(c: Contexto, co: Combate) {
  const suyas = [...co.participantes.values()].filter((p) => p.aliado?.concentracion && enPie(p));
  if (!suyas.length) return;
  const filas =
    await c.tx`select id, pv_actual, efectos from participante where id = any(${suyas.map((p) => p.id)})`;
  for (const p of suyas) {
    const f = filas.find((x) => x.id === p.id)!;
    p.efectos = f.efectos;
    p.aliado = f.efectos.aliado ?? null;
    if (f.pv_actual === 0) Object.assign(p, { pv: 0, estado: "caido" });
  }
}

/** El turno de una criatura del grupo: hace lo último que le ordenaron. */
export async function jugarAliado(
  c: Contexto,
  co: Combate,
  yo: Participante,
  enemigos: Participante[],
  acciones: unknown[],
): Promise<Resultado> {
  const nada: Resultado = { fin: null, espera: null };
  const { orden } = yo.aliado!;
  const dueno = duenoDe(co, yo);
  const lejos = (a: Participante, b: Participante) => (a.pos && b.pos ? distanciaPies(a.pos, b.pos) : 0);
  const cercano = (de: Participante[]) =>
    de.length ? de.reduce((a, b) => (lejos(yo, b) < lejos(yo, a) ? b : a)) : undefined;
  const elegido = enemigos.find((o) => o.id === orden.a);
  const irHacia = async (o: Participante) => {
    if (!yo.pos || !o.pos || lejos(yo, o) <= ALCANCE_CUERPO_A_CUERPO) return;
    const hasta = pasoHacia(yo.pos, o.pos, restantes(co, yo), ocupadas(co, yo), co.mapa, genteDe(co, yo));
    if ((hasta.x !== yo.pos.x || hasta.y !== yo.pos.y) && !seLeAcerca(co, yo, hasta))
      acciones.push(...(await irA(c, co, yo, hasta, !!yo.datos?.escurridizo)).reacciones);
  };
  const quedo = () => (yo.pos ? { en: nombreCasilla(yo.pos) } : {});

  if (orden.que === "ayudar" && dueno) {
    const o = elegido ?? cercano(enemigos);
    if (o) await irHacia(o);
    if (!enPie(yo)) return nada;
    if (o && lejos(yo, o) <= ALCANCE_CUERPO_A_CUERPO) {
      co.expiran = [
        ...co.expiran.filter((x) => !(x.tipo === "ayuda" && x.de === yo.id)),
        { tipo: "ayuda", quien: dueno.id, contra: o.id, de: yo.id },
      ];
      await guardarExpiran(c, co);
      acciones.push({
        ayuda: yo.nombre,
        a: dueno.nombre,
        contra: o.nombre,
        efecto: "ventaja en su próximo ataque",
      });
    } else acciones.push({ se_acerca: yo.nombre, ...quedo() });
    return nada;
  }
  const alcance = Math.max(alcanceDe(yo), ...ataquesDe(yo).map((a) => a.lejos?.[0] ?? 0));
  const aMano = enemigos.filter((o) => lejos(yo, o) <= alcance);
  if (orden.que === "atacar") {
    if (!soloAcompania(yo)) return jugarEnemigo(c, co, yo, elegido ? [elegido] : enemigos, acciones);
    const o = elegido ?? cercano(enemigos);
    if (o) await irHacia(o);
    if (enPie(yo)) acciones.push({ se_acerca: yo.nombre, ...(o && { hacia: o.nombre }), ...quedo() });
    return nada;
  }
  if (orden.que === "quieto") {
    if (!soloAcompania(yo) && aMano.length) return jugarEnemigo(c, co, yo, aMano, acciones, true);
    acciones.push({ se_queda: yo.nombre, ...quedo() });
    return nada;
  }
  // Protege: va contra el que se le acerque al dueño (o a ella); si no hay nadie, se queda a su lado.
  const amenazan = enemigos.filter(
    (o) => (dueno && lejos(dueno, o) <= 10) || lejos(yo, o) <= ALCANCE_CUERPO_A_CUERPO,
  );
  if (!soloAcompania(yo) && amenazan.length) return jugarEnemigo(c, co, yo, amenazan, acciones);
  if (dueno) await irHacia(dueno);
  if (enPie(yo)) acciones.push({ acompania: yo.nombre, ...(dueno && { a: dueno.nombre }), ...quedo() });
  return nada;
}

/** Le cambia la orden a las criaturas de `pj` (en la pelea). Devuelve lo que quedó, en palabras. */
async function mandar(
  c: Contexto,
  co: Combate,
  pj: Pj,
  cuales: Participante[],
  orden: Mandato,
): Promise<string> {
  const sirven = cuales.filter((p) => ordenesDe(p).includes(orden.que));
  if (!sirven.length)
    throw new ErrorHerramienta(
      cuales.length
        ? `Eso no lo hace. Puede: ${ordenesDe(cuales[0]!).join(", ")}.`
        : "No tiene criaturas en la pelea.",
    );
  const contra = orden.a ? co.participantes.get(orden.a) : undefined;
  if (orden.a && (!contra || !esEnemigo(contra) || !enPie(contra)))
    throw new ErrorHerramienta("Ese enemigo ya no está en pie.");
  if (sirven.some((p) => INVOCACIONES[p.aliado!.conjuro ?? ""]?.adicional))
    await gastarAccion(c, pj, "dar órdenes a sus criaturas", true);
  for (const p of sirven) {
    const aliado = { ...p.aliado!, orden };
    p.aliado = aliado;
    await guardarEfectosDe(c, p, { ...p.efectos, aliado });
  }
  const que = {
    atacar: `que ataque${sirven.length > 1 ? "n" : ""}${contra ? ` a ${contra.nombre}` : ""}`,
    proteger: `que lo cuide${sirven.length > 1 ? "n" : ""}`,
    quieto: `que se quede${sirven.length > 1 ? "n" : ""} donde está${sirven.length > 1 ? "n" : ""}`,
    ayudar: `que ayude${sirven.length > 1 ? "n" : ""}${contra ? ` contra ${contra.nombre}` : ""}`,
  }[orden.que];
  const texto = `${pj.nombre} le${sirven.length > 1 ? "s" : ""} ordena a ${sirven.map((p) => p.nombre).join(", ")} ${que}`;
  await c.tx`insert into evento (campania_id, tipo, actor, datos) values (${c.campaniaId}, 'criatura', ${pj.id as string},
    ${c.tx.json({ texto })})`;
  return texto;
}

const deEl = (co: Combate, personajeId: unknown) =>
  [...co.participantes.values()].filter((p) => p.aliado?.dueno === personajeId && enPie(p));

/** El jugador les da una orden desde su panel. `cual`: el nombre de una, o null para todas. */
export async function ordenarMisCriaturas(
  perfilId: string,
  codigoSala: string,
  pedido: { cual: string | null; que: Mandato["que"]; a: string | null },
) {
  await db().begin(async (tx) => {
    const [pj] = await tx`select p.* from personaje p join campania c on c.id = p.campania_id
      where c.codigo_sala = ${codigoSala} and c.deleted_at is null and p.perfil_id = ${perfilId}
        and p.estado = 'consciente'`;
    if (!pj) throw new ErrorSala("Ahora no podés dar órdenes.");
    const c: Contexto = { tx, campaniaId: pj.campania_id, rng: rngDelSistema };
    try {
      const co = await combateActivo(c);
      if (!co)
        throw new ErrorSala("Las órdenes son para la pelea: fuera de ella, contale al DM qué les pedís.");
      const suyas = deEl(co, pj.id);
      const contra = pedido.a ? [...co.participantes.values()].find((p) => p.nombre === pedido.a) : undefined;
      await mandar(c, co, pj, pedido.cual ? suyas.filter((p) => p.nombre === pedido.cual) : suyas, {
        que: pedido.que,
        ...(contra && { a: contra.id }),
      });
    } catch (e) {
      if (e instanceof ErrorHerramienta) throw new ErrorSala(e.message);
      throw e;
    }
  });
}

export const HERRAMIENTAS_CRIATURAS = [
  herramienta(
    "criaturas",
    "Las criaturas que acompañan a un personaje (las de un conjuro, su familiar, su compañero animal). En la pelea juegan solas en su turno, con la última orden que tienen: ordenar se la cambia (el jugador también, desde su panel; a los muertos vivientes y a los objetos animados les cuesta su acción adicional). despedir: se van. curar y danio: con 'dados', dentro o fuera de la pelea.",
    z.object({
      personaje: nombrePersonaje.describe("El dueño"),
      accion: z.enum(["ordenar", "despedir", "curar", "danio"]),
      cual: z.string().min(1).max(120).optional().describe("El nombre de una, como figura; sin esto, todas"),
      orden: z
        .enum(ORDENES)
        .optional()
        .describe(
          "atacar (a 'objetivo', o al que tenga más cerca), proteger (se queda con su dueño y va contra el que se le acerque), quieto, o ayudar (el familiar: le da ventaja al próximo ataque de su dueño)",
        ),
      objetivo: z.string().min(1).optional().describe("Un enemigo de la pelea"),
      dados: dados.optional(),
    }),
    async (c, e) => {
      const pj = await personaje(c, e.personaje);
      const co = await combateActivo(c);
      const coincide = (n: string) => !e.cual || normalizar(n) === normalizar(e.cual);
      const enPelea = co ? deEl(co, pj.id).filter((p) => coincide(p.nombre)) : [];
      if (e.accion === "ordenar") {
        if (!co) throw new ErrorHerramienta("Las órdenes son para la pelea: fuera de ella, narralo.");
        if (!e.orden) throw new ErrorHerramienta("Pasá la 'orden'.");
        const a = e.objetivo ? buscar(co, e.objetivo).id : undefined;
        return { hecho: await mandar(c, co, pj, enPelea, { que: e.orden, ...(a && { a }) }) };
      }
      const cuales = criaturasDe(pj).filter((x) => coincide(x.nombre));
      const ef = { ...efectosDe(pj) };
      const alCompanero = !!ef.companero && (co ? enPelea.some((p) => !p.aliado!.criatura) : !cuales.length);
      if (!cuales.length && !alCompanero)
        throw new ErrorHerramienta(
          `${pj.nombre} no tiene ${e.cual ? `a "${e.cual}"` : "criaturas"}. Tiene: ${
            criaturasDe(pj)
              .map((x) => x.nombre)
              .join(", ") || "ninguna"
          }.`,
        );
      if (e.accion === "despedir") {
        for (const p of enPelea) if (p.aliado!.criatura) await seVa(c, p);
        ef.criaturas = criaturasDe(pj).filter((x) => !cuales.includes(x));
        if (!ef.criaturas.length) delete ef.criaturas;
        await guardarEfectos(c, pj.id, ef);
        return { se_van: cuales.map((x) => x.nombre) };
      }
      if (!e.dados) throw new ErrorHerramienta("Pasá los 'dados'.");
      const n = Math.max(0, tirar(e.dados, c.rng).total) * (e.accion === "danio" ? -1 : 1);
      const cambia = (x: { pv: number; pvMax: number }) => Math.min(x.pvMax, Math.max(0, x.pv + n));
      const quedan: string[] = [];
      if (co) {
        // shortcut: sin sus resistencias; las tiene en cuenta el sistema en los golpes y los conjuros de la pelea.
        for (const p of enPelea) {
          p.pv = cambia(p);
          await c.tx`update participante set pv_actual = ${p.pv}, updated_at = now() where id = ${p.id}`;
          quedan.push(`${p.nombre}: ${p.pv}/${p.pvMax}`);
        }
      } else {
        ef.criaturas = criaturasDe(pj)
          .map((x) => (cuales.includes(x) ? { ...x, pv: cambia(x) } : x))
          .filter((x) => x.pv > 0);
        if (alCompanero) {
          const pv = cambia(ef.companero!);
          quedan.push(`${ef.companero!.nombre}: ${pv}/${ef.companero!.pvMax}`);
          if (pv) ef.companero = { ...ef.companero!, pv };
          else delete ef.companero;
        }
        quedan.push(...cuales.map((x) => `${x.nombre}: ${cambia(x)}/${x.pvMax}`));
        if (!ef.criaturas.length) delete ef.criaturas;
        await guardarEfectos(c, pj.id, ef);
      }
      return { [e.accion === "curar" ? "curadas" : "lastimadas"]: Math.abs(n), quedan };
    },
  ),
];

/** El DM hace atacar a una criatura: solo el familiar del Pacto de la cadena, con la acción de su dueño. */
export async function atacaCriatura(
  c: Contexto,
  co: Combate,
  yo: Participante,
  objetivo: Participante,
  con: string | undefined,
) {
  const dueno = duenoDe(co, yo);
  if (!yo.aliado!.criatura)
    throw new ErrorHerramienta(`A ${yo.nombre} lo manda ${dueno?.nombre}: atacá con él y con="compañero".`);
  if (!esFamiliar(yo))
    throw new ErrorHerramienta(
      `${yo.nombre} ataca solo en su turno, dentro de pasar_turno. Para que vaya contra ${objetivo.nombre}, usá criaturas con orden atacar.`,
    );
  const [m] =
    await c.tx`select m.slug from participante pa join monstruo m on m.id = pa.monstruo_id where pa.id = ${yo.id}`;
  if (!FAMILIARES_DE_LA_CADENA.includes(m!.slug) || !dueno)
    throw new ErrorHerramienta(`${yo.nombre} es un familiar: no ataca. Puede ayudar a su dueño.`);
  if (!puedeReaccionar(co, yo)) throw new ErrorHerramienta(`${yo.nombre} ya usó su reacción en esta ronda.`);
  const ataques = ataquesDe(yo);
  const a = ataques.find((x) => normalizar(x.nombre) === normalizar(con ?? "")) ?? ataques[0]!;
  const llega = Math.max(a.alcance ?? (a.lejos ? 0 : ALCANCE_CUERPO_A_CUERPO), a.lejos?.[1] ?? 0);
  if (yo.pos && objetivo.pos && distanciaPies(yo.pos, objetivo.pos) > llega)
    throw new ErrorHerramienta(
      `${objetivo.nombre} está lejos de ${yo.nombre}: ${a.nombre} llega a ${llega} pies.`,
    );
  await gastarAccion(c, await personaje(c, dueno.nombre), "mandar a atacar a su familiar");
  await gastarReaccion(c, yo);
  const r = await golpear(c, co, yo, objetivo, a);
  const fin = await verFin(c, co);
  return { ...r, ...(fin && { fin }) };
}

/** Un monstruo del grupo cura a un personaje: también levanta al caído. */
export async function curarPersonaje(c: Contexto, o: Participante, n: number) {
  const v = curar(vidaDe(await personaje(c, o.nombre)), n);
  await guardarVida(c, o.personajeId!, v);
  Object.assign(o, { pv: v.pv, estado: v.estado });
}

/** Pasó una noche: siguen las que no son de concentración. Sin renovar, los muertos vivientes dejan de obedecer. */
export function criaturasTrasDormir(pj: Pj) {
  const suyas = (efectosDe(pj).criaturas ?? []).filter((x) => !x.concentracion);
  const siguen: Criatura[] = suyas
    .filter((x) => !x.vence)
    .map((x) => ({ ...x, pv: x.pvMax, ...(INVOCACIONES[x.conjuro]?.renueva && { vence: true }) }));
  return { siguen, sueltas: suyas.filter((x) => x.vence).map((x) => x.nombre) };
}
