import "server-only";
import { z } from "zod";
import { ErrorSala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import {
  aplicarDanio,
  aLaVista,
  distanciaPies,
  entero,
  alcanzables,
  camino,
  CONDICIONES,
  combinarModos,
  condicionesEfectivas,
  ErrorReglas,
  explorar,
  generarMapa,
  lineaDeVision,
  mapaLlano,
  modificador,
  modoDeAtaque,
  puedeActuar,
  nombreCasilla,
  OBSTACULO,
  pasoHacia,
  recorrido,
  rngDelSistema,
  resolverAtaque,
  siguienteTurno,
  TIPOS_DANIO,
  tirarDanio,
  tirarIniciativa,
  tirarSalvacionMuerte,
  TIPOS_MAPA,
  tamanio,
  ubicacionesIniciales,
  validarMovimiento,
  xpPorVd,
  type Casilla,
  type Mapa,
  type Modo,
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
  /** En pies; sin el dato, 30. */
  velocidad?: number;
}

/** Hasta dónde llega un ataque cuerpo a cuerpo, en pies. */
const ALCANCE_CUERPO_A_CUERPO = 5;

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
  /** Su casilla en la grilla; null en un combate empezado antes de que hubiera grilla. */
  pos: Casilla | null;
  velocidad: number;
  /** Pies de movimiento que ya gastó en su turno. */
  movido: number;
  /** Un jefe tiene el doble de PV y, a mitad de vida, pasa a la fase 2 (ver `Fase2`). */
  jefe: boolean;
  fase: number;
  /** Qué hace el jefe al pasar a la fase 2; null en los demás (y en los jefes de antes: furia). */
  fase2: Fase2 | null;
  /** Las que puso el DM (los personajes las llevan en su ficha; los enemigos, solo en este combate). */
  condiciones: string[];
  /** Por dónde caminó en su último turno, sin la casilla donde quedó. */
  huella: Casilla[];
}

/** Las condiciones que cuentan en una tirada: las suyas más las de estar a 0 PV. */
const condicionesDe = (p: Participante) =>
  condicionesEfectivas(p.estado === "inconsciente" ? [...p.condiciones, "inconsciente"] : p.condiciones);

/** Ventaja o desventaja según las condiciones de los dos, combinada con la que pidió el DM. */
function modoContra(atacante: Participante, objetivo: Participante, pedido: Modo = "normal"): Modo {
  const cuerpoACuerpo =
    !atacante.pos || !objetivo.pos || distanciaPies(atacante.pos, objetivo.pos) <= ALCANCE_CUERPO_A_CUERPO;
  const porCondiciones = modoDeAtaque({
    atacante: condicionesDe(atacante),
    objetivo: condicionesDe(objetivo),
    cuerpoACuerpo,
  });
  return combinarModos(pedido, porCondiciones);
}

export const FASES_2 = ["furia", "refuerzos", "aguante"] as const;
type Fase2 =
  { tipo: "furia" } | { tipo: "aguante" } | { tipo: "refuerzos"; monstruoId: string; cantidad: number };

interface Combate {
  id: string;
  ronda: number;
  indice: number;
  orden: string[];
  modo: ModoMuerte;
  participantes: Map<string, Participante>;
  mapa: Mapa;
  /** Lo que el grupo ya vio, "0" y "1" por casilla; null si todavía no se calculó. */
  explorado: string | null;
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
    ? await q`select co.id, co.ronda, co.turno_idx, co.orden, co.mapa, co.explorado, ca.modo_muerte from combate co
        join campania ca on ca.id = co.campania_id
        where co.campania_id = ${campaniaId} and co.estado = 'activo' for update of co`
    : await q`select co.id, co.ronda, co.turno_idx, co.orden, co.mapa, co.explorado, ca.modo_muerte from combate co
        join campania ca on ca.id = co.campania_id
        where co.campania_id = ${campaniaId} and co.estado = 'activo'`;
  if (!c) return null;
  const filas =
    await q`select pa.id, pa.nombre, pa.personaje_id, pa.ca, pa.pv_actual, pa.pv_max, m.datos, m.vd,
      pa.pos_x, pa.pos_y, pa.movido, pa.es_jefe, pa.fase, pa.fase2, pa.huella, p.velocidad as p_velocidad,
      coalesce(p.condiciones, pa.condiciones) as condiciones,
      p.pv_actual as p_pv, p.pv_max as p_pv_max, p.estado as p_estado,
      p.ca + (magia(p.id)->>'ca')::int as p_ca
    from participante pa
    left join monstruo m on m.id = pa.monstruo_id
    left join personaje p on p.id = pa.personaje_id
    where pa.combate_id = ${c.id}`;
  const participantes = new Map<string, Participante>(
    filas.map((f) => {
      const enGrilla = {
        pos: f.pos_x === null ? null : { x: f.pos_x, y: f.pos_y },
        movido: f.movido,
        jefe: f.es_jefe,
        fase: f.fase,
        fase2: f.fase2,
        condiciones: f.condiciones,
        huella: f.huella,
        velocidad: f.personaje_id ? f.p_velocidad : ((f.datos as DatosMonstruo).velocidad ?? 30),
      };
      return [
        f.id,
        f.personaje_id
          ? {
              ...enGrilla,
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
              ...enGrilla,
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
      ];
    }),
  );
  return {
    id: c.id,
    ronda: c.ronda,
    indice: c.turno_idx,
    orden: c.orden,
    modo: c.modo_muerte,
    participantes,
    mapa: (c.mapa as Mapa | null) ?? mapaLlano(),
    explorado: c.explorado,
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

/** Las casillas que bloquean a `quien`: las de todos los demás que siguen en pie o tirados (los muertos no). */
const ocupadas = (co: Combate, quien: Participante) =>
  [...co.participantes.values()]
    .filter((p) => p.id !== quien.id && p.pos && p.estado !== "muerto" && p.estado !== "caido")
    .map((p) => p.pos!);

/** Suma al mapa explorado lo que ven ahora los personajes que siguen en pie. */
async function explorarMapa(c: Contexto, co: Combate) {
  const ojos = [...co.participantes.values()].filter((p) => !esEnemigo(p) && enPie(p) && p.pos);
  const explorado = explorar(
    co.explorado,
    aLaVista(
      co.mapa,
      ojos.map((p) => p.pos!),
    ),
  );
  if (explorado === co.explorado) return;
  await c.tx`update combate set explorado = ${explorado} where id = ${co.id}`;
  co.explorado = explorado;
}

/** Lo mueve a `hasta` gastando `costo` pies de su turno (en la base y en memoria). */
async function moverA(c: Contexto, co: Combate, p: Participante, hasta: Casilla, costo: number) {
  const huella = p.pos ? [...p.huella, ...camino(co.mapa, p.pos, hasta)] : p.huella;
  await c.tx`update participante set pos_x = ${hasta.x}, pos_y = ${hasta.y}, movido = movido + ${costo},
    huella = ${c.tx.json(huella as never)}, version = version + 1, updated_at = now() where id = ${p.id}`;
  Object.assign(p, { pos: hasta, movido: p.movido + costo, huella });
  if (!esEnemigo(p)) await explorarMapa(c, co);
}

/** Si el objetivo queda fuera del alcance del ataque, el error dice a cuánto está, para que el DM lo acerque. */
function verAlcance(co: Combate, atacante: Participante, objetivo: Participante, alcance: number) {
  if (!atacante.pos || !objetivo.pos) return;
  if (!lineaDeVision(co.mapa, atacante.pos, objetivo.pos))
    throw new ErrorHerramienta(
      `${atacante.nombre} no ve a ${objetivo.nombre}: hay ${OBSTACULO[co.mapa.tipo]} en medio. Que se mueva para tenerlo a la vista.`,
    );
  const d = distanciaPies(atacante.pos, objetivo.pos);
  if (d > alcance)
    throw new ErrorHerramienta(
      `${objetivo.nombre} está a ${d} pies de ${atacante.nombre} (en ${nombreCasilla(objetivo.pos)}) y ese ataque llega a ${alcance}. ` +
        `Si es su turno, acercalo con mover; si ataca a distancia, pasá alcance_pies.`,
    );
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
  let fase: string | null = null;
  if (impacta) {
    danio = tirarDanio(a.danio, critico, c.rng).total;
    fase = await daniar(c, co, objetivo, danio, critico);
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
    ...(fase && { fase }),
  };
}

/**
 * Descuenta el daño al objetivo (en la base y en memoria). Si es un jefe que llega a la mitad de su vida,
 * pasa a la fase 2 y devuelve el aviso para narrarlo.
 */
async function daniar(
  c: Contexto,
  co: Combate,
  objetivo: Participante,
  danio: number,
  critico: boolean,
): Promise<string | null> {
  if (objetivo.personajeId) {
    const p = await personaje(c, objetivo.nombre);
    const v = aplicarDanio(vidaDe(p), danio, { modo: co.modo, critico });
    await guardarVida(c, p.id, v);
    Object.assign(objetivo, { pv: v.pv, estado: v.estado });
    return null;
  }
  const pv = Math.max(0, objetivo.pv - danio);
  const fase = objetivo.jefe && objetivo.fase === 1 && pv > 0 && pv <= objetivo.pvMax / 2 ? 2 : objetivo.fase;
  await c.tx`update participante set pv_actual = ${pv}, fase = ${fase}, version = version + 1, updated_at = now()
    where id = ${objetivo.id}`;
  const cambio = fase !== objetivo.fase;
  Object.assign(objetivo, { pv, fase, estado: pv > 0 ? "consciente" : "caido" });
  return cambio ? segundaFase(c, co, objetivo) : null;
}

/** El jefe pasa a su segunda fase: aplica lo que hace y devuelve el aviso para narrarlo. */
async function segundaFase(c: Contexto, co: Combate, jefe: Participante): Promise<string> {
  const f: Fase2 = jefe.fase2 ?? { tipo: "furia" };
  if (f.tipo === "furia")
    return `${jefe.nombre} entra en su segunda fase: se enfurece y ataca dos veces por turno`;
  if (f.tipo === "aguante") {
    const cura = Math.min(jefe.pvMax - jefe.pv, Math.floor(jefe.pvMax / 4));
    jefe.pv += cura;
    jefe.ca += 2;
    await c.tx`update participante set pv_actual = ${jefe.pv}, ca = ${jefe.ca} where id = ${jefe.id}`;
    return `${jefe.nombre} entra en su segunda fase: recupera el aliento (se cura ${cura} PV) y se cubre mejor (+2 a la CA)`;
  }
  // Refuerzos: aparecen en las casillas libres más cercanas al jefe y juegan justo después de él.
  const [m] = await c.tx`select id, nombre, datos from monstruo where id = ${f.monstruoId}`;
  const [{ iniciativa }] =
    (await c.tx`select iniciativa from participante where id = ${jefe.id}`) as unknown as [
      { iniciativa: number },
    ];
  const d = m!.datos as DatosMonstruo;
  const ya = [...co.participantes.values()].filter(
    (p) => p.nombre === m!.nombre || p.nombre.startsWith(`${m!.nombre} `),
  );
  const libres = jefe.pos
    ? alcanzables(jefe.pos, Infinity, ocupadas(co, jefe), co.mapa).sort(
        (a, b) => distanciaPies(a, jefe.pos!) - distanciaPies(b, jefe.pos!),
      )
    : [];
  const nuevos: Participante[] = [];
  for (let i = 0; i < f.cantidad; i++) {
    const pos = libres[i] ?? null;
    const nuevo: Participante = {
      id: crypto.randomUUID(),
      nombre: `${m!.nombre} ${ya.length + i + 1}`,
      personajeId: null,
      ca: d.ca,
      pv: d.pv,
      pvMax: d.pv,
      estado: "consciente",
      ataque: d.ataque,
      vd: 0, // shortcut: los refuerzos no dan XP; sumarla si el grupo lo pide
      pos,
      velocidad: d.velocidad ?? 30,
      movido: 0,
      jefe: false,
      fase: 1,
      fase2: null,
      condiciones: [],
      huella: [],
    };
    await c.tx`insert into participante (id, combate_id, monstruo_id, nombre, iniciativa, pv_actual, pv_max, ca, pos_x, pos_y)
      values (${nuevo.id}, ${co.id}, ${m!.id}, ${nuevo.nombre}, ${iniciativa}, ${d.pv}, ${d.pv}, ${d.ca},
        ${pos?.x ?? null}, ${pos?.y ?? null})`;
    co.participantes.set(nuevo.id, nuevo);
    nuevos.push(nuevo);
  }
  const en = co.orden.indexOf(jefe.id) + 1;
  co.orden.splice(en, 0, ...nuevos.map((n) => n.id));
  if (en <= co.indice) co.indice += nuevos.length;
  await c.tx`update combate set orden = ${co.orden}::uuid[], turno_idx = ${co.indice} where id = ${co.id}`;
  return `${jefe.nombre} entra en su segunda fase: llama refuerzos y llegan ${nuevos.map((n) => n.nombre).join(", ")}`;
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
 * Después de dañar a un personaje fuera de un ataque (una trampa, aplicar_danio): si hay combate y ya no queda
 * ningún personaje en pie, lo termina. Devuelve el fin, o null.
 */
export async function revisarFinDelCombate(c: Contexto) {
  const co = await cargar(c.tx, c.campaniaId, true);
  return co ? verFin(c, co) : null;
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
    // Empieza su turno: recupera todo su movimiento y se borran las huellas del turno anterior.
    if (actual.movido > 0 || actual.huella.length > 0) {
      await c.tx`update participante set movido = 0, huella = '[]' where id = ${actual.id}`;
      Object.assign(actual, { movido: 0, huella: [] });
    }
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
    if (!puedeActuar(condicionesDe(actual))) {
      acciones.push({ pierde_el_turno: actual.nombre, condiciones: actual.condiciones });
      continue;
    }
    const objetivos = [...co.participantes.values()].filter((p) => !esEnemigo(p) && enPie(p));
    if (!actual.pos) {
      // Combate sin grilla (empezado antes de la 3.1): ataca a cualquiera, como antes.
      const objetivo = objetivos[entero(c.rng, 0, objetivos.length - 1)]!;
      acciones.push(
        await resolver(c, co, actual.nombre, objetivo, {
          ...actual.ataque!,
          modo: modoContra(actual, objetivo),
        }),
      );
      fin = await verFin(c, co);
      continue;
    }
    // Va por el más cercano a pie (si empatan, uno al azar), se acerca con su velocidad y ataca si llega.
    const aPie = recorrido(co.mapa, actual.pos);
    const ancho = tamanio(co.mapa).ancho;
    const camino = (p: Participante) => (p.pos ? aPie[p.pos.y * ancho + p.pos.x]! : Infinity);
    const lejos = (p: Participante) => (p.pos ? distanciaPies(actual.pos!, p.pos) : Infinity);
    const cerca = Math.min(...objetivos.map(camino));
    const masCerca = objetivos.filter((p) => camino(p) === cerca);
    const objetivo = masCerca[entero(c.rng, 0, masCerca.length - 1)]!;
    if (objetivo.pos && lejos(objetivo) > ALCANCE_CUERPO_A_CUERPO) {
      const hasta = pasoHacia(actual.pos, objetivo.pos, actual.velocidad, ocupadas(co, actual), co.mapa);
      if (hasta.x !== actual.pos.x || hasta.y !== actual.pos.y)
        await moverA(c, co, actual, hasta, aPie[hasta.y * ancho + hasta.x]!);
    }
    if (lejos(objetivo) <= ALCANCE_CUERPO_A_CUERPO) {
      // Un jefe furioso ataca dos veces (al mismo, si sigue en pie).
      const ataques = actual.jefe && actual.fase === 2 && (actual.fase2?.tipo ?? "furia") === "furia" ? 2 : 1;
      for (let n = 0; n < ataques && enPie(objetivo) && !fin; n++) {
        acciones.push(
          await resolver(c, co, actual.nombre, objetivo, {
            ...actual.ataque!,
            modo: modoContra(actual, objetivo),
          }),
        );
        fin = await verFin(c, co);
      }
    } else {
      acciones.push({
        se_acerca: actual.nombre,
        hacia: objetivo.nombre,
        llego_a: nombreCasilla(actual.pos),
        queda_a_pies: lejos(objetivo),
      });
    }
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
            jefe: z
              .boolean()
              .default(false)
              .describe(
                "El jefe del encuentro (uno solo, con cantidad 1): doble de PV y, a mitad de vida, entra en su segunda fase",
              ),
            fase2: z
              .enum(FASES_2)
              .default("furia")
              .describe(
                "Qué hace el jefe en su segunda fase: furia (ataca dos veces por turno), refuerzos (llegan aliados: pasá refuerzos) o aguante (se cura un cuarto de su vida y +2 a la CA). Elegí lo que cuadre con el monstruo",
              ),
            refuerzos: z
              .object({
                monstruo: z.string().min(1).describe("Monstruo del catálogo"),
                cantidad: z.number().int().min(1).max(4).default(2),
              })
              .optional()
              .describe("Solo con fase2 refuerzos: quiénes llegan"),
          }),
        )
        .min(1)
        .max(6),
      mapa: z
        .enum(TIPOS_MAPA)
        .default("llano")
        .describe(
          "El terreno, según dónde pelean: mazmorra (salas y pasillos), cueva (roca), bosque (árboles que tapan la vista) o llano (abierto, sin obstáculos)",
        ),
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
      const jefes = e.enemigos.filter((x) => x.jefe);
      if (jefes.length > 1 || jefes.some((x) => x.cantidad > 1))
        throw new ErrorHerramienta("Hay un solo jefe por combate: marcá jefe en un enemigo con cantidad 1.");
      const delCatalogo = (nombre: string) => {
        const n = normalizar(nombre);
        const m = catalogo.find((x) =>
          [normalizar(x.nombre), x.slug].some((k) => k === n || `${k}s` === n || `${k}es` === n),
        );
        if (!m) {
          const nombres = catalogo.map((x) => x.nombre).join(", ");
          throw new ErrorHerramienta(
            `"${nombre}" no está en el catálogo. Usá el más parecido de: ${nombres}.`,
          );
        }
        return m;
      };
      // El mismo monstruo pedido en varias partes se numera seguido (Goblin 1, Goblin 2): dos iguales confunden.
      const cuantos = new Map<string, number>();
      for (const pedido of e.enemigos) {
        const id = delCatalogo(pedido.monstruo).id as string;
        cuantos.set(id, (cuantos.get(id) ?? 0) + pedido.cantidad);
      }
      const numerados = new Map<string, number>();
      for (const pedido of e.enemigos) {
        const m = delCatalogo(pedido.monstruo);
        const d = m.datos as DatosMonstruo;
        if (pedido.jefe && pedido.fase2 === "refuerzos" && !pedido.refuerzos)
          throw new ErrorHerramienta("Con fase2 refuerzos, pasá refuerzos: qué monstruo llega y cuántos.");
        const fase2: Fase2 | null = !pedido.jefe
          ? null
          : pedido.fase2 === "refuerzos"
            ? {
                tipo: "refuerzos",
                monstruoId: delCatalogo(pedido.refuerzos!.monstruo).id,
                cantidad: pedido.refuerzos!.cantidad,
              }
            : { tipo: pedido.fase2 === "aguante" ? "aguante" : "furia" };
        for (let i = 1; i <= pedido.cantidad; i++) {
          const id = crypto.randomUUID();
          const n = (numerados.get(m.id) ?? 0) + 1;
          numerados.set(m.id, n);
          const nombre = cuantos.get(m.id)! > 1 ? `${m.nombre} ${n}` : m.nombre;
          const pv = pedido.jefe ? d.pv * 2 : d.pv;
          filas.push({
            id,
            monstruo_id: m.id,
            nombre,
            ca: d.ca,
            pv_actual: pv,
            pv_max: pv,
            es_jefe: pedido.jefe,
            fase2: fase2 && c.tx.json(fase2 as never),
          });
          bonos.push({ id, bonoIniciativa: d.iniciativa });
        }
      }
      // Personajes y enemigos se reparten la grilla: cada fila tiene su casilla en el mismo orden.
      const enemigosN = filas.length - personajes.length;
      const mapa = generarMapa(e.mapa, c.rng);
      const lugares = ubicacionesIniciales(personajes.length, enemigosN, mapa);
      [...lugares.personajes, ...lugares.enemigos].forEach((pos, i) =>
        Object.assign(filas[i]!, { pos_x: pos.x, pos_y: pos.y }),
      );
      const tiradas = tirarIniciativa(bonos, c.rng);
      const [co] = await c.tx`insert into combate (campania_id, orden, mapa)
        values (${c.campaniaId}, ${tiradas.map((t) => t.id)}::uuid[], ${c.tx.json(mapa as never)}) returning id`;
      const iniciativa = new Map(tiradas.map((t) => [t.id, t.total]));
      for (const f of filas) {
        await c.tx`insert into participante ${c.tx({ ...f, combate_id: co!.id, iniciativa: iniciativa.get(f.id as string)! })}`;
      }
      const combate = (await cargar(c.tx, c.campaniaId, false))!;
      await explorarMapa(c, combate);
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
      alcance_pies: z
        .number()
        .int()
        .min(5)
        .max(600)
        .default(ALCANCE_CUERPO_A_CUERPO)
        .describe(
          "Hasta dónde llega: 5 cuerpo a cuerpo; arco corto 80, arco largo 150, conjuros según su alcance",
        ),
    }),
    async (c, e) => {
      const co = await activo(c);
      const atacante = buscar(co, e.atacante);
      const objetivo = buscar(co, e.objetivo);
      if (!enPie(atacante))
        throw new ErrorHerramienta(`${atacante.nombre} no está en condiciones de atacar.`);
      if (objetivo.estado === "muerto" || objetivo.estado === "caido")
        throw new ErrorHerramienta(`${objetivo.nombre} ya cayó.`);
      verAlcance(co, atacante, objetivo, e.alcance_pies);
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
          : { tipo: "ataque", ...comun, bono, modo: modoContra(atacante, objetivo, e.modo) };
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
        modo: modoContra(atacante, objetivo, e.modo),
        seguro: e.impacto_seguro,
      });
      const fin = await verFin(c, co);
      return { ...r, ...(fin && { fin }) };
    },
  ),

  herramienta(
    "mover",
    "Mueve en la grilla a quien tiene el turno, con el movimiento que le queda (su velocidad por turno). Pasá 'hacia' para que se acerque a alguien (queda al lado si le alcanza) o 'a' con una casilla como 'C4'. Los jugadores también mueven su ficha solos desde el panel; los enemigos se mueven solos en pasar_turno.",
    z.object({
      quien: z
        .string()
        .min(1)
        .describe("Quien se mueve, tal como figura en el combate (el que tiene el turno)"),
      hacia: z.string().min(1).optional().describe("Nombre de alguien del combate al que se acerca"),
      a: z
        .string()
        .regex(/^[A-Za-z]\d{1,2}$/, "Una casilla como 'C4'")
        .optional()
        .describe("Casilla de destino, por ejemplo 'C4' (columna en letra, fila en número)"),
      correr: z.boolean().default(false).describe("Usa su acción para correr: el doble de movimiento"),
    }),
    async (c, e) => {
      const co = await activo(c);
      const p = buscar(co, e.quien);
      const turno = co.participantes.get(co.orden[co.indice]!)!;
      if (p.id !== turno.id)
        throw new ErrorHerramienta(
          `Ahora es el turno de ${turno.nombre}: solo se mueve quien tiene el turno.`,
        );
      if (!enPie(p)) throw new ErrorHerramienta(`${p.nombre} no está en condiciones de moverse.`);
      if (!p.pos) throw new ErrorHerramienta("Este combate empezó sin grilla: narrá el movimiento.");
      if (!e.hacia === !e.a)
        throw new ErrorHerramienta("Pasá 'hacia' (alguien) o 'a' (una casilla), uno de los dos.");
      const restantes = p.velocidad * (e.correr ? 2 : 1) - p.movido;
      let hasta: Casilla;
      if (e.hacia) {
        const objetivo = buscar(co, e.hacia);
        if (!objetivo.pos) throw new ErrorHerramienta(`${objetivo.nombre} no está en la grilla.`);
        hasta = pasoHacia(p.pos, objetivo.pos, Math.max(0, restantes), ocupadas(co, p), co.mapa);
        if (hasta.x === p.pos.x && hasta.y === p.pos.y)
          throw new ErrorHerramienta(
            distanciaPies(p.pos, objetivo.pos) <= ALCANCE_CUERPO_A_CUERPO
              ? `${p.nombre} ya está al lado de ${objetivo.nombre}.`
              : `A ${p.nombre} no le queda movimiento en este turno.`,
          );
      } else {
        const letra = e.a!.toUpperCase().charCodeAt(0) - 65;
        hasta = { x: letra, y: Number(e.a!.slice(1)) - 1 };
      }
      let costo: number;
      try {
        costo = validarMovimiento({
          desde: p.pos,
          hasta,
          restantes,
          ocupadas: ocupadas(co, p),
          mapa: co.mapa,
        });
      } catch (err) {
        if (err instanceof ErrorReglas) throw new ErrorHerramienta(err.message);
        throw err;
      }
      await moverA(c, co, p, hasta, costo);
      const cerca = [...co.participantes.values()]
        .filter(
          (o) => o.id !== p.id && o.pos && enPie(o) && distanciaPies(hasta, o.pos) <= ALCANCE_CUERPO_A_CUERPO,
        )
        .map((o) => o.nombre);
      return {
        quien: p.nombre,
        a: nombreCasilla(hasta),
        pies: costo,
        le_quedan: restantes - costo,
        cuerpo_a_cuerpo_con: cerca,
      };
    },
  ),

  herramienta(
    "condicion",
    "Pone o saca una condición del SRD (envenenado, derribado, asustado…) a un personaje jugador, en cualquier momento, o a un enemigo del combate. Cuentan solas en los ataques (ventaja o desventaja) y un enemigo incapacitado, aturdido, paralizado o petrificado pierde sus turnos. Sacala cuando se termine (se levanta, se le pasa el veneno). El descanso largo saca las de los personajes.",
    z.object({
      quien: z.string().min(1).describe("Personaje o enemigo, tal como figura"),
      condicion: z.enum(CONDICIONES).exclude(["inconsciente"]),
      poner: z.boolean().default(true).describe("false para sacarla"),
    }),
    async (c, e) => {
      const co = await cargar(c.tx, c.campaniaId, true);
      const enemigo =
        co &&
        [...co.participantes.values()].find(
          (p) => esEnemigo(p) && normalizar(p.nombre) === normalizar(e.quien),
        );
      const fila = enemigo ? null : await personaje(c, e.quien);
      const antes: string[] = enemigo ? enemigo.condiciones : fila!.condiciones;
      const despues = e.poner
        ? [...new Set([...antes, e.condicion])]
        : antes.filter((x) => x !== e.condicion);
      if (enemigo) await c.tx`update participante set condiciones = ${despues} where id = ${enemigo.id}`;
      else
        await c.tx`update personaje set condiciones = ${despues}, updated_at = now() where id = ${fila!.id}`;
      const nombre = enemigo?.nombre ?? fila!.nombre;
      await c.tx`insert into evento (campania_id, tipo, actor, datos) values (${c.campaniaId}, 'condicion',
        ${fila?.id ?? "dm"}, ${c.tx.json({ texto: `${nombre} ${e.poner ? "queda" : "ya no está"} ${e.condicion}` })})`;
      return { quien: nombre, condiciones: despues };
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
  const fase = await daniar(c, co, objetivo, danio, p.critico);
  const fin = await verFin(c, co);
  return {
    danio,
    fase,
    estado: esEnemigo(objetivo) ? pvAproximado(objetivo.pv, objetivo.pvMax) : objetivo.estado,
    fin,
  };
}

/**
 * El jugador mueve su ficha en su turno, con el movimiento que le queda. No pasa por el DM: lo ve en el
 * estado de la mesa la próxima vez que narra. Devuelve la campaña, para avisar a la sala.
 */
export async function moverMiFicha(perfilId: string, codigoSala: string, hasta: Casilla): Promise<string> {
  return db().begin(async (tx) => {
    const [pj] = await tx`select p.id, p.campania_id from personaje p join campania c on c.id = p.campania_id
      where c.codigo_sala = ${codigoSala} and c.deleted_at is null and p.perfil_id = ${perfilId}
        and p.estado <> 'muerto'`;
    if (!pj) throw new ErrorSala("Todavía no tenés personaje en esta sala.");
    const co = await cargar(tx, pj.campania_id, true);
    if (!co) throw new ErrorSala("No hay ningún combate en curso.");
    const turno = co.participantes.get(co.orden[co.indice]!)!;
    if (turno.personajeId !== pj.id) throw new ErrorSala(`Es el turno de ${turno.nombre}: esperá el tuyo.`);
    if (!enPie(turno) || !turno.pos) throw new ErrorSala("Ahora no podés moverte.");
    let costo: number;
    try {
      costo = validarMovimiento({
        desde: turno.pos,
        hasta,
        restantes: turno.velocidad - turno.movido,
        ocupadas: ocupadas(co, turno),
        mapa: co.mapa,
      });
    } catch (e) {
      if (e instanceof ErrorReglas) throw new ErrorSala(e.message);
      throw e;
    }
    const c = { tx, campaniaId: pj.campania_id, rng: rngDelSistema };
    const desde = turno.pos;
    await moverA(c, co, turno, hasta, costo);
    // El evento avisa a la sala por Realtime y deja el movimiento en el registro. `desde`, `costo` y `turno`
    // (combate, ronda y lugar en la ronda) sirven para deshacerlo mientras sea su turno.
    await tx`insert into evento (campania_id, tipo, actor, datos) values (${pj.campania_id}, 'mover', ${pj.id},
      ${tx.json({
        texto: `${turno.nombre} se movió a ${nombreCasilla(hasta)} (${costo} pies)`,
        desde,
        costo,
        turno: claveTurno(co),
      })})`;
    return pj.campania_id as string;
  });
}

/** Qué turno es: el mismo combate, la misma ronda y el mismo lugar en la ronda. */
const claveTurno = (co: Combate) => `${co.id}:${co.ronda}:${co.indice}`;

/**
 * Deshacer: tu ficha vuelve adonde empezó tu turno y recuperás los pies. Solo en tu turno y si todo lo que te
 * moviste fue tuyo (si el DM te movió, no se deshace). Lo que ya vieron del mapa queda visto.
 */
export async function deshacerMovimiento(perfilId: string, codigoSala: string): Promise<string> {
  return db().begin(async (tx) => {
    const [pj] = await tx`select p.id, p.campania_id from personaje p join campania c on c.id = p.campania_id
      where c.codigo_sala = ${codigoSala} and c.deleted_at is null and p.perfil_id = ${perfilId}
        and p.estado <> 'muerto'`;
    if (!pj) throw new ErrorSala("Todavía no tenés personaje en esta sala.");
    const co = await cargar(tx, pj.campania_id, true);
    if (!co) throw new ErrorSala("No hay ningún combate en curso.");
    const turno = co.participantes.get(co.orden[co.indice]!)!;
    if (turno.personajeId !== pj.id) throw new ErrorSala(`Es el turno de ${turno.nombre}: esperá el tuyo.`);
    if (turno.movido === 0) throw new ErrorSala("Todavía no te moviste en este turno.");
    const pasos = await tx<{ id: string; desde: Casilla; costo: number }[]>`
      select id, datos->'desde' as desde, (datos->>'costo')::int as costo from evento
      where campania_id = ${pj.campania_id} and tipo = 'mover' and actor = ${pj.id}
        and datos->>'turno' = ${claveTurno(co)}
      order by created_at`;
    const total = pasos.reduce((s, p) => s + p.costo, 0);
    if (pasos.length === 0 || total !== turno.movido)
      throw new ErrorSala("Ese movimiento no se puede deshacer: contale al DM adónde querés volver.");
    const inicio = pasos[0]!.desde;
    await tx`update participante set pos_x = ${inicio.x}, pos_y = ${inicio.y}, movido = 0, huella = '[]',
      version = version + 1, updated_at = now() where id = ${turno.id}`;
    await tx`delete from evento where id in ${tx(pasos.map((p) => p.id))}`;
    await tx`insert into evento (campania_id, tipo, actor, datos) values (${pj.campania_id}, 'mover', ${pj.id},
      ${tx.json({ texto: `${turno.nombre} volvió a ${nombreCasilla(inicio)} (deshizo su movimiento)` })})`;
    return pj.campania_id as string;
  });
}

export interface VistaCombate {
  ronda: number;
  turnoDe: string;
  /** Pies de movimiento que le quedan a quien tiene el turno. */
  restantes: number;
  /** Pies que ya se movió en su turno (para ofrecer «Deshacer»). */
  movido: number;
  ancho: number;
  alto: number;
  mapa: Mapa;
  /** Lo que el grupo ya vio ("0" y "1" por casilla); null si nadie miró todavía. */
  explorado: string | null;
  /** En orden de iniciativa. `pv` exacto para el DM; los jugadores ven `estado` de los enemigos. */
  participantes: {
    nombre: string;
    enemigo: boolean;
    pv: number;
    pvMax: number;
    estado: string;
    actual: boolean;
    personajeId: string | null;
    /** null en un combate empezado sin grilla. */
    pos: Casilla | null;
    jefe: boolean;
    fase: number;
    condiciones: string[];
    /** Por dónde caminó en su último turno. */
    huella: Casilla[];
  }[];
}

/** El combate en curso de la campaña, para el contexto del DM y el panel. null si no hay. */
export async function verCombate(campaniaId: string): Promise<VistaCombate | null> {
  const co = await cargar(db(), campaniaId, false);
  if (!co) return null;
  const turno = co.participantes.get(co.orden[co.indice]!)!;
  return {
    ronda: co.ronda,
    turnoDe: turno.nombre,
    restantes: Math.max(0, turno.velocidad - turno.movido),
    movido: turno.movido,
    ...tamanio(co.mapa),
    mapa: co.mapa,
    explorado: co.explorado,
    participantes: co.orden.map((id, i) => {
      const p = co.participantes.get(id)!;
      return {
        nombre: p.nombre,
        enemigo: esEnemigo(p),
        pv: p.pv,
        pvMax: p.pvMax,
        estado: esEnemigo(p) ? pvAproximado(p.pv, p.pvMax) : p.estado,
        actual: i === co.indice,
        personajeId: p.personajeId,
        pos: p.pos,
        jefe: p.jefe,
        fase: p.fase,
        condiciones: p.condiciones,
        huella: p.huella,
      };
    }),
  };
}
