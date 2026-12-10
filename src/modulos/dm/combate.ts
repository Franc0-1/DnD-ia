import "server-only";
import { z } from "zod";
import { db } from "@/modulos/db";
import {
  aplicarDanio,
  entero,
  modificador,
  resolverAtaque,
  siguienteTurno,
  TIPOS_DANIO,
  tirarDanio,
  tirarIniciativa,
  tirarSalvacionMuerte,
  xpPorVd,
  type ModoMuerte,
} from "@/modulos/reglas";
import {
  dados,
  ErrorHerramienta,
  guardarVida,
  herramienta,
  normalizar,
  pedirTirada,
  personaje,
  textoPedido,
  vidaDe,
  type Contexto,
  type Pedido,
} from "./herramienta";

interface Ataque {
  nombre: string;
  bono: number;
  danio: string;
  tipo: string;
}
interface DatosMonstruo {
  pv: number;
  ca: number;
  iniciativa: number;
  ataque: Ataque;
}

interface Participante {
  id: string;
  nombre: string;
  personajeId: string | null;
  ca: number;
  pv: number;
  pvMax: number;
  /** consciente, inconsciente o muerto para personajes; consciente o caido para enemigos. */
  estado: string;
  ataque: Ataque | null;
  vd: number;
}

interface Combate {
  id: string;
  ronda: number;
  indice: number;
  orden: string[];
  modo: ModoMuerte;
  participantes: Map<string, Participante>;
}

/** Cómo ven los jugadores la vida de un enemigo: sin números. */
export function pvAproximado(pv: number, pvMax: number): string {
  if (pv <= 0) return "caído";
  if (pv >= pvMax) return "ileso";
  return pv > pvMax / 2 ? "herido" : "muy herido";
}

const esEnemigo = (p: Participante) => p.personajeId === null;
const enPie = (p: Participante) => p.estado === "consciente";

async function cargar(
  q: Contexto["tx"] | ReturnType<typeof db>,
  campaniaId: string,
  bloquear: boolean,
): Promise<Combate | null> {
  const [c] = bloquear
    ? await q`select co.id, co.ronda, co.turno_idx, co.orden, ca.modo_muerte from combate co
        join campania ca on ca.id = co.campania_id
        where co.campania_id = ${campaniaId} and co.estado = 'activo' for update of co`
    : await q`select co.id, co.ronda, co.turno_idx, co.orden, ca.modo_muerte from combate co
        join campania ca on ca.id = co.campania_id
        where co.campania_id = ${campaniaId} and co.estado = 'activo'`;
  if (!c) return null;
  const filas =
    await q`select pa.id, pa.nombre, pa.personaje_id, pa.ca, pa.pv_actual, pa.pv_max, m.datos, m.vd,
      p.pv_actual as p_pv, p.pv_max as p_pv_max, p.estado as p_estado,
      p.ca + (magia(p.id)->>'ca')::int as p_ca
    from participante pa
    left join monstruo m on m.id = pa.monstruo_id
    left join personaje p on p.id = pa.personaje_id
    where pa.combate_id = ${c.id}`;
  const participantes = new Map<string, Participante>(
    filas.map((f) => [
      f.id,
      f.personaje_id
        ? {
            id: f.id,
            nombre: f.nombre,
            personajeId: f.personaje_id,
            ca: f.p_ca,
            pv: f.p_pv,
            pvMax: f.p_pv_max,
            estado: f.p_estado,
            ataque: null,
            vd: 0,
          }
        : {
            id: f.id,
            nombre: f.nombre,
            personajeId: null,
            ca: f.ca,
            pv: f.pv_actual,
            pvMax: f.pv_max,
            estado: f.pv_actual > 0 ? "consciente" : "caido",
            ataque: (f.datos as DatosMonstruo).ataque,
            vd: Number(f.vd),
          },
    ]),
  );
  return {
    id: c.id,
    ronda: c.ronda,
    indice: c.turno_idx,
    orden: c.orden,
    modo: c.modo_muerte,
    participantes,
  };
}

async function activo(c: Contexto): Promise<Combate> {
  const co = await cargar(c.tx, c.campaniaId, true);
  if (!co) throw new ErrorHerramienta("No hay ningún combate en curso. Empezalo con iniciar_combate.");
  return co;
}

function buscar(co: Combate, nombre: string): Participante {
  const n = normalizar(nombre);
  const p = [...co.participantes.values()].find((x) => normalizar(x.nombre) === n);
  if (!p) {
    const nombres = [...co.participantes.values()].map((x) => x.nombre).join(", ");
    throw new ErrorHerramienta(`No hay nadie llamado "${nombre}" en el combate. Están: ${nombres}.`);
  }
  return p;
}

/** Tira el ataque, aplica el daño y deja al objetivo actualizado (en la base y en memoria). */
async function resolver(
  c: Contexto,
  co: Combate,
  atacante: string,
  objetivo: Participante,
  a: {
    bono: number;
    danio: string;
    tipo: string;
    modo?: "normal" | "ventaja" | "desventaja";
    seguro?: boolean;
  },
) {
  const r = a.seguro
    ? null
    : resolverAtaque({
        bonoAtaque: a.bono,
        ca: objetivo.ca,
        rng: c.rng,
        modo: a.modo,
        // A 1,5 m de alguien inconsciente, todo impacto es crítico.
        criticoAutomatico: objetivo.estado === "inconsciente",
      });
  const impacta = r ? r.impacta : true;
  const critico = r?.critico ?? false;
  let danio = 0;
  if (impacta) {
    danio = tirarDanio(a.danio, critico, c.rng).total;
    await daniar(c, co, objetivo, danio, critico);
  }
  return {
    atacante,
    objetivo: objetivo.nombre,
    ...(r && { dado: r.tirada.d20, total: r.tirada.total, ca: objetivo.ca }),
    impacta,
    critico,
    danio,
    tipo: a.tipo,
    // Los números de los enemigos son para el DM; a los jugadores contáselo como "herido", "muy herido".
    pv_objetivo: `${objetivo.pv}/${objetivo.pvMax}`,
    estado_objetivo: esEnemigo(objetivo) ? pvAproximado(objetivo.pv, objetivo.pvMax) : objetivo.estado,
  };
}

/** Descuenta el daño al objetivo (en la base y en memoria). */
async function daniar(c: Contexto, co: Combate, objetivo: Participante, danio: number, critico: boolean) {
  if (objetivo.personajeId) {
    const p = await personaje(c, objetivo.nombre);
    const v = aplicarDanio(vidaDe(p), danio, { modo: co.modo, critico });
    await guardarVida(c, p.id, v);
    Object.assign(objetivo, { pv: v.pv, estado: v.estado });
  } else {
    const pv = Math.max(0, objetivo.pv - danio);
    await c.tx`update participante set pv_actual = ${pv}, version = version + 1, updated_at = now()
      where id = ${objetivo.id}`;
    Object.assign(objetivo, { pv, estado: pv > 0 ? "consciente" : "caido" });
  }
}

/** Un ataque o daño sin tirar deja de valer cuando pasa el turno o termina el combate. */
const cancelarAtaques = (c: Contexto) =>
  c.tx`update tirada set estado = 'cancelada', updated_at = now()
    where campania_id = ${c.campaniaId} and estado = 'pendiente' and tipo in ('ataque', 'danio')`;

/** Termina el combate si cayeron todos los enemigos (reparte la XP) o todos los personajes. */
async function verFin(c: Contexto, co: Combate) {
  const todos = [...co.participantes.values()];
  const enemigos = todos.filter(esEnemigo);
  const personajes = todos.filter((p) => !esEnemigo(p));
  let fin: { resultado: "victoria"; xp_por_personaje: number } | { resultado: "derrota" } | null = null;
  if (enemigos.every((e) => !enPie(e))) {
    const vivos = personajes.filter((p) => p.estado !== "muerto");
    const xp = Math.floor(enemigos.reduce((s, e) => s + xpPorVd(e.vd), 0) / Math.max(1, vivos.length));
    await c.tx`update personaje set xp = xp + ${xp}, updated_at = now()
      where id in ${c.tx(vivos.map((p) => p.personajeId!))}`;
    fin = { resultado: "victoria", xp_por_personaje: xp };
  } else if (personajes.every((p) => !enPie(p))) {
    fin = { resultado: "derrota" };
  }
  if (fin) {
    await c.tx`update combate set estado = 'terminado', updated_at = now() where id = ${co.id}`;
    await cancelarAtaques(c);
  }
  return fin;
}

/**
 * Juega los turnos que no son de un jugador (enemigos, y salvaciones de muerte) hasta que le toque a un
 * personaje en pie o se termine el combate. `avanzar`: primero pasa el turno actual.
 */
async function hastaUnJugador(c: Contexto, co: Combate, avanzar: boolean) {
  const acciones: unknown[] = [];
  if (avanzar) await cancelarAtaques(c);
  let orden = { ids: co.orden, indice: co.indice, ronda: co.ronda };
  // Juegan los enemigos en pie y los personajes que no murieron (a 0 PV, para la salvación de muerte).
  const puedeJugar = (id: string) => {
    const p = co.participantes.get(id)!;
    return esEnemigo(p) ? enPie(p) : p.estado !== "muerto";
  };
  let fin = await verFin(c, co);
  // Tope de vueltas por si algo no avanza; en un combate normal se sale antes.
  for (let paso = 0; !fin && paso < co.orden.length * 3; paso++) {
    if (avanzar || !puedeJugar(orden.ids[orden.indice]!)) orden = siguienteTurno(orden, puedeJugar);
    avanzar = true;
    const actual = co.participantes.get(orden.ids[orden.indice]!)!;
    if (!esEnemigo(actual)) {
      if (actual.estado === "consciente") break;
      // shortcut: la salvación de muerte (y la iniciativa) las tira el servidor; pasarlas al botón si el grupo lo pide.
      const p = await personaje(c, actual.nombre);
      const s = tirarSalvacionMuerte(vidaDe(p), c.rng, co.modo);
      await guardarVida(c, p.id, s.vida);
      actual.estado = s.vida.estado;
      actual.pv = s.vida.pv;
      if (s.natural !== null)
        acciones.push({ salvacion_de_muerte: actual.nombre, dado: s.natural, estado: s.vida.estado });
      if (actual.estado === "consciente") break;
      continue;
    }
    const objetivos = [...co.participantes.values()].filter((p) => !esEnemigo(p) && enPie(p));
    const objetivo = objetivos[entero(c.rng, 0, objetivos.length - 1)]!;
    acciones.push(await resolver(c, co, actual.nombre, objetivo, actual.ataque!));
    fin = await verFin(c, co);
  }
  await c.tx`update combate set ronda = ${orden.ronda}, turno_idx = ${orden.indice}, version = version + 1,
    updated_at = now() where id = ${co.id}`;
  return {
    ronda: orden.ronda,
    ...(fin ? { fin } : { turno_de: co.participantes.get(orden.ids[orden.indice]!)!.nombre }),
    ...(acciones.length > 0 && { acciones_enemigos: acciones }),
  };
}

/** Herramientas del DM para pelear. Los enemigos juegan solos: pasar_turno resuelve sus ataques. */
export const HERRAMIENTAS_COMBATE = [
  herramienta(
    "iniciar_combate",
    "Empieza un combate: pone a todos los personajes jugadores y a los enemigos que digas, tira la iniciativa y juega los turnos de los enemigos que van primero. Devuelve de quién es el turno.",
    z.object({
      enemigos: z
        .array(
          z.object({
            monstruo: z.string().min(1).describe("Monstruo del catálogo, por ejemplo 'goblin' o 'lobo'"),
            cantidad: z.number().int().min(1).max(8).default(1),
          }),
        )
        .min(1)
        .max(6),
    }),
    async (c, e) => {
      if (await cargar(c.tx, c.campaniaId, true))
        throw new ErrorHerramienta("Ya hay un combate en curso. Terminalo antes de empezar otro.");
      const catalogo = await c.tx`select id, slug, nombre, vd, datos from monstruo`;
      const personajes = await c.tx`select id, nombre, des, ca + (magia(id)->>'ca')::int as ca from personaje
        where campania_id = ${c.campaniaId} and estado <> 'muerto' order by created_at`;
      if (personajes.length === 0) throw new ErrorHerramienta("No hay personajes jugadores para pelear.");

      const filas: Record<string, unknown>[] = [];
      const bonos: { id: string; bonoIniciativa: number }[] = [];
      for (const p of personajes) {
        const id = crypto.randomUUID();
        filas.push({ id, personaje_id: p.id, nombre: p.nombre, ca: p.ca });
        bonos.push({ id, bonoIniciativa: modificador(p.des) });
      }
      for (const pedido of e.enemigos) {
        const n = normalizar(pedido.monstruo);
        const m = catalogo.find((x) =>
          [normalizar(x.nombre), x.slug].some((k) => k === n || `${k}s` === n || `${k}es` === n),
        );
        if (!m) {
          const nombres = catalogo.map((x) => x.nombre).join(", ");
          throw new ErrorHerramienta(
            `"${pedido.monstruo}" no está en el catálogo. Usá el más parecido de: ${nombres}.`,
          );
        }
        const d = m.datos as DatosMonstruo;
        for (let i = 1; i <= pedido.cantidad; i++) {
          const id = crypto.randomUUID();
          const nombre = pedido.cantidad > 1 ? `${m.nombre} ${i}` : m.nombre;
          filas.push({ id, monstruo_id: m.id, nombre, ca: d.ca, pv_actual: d.pv, pv_max: d.pv });
          bonos.push({ id, bonoIniciativa: d.iniciativa });
        }
      }
      const tiradas = tirarIniciativa(bonos, c.rng);
      const [co] = await c.tx`insert into combate (campania_id, orden)
        values (${c.campaniaId}, ${tiradas.map((t) => t.id)}::uuid[]) returning id`;
      const iniciativa = new Map(tiradas.map((t) => [t.id, t.total]));
      for (const f of filas) {
        await c.tx`insert into participante ${c.tx({ ...f, combate_id: co!.id, iniciativa: iniciativa.get(f.id as string)! })}`;
      }
      const combate = (await cargar(c.tx, c.campaniaId, false))!;
      const r = await hastaUnJugador(c, combate, false);
      return {
        orden: tiradas.map((t) => `${combate.participantes.get(t.id)!.nombre} (${t.total})`),
        ...r,
      };
    },
  ),

  herramienta(
    "atacar",
    "Ataque en el combate. Si ataca un personaje jugador, pasá el bono de ataque y los dados de su arma o conjuro: el jugador tira el ataque y el daño desde su panel y el resultado te llega como mensaje suyo (pedíselo en tu narración y no llames pasar_turno hasta que llegue). Si ataca un enemigo, se tira en el acto con los datos de su ficha.",
    z.object({
      atacante: z.string().min(1).describe("Quien ataca, tal como figura en el combate"),
      objetivo: z.string().min(1).describe("A quién ataca, tal como figura en el combate"),
      bono: z
        .number()
        .int()
        .min(-5)
        .max(20)
        .optional()
        .describe("Bono de ataque (obligatorio si ataca un personaje)"),
      dados: dados
        .optional()
        .describe("Dados de daño, por ejemplo '1d8+3' (obligatorio si ataca un personaje)"),
      tipo: z.enum(TIPOS_DANIO).optional(),
      modo: z.enum(["normal", "ventaja", "desventaja"]).default("normal"),
      impacto_seguro: z
        .boolean()
        .default(false)
        .describe("Pega sin tirar: por ejemplo, el objetivo falló la salvación de un conjuro"),
    }),
    async (c, e) => {
      const co = await activo(c);
      const atacante = buscar(co, e.atacante);
      const objetivo = buscar(co, e.objetivo);
      if (!enPie(atacante))
        throw new ErrorHerramienta(`${atacante.nombre} no está en condiciones de atacar.`);
      if (objetivo.estado === "muerto" || objetivo.estado === "caido")
        throw new ErrorHerramienta(`${objetivo.nombre} ya cayó.`);
      const base = atacante.ataque;
      const bono = e.bono ?? base?.bono;
      const danio = e.dados ?? base?.danio;
      if (bono === undefined || danio === undefined)
        throw new ErrorHerramienta(
          `Para que ataque ${atacante.nombre}, pasá el bono de ataque y los dados de daño.`,
        );
      if (atacante.personajeId) {
        const comun = {
          objetivoId: objetivo.id,
          objetivo: objetivo.nombre,
          danio,
          tipoDanio: e.tipo ?? "contundente",
        };
        const pedido: Pedido = e.impacto_seguro
          ? { tipo: "danio", ...comun, critico: false }
          : { tipo: "ataque", ...comun, bono, modo: e.modo };
        await pedirTirada(c, atacante.personajeId, pedido);
        return {
          pendiente: true,
          atacante: atacante.nombre,
          tirada: textoPedido(pedido),
          nota: "Tira el jugador desde su panel. Pedíselo y terminá la narración; el resultado te llega como mensaje suyo.",
        };
      }
      const r = await resolver(c, co, atacante.nombre, objetivo, {
        bono,
        danio,
        tipo: e.tipo ?? base?.tipo ?? "contundente",
        modo: e.modo,
        seguro: e.impacto_seguro,
      });
      const fin = await verFin(c, co);
      return { ...r, ...(fin && { fin }) };
    },
  ),

  herramienta(
    "pasar_turno",
    "Termina el turno actual del combate. Los enemigos que siguen juegan solos (eligen a quién atacar y se tiran sus ataques); devuelve lo que hicieron y de qué personaje es el turno ahora. Narrá lo que hicieron.",
    z.object({}),
    async (c) => hastaUnJugador(c, await activo(c), true),
  ),

  herramienta(
    "terminar_combate",
    "Termina el combate sin que caigan todos: huyeron, se rindieron o se negoció. Si caen todos los enemigos o todos los personajes, termina solo.",
    z.object({ motivo: z.string().min(1).max(200) }),
    async (c, e) => {
      const co = await activo(c);
      await c.tx`update combate set estado = 'terminado', updated_at = now() where id = ${co.id}`;
      await cancelarAtaques(c);
      return { terminado: true, motivo: e.motivo };
    },
  ),
];

/** Lo que tiene que existir para que valga un ataque o un daño que el jugador tira ahora. */
async function objetivoEnPie(c: Contexto, p: { objetivoId: string; objetivo: string }) {
  const co = await activo(c);
  const objetivo = co.participantes.get(p.objetivoId);
  if (!objetivo || !enPie(objetivo)) throw new ErrorHerramienta(`${p.objetivo} ya no está en pie.`);
  return { co, objetivo };
}

/** El jugador tira el ataque que le pidió el DM. Si pega, le queda pendiente el daño. */
export async function tirarAtaque(c: Contexto, personajeId: string, p: Extract<Pedido, { tipo: "ataque" }>) {
  const { objetivo } = await objetivoEnPie(c, p);
  const r = resolverAtaque({ bonoAtaque: p.bono, ca: objetivo.ca, rng: c.rng, modo: p.modo });
  if (r.impacta) {
    const { objetivoId, objetivo: nombre, danio, tipoDanio } = p;
    await pedirTirada(c, personajeId, {
      tipo: "danio",
      objetivoId,
      objetivo: nombre,
      danio,
      tipoDanio,
      critico: r.critico,
    });
  }
  return { tirada: r.tirada, ca: objetivo.ca, impacta: r.impacta, critico: r.critico };
}

/** El jugador tira el daño de su ataque. Devuelve cómo quedó el objetivo y si terminó el combate. */
export async function tirarDanioPedido(c: Contexto, p: Extract<Pedido, { tipo: "danio" }>) {
  const { co, objetivo } = await objetivoEnPie(c, p);
  const danio = tirarDanio(p.danio, p.critico, c.rng).total;
  await daniar(c, co, objetivo, danio, p.critico);
  const fin = await verFin(c, co);
  return {
    danio,
    estado: esEnemigo(objetivo) ? pvAproximado(objetivo.pv, objetivo.pvMax) : objetivo.estado,
    fin,
  };
}

export interface VistaCombate {
  ronda: number;
  turnoDe: string;
  /** En orden de iniciativa. `pv` exacto para el DM; los jugadores ven `estado` de los enemigos. */
  participantes: {
    nombre: string;
    enemigo: boolean;
    pv: number;
    pvMax: number;
    estado: string;
    actual: boolean;
  }[];
}

/** El combate en curso de la campaña, para el contexto del DM y el panel. null si no hay. */
export async function verCombate(campaniaId: string): Promise<VistaCombate | null> {
  const co = await cargar(db(), campaniaId, false);
  if (!co) return null;
  return {
    ronda: co.ronda,
    turnoDe: co.participantes.get(co.orden[co.indice]!)!.nombre,
    participantes: co.orden.map((id, i) => {
      const p = co.participantes.get(id)!;
      return {
        nombre: p.nombre,
        enemigo: esEnemigo(p),
        pv: p.pv,
        pvMax: p.pvMax,
        estado: esEnemigo(p) ? pvAproximado(p.pv, p.pvMax) : p.estado,
        actual: i === co.indice,
      };
    }),
  };
}
