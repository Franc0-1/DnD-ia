import "server-only";
import { z } from "zod";
import { ErrorSala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { ataquesConLoQueSabe, buscarConjuro } from "@/modulos/personajes";
import {
  aLaVistaConLuz,
  ataquesDelTurno,
  deEsteTurno,
  golpeAdicional,
  pegaBienEnElAgua,
  piesQueQuita,
  porQueNoPega,
  tieneRasgo,
  type ConEquipo,
  type EsteTurno,
  type Golpe,
  puestoAjeno,
  leerLineaDeAtaque,
  reconocerArma,
  cargaDe,
  velocidadConCarga,
  esFuenteDeLuz,
  FUENTES_DE_LUZ,
  iluminacion,
  LUCES,
  veCasilla,
  visionDeRaza,
  type FuenteDeLuz,
  type Luz,
  ajustarDanio,
  armarEncuentro,
  dificultadDe,
  bonoFuria,
  esTipoDanio,
  lineaAgotamiento,
  velocidadConAgotamiento,
  type Defensas,
  dadosCastigo,
  dadosFurtivo,
  espaciosDe,
  distanciaPies,
  type Gente,
  entero,
  alcanzables,
  camino,
  cobertura,
  COBERTURA,
  bonoCompetencia,
  dadoArtesMarciales,
  EFECTOS_DE_COMBATE,
  sinVelocidad,
  criticoAutomatico,
  esMediano,
  esSemiorco,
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
  tirar,
  tirarDanio,
  estaEstable,
  ordenarIniciativa,
  tirarIniciativa,
  TIPOS_MAPA,
  textoEfectos,
  tamanio,
  ubicacionesIniciales,
  validarMovimiento,
  xpPorVd,
  type Casilla,
  type Mapa,
  type Modo,
  type ModoMuerte,
  enClase,
  golpesDe,
  type ConClases,
} from "@/modulos/reglas";
import {
  dados,
  daniarMontura,
  daniarPersonaje,
  efectosDe,
  ErrorHerramienta,
  guardarEfectos,
  lleva,
  bonoDe,
  modoPorRasgos,
  herramienta,
  normalizar,
  pedirTirada,
  personaje,
  quienDe,
  textoPedido,
  vidaDe,
  type Contexto,
  type Efectos,
  type Extra,
  type Pedido,
} from "./herramienta";
import { conQueAtaca, verExtra, type ConQue } from "./con-que";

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
  /** Modificadores de Fuerza, Destreza y Sabiduría, bono de Percepción y tamaño (para agarrar, empujar y buscar). */
  fue?: number;
  des?: number;
  sab?: number;
  percepcion?: number;
  tamanio?: string;
  /** Lo que nada, en pies; sin el dato no sabe nadar. */
  velocidad_nado?: number;
  /** Hasta dónde ve en la oscuridad, en pies. */
  vision_oscuridad?: number;
  /** Daño que resiste (mitad), que no le hace nada o que le hace el doble, y condiciones que no le entran. */
  resistencias?: string[];
  inmunidades?: string[];
  vulnerabilidades?: string[];
  inmune_condiciones?: string[];
}

/** Las defensas de un monstruo del catálogo, como las usa `ajustarDanio`. */
const defensasDe = (m: Partial<DatosMonstruo>): Defensas => ({
  resistencias: (m.resistencias ?? []).filter(esTipoDanio),
  inmunidades: (m.inmunidades ?? []).filter(esTipoDanio),
  vulnerabilidades: (m.vulnerabilidades ?? []).filter(esTipoDanio),
});

/** Las defensas de un monstruo en palabras, para el DM; "" si no tiene. */
const textoDefensas = (m: Partial<DatosMonstruo>) =>
  [
    m.vulnerabilidades?.length && `vulnerable a ${m.vulnerabilidades.join(", ")}`,
    m.resistencias?.length && `resiste ${m.resistencias.join(", ")}`,
    m.inmunidades?.length && `inmune a ${m.inmunidades.join(", ")}`,
    m.inmune_condiciones?.length && `no puede quedar ${m.inmune_condiciones.join(", ")}`,
  ]
    .filter(Boolean)
    .join("; ");

/** Hasta dónde llega un ataque cuerpo a cuerpo, en pies. */
export const ALCANCE_CUERPO_A_CUERPO = 5;

/** De menor a mayor: se puede agarrar o empujar a alguien de hasta un tamaño más que uno. */
export const TAMANIOS = ["pequeno", "mediano", "grande"] as const;
export const indiceTamanio = (t: string) => Math.max(0, TAMANIOS.indexOf(t as never));
/** Medianos (halflings) y gnomos son pequeños; el resto de las razas, medianas. */
export const tamanioDeRaza = (raza: string) => (/mediano|halfling|gnom/i.test(raza) ? "pequeno" : "mediano");

export interface Participante {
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
  /** El tipo del monstruo ("muerto viviente", "bestia"…); "" para los personajes. */
  tipo: string;
  /** Lo que tiene activo por sus rasgos (furia, forma salvaje…); {} para los enemigos. */
  efectos: Efectos;
  /** Ya usó su reacción en esta ronda (la recupera al empezar su turno). */
  reaccion: boolean;
  /** pequeno, mediano o grande. */
  tamanio: string;
  /** Un mediano (de los personajes): pasa por el lugar de cualquiera más grande. */
  mediano?: boolean;
  /** Los modificadores del monstruo para agarrar, empujar y buscar escondidos; null en los personajes. */
  stats: { fue: number; des: number; percepcion: number } | null;
  /** Nivel de agotamiento (0 en los enemigos). */
  agotamiento: number;
  /** Los datos del monstruo en el catálogo (defensas incluidas); null en los personajes. */
  datos: DatosMonstruo | null;
  /** Hasta dónde ve en la oscuridad, en pies (0 si no puede). */
  oscuridad: number;
  /** Lo que lleva encendido; null si nada. */
  fuente: FuenteDeLuz | null;
  /** Su velocidad de nado, en pies (0 si no tiene). */
  nado: number;
  /** Tiene la dote Combatiente montado. */
  jineteExperto: boolean;
}

/** Algo que se va solo: una condición al terminar el turno de alguien, o la huida de un expulsado. */
export type Expira =
  | { tipo: "condicion"; quien: string; condicion: string; de: string; ronda: number }
  | { tipo: "expulsado"; quien: string; hasta: number }
  // Ayuda: `quien` ataca a `contra` con ventaja (o, sin `contra`, hace su próxima prueba con ventaja), hasta que
  // empiece el próximo turno de `de`.
  | { tipo: "ayuda"; quien: string; contra: string | null; de: string }
  // `de` tiene agarrado a `quien`: se suelta si `de` queda incapacitado o se separan.
  | { tipo: "agarre"; quien: string; de: string };

/** Muertos vivientes e infernales: los que expulsa el paladín y los que reciben más castigo divino. */
export const esMaldito = (p: { tipo: string }) => /muerto viviente|infernal|demonio|diablo/.test(p.tipo);

/** Las condiciones que cuentan en una tirada: las suyas más las de estar a 0 PV. */
export const condicionesDe = (p: Participante) =>
  condicionesEfectivas(p.estado === "inconsciente" ? [...p.condiciones, "inconsciente"] : p.condiciones);

/** Derribado: pararse le cuesta la mitad de su velocidad (0 si está de pie). */
const costoDeLevantarse = (p: Participante) =>
  p.condiciones.includes("derribado") ? Math.floor(p.velocidad / 2) : 0;

/** Se para: deja de estar derribado y gasta la mitad de su movimiento. Devuelve lo que le costó. */
async function levantarse(c: Contexto, p: Participante) {
  const costo = costoDeLevantarse(p);
  // Con la velocidad en 0 (agarrado, paralizado) no se puede parar.
  if (!costo || sinVelocidad(condicionesDe(p))) return 0;
  const condiciones = p.condiciones.filter((x) => x !== "derribado");
  if (p.personajeId)
    await c.tx`update personaje set condiciones = ${condiciones} where id = ${p.personajeId}`;
  else await c.tx`update participante set condiciones = ${condiciones} where id = ${p.id}`;
  await c.tx`update participante set movido = movido + ${costo} where id = ${p.id}`;
  Object.assign(p, { condiciones, movido: p.movido + costo });
  return costo;
}

/** Ventaja o desventaja según las condiciones de los dos, combinada con la que pidió el DM. */
function modoContra(
  co: Combate,
  atacante: Participante,
  objetivo: Participante,
  pedido: Modo = "normal",
): Modo {
  const cuerpoACuerpo =
    !atacante.pos || !objetivo.pos || distanciaPies(atacante.pos, objetivo.pos) <= ALCANCE_CUERPO_A_CUERPO;
  const porCondiciones = modoDeAtaque({
    atacante: condicionesDe(atacante),
    objetivo: condicionesDe(objetivo),
    cuerpoACuerpo,
    agotamiento: atacante.agotamiento,
  });
  // Ataque temerario: lo atacan con ventaja; Defensa paciente: con desventaja.
  // Escondido: el que no ve a su atacante le pega con ventaja; al escondido lo atacan con desventaja.
  // A oscuras: el que no ve a su objetivo le pega con desventaja; al que no ve a su atacante, le pegan con ventaja.
  const luces = lucesDe(co);
  const porLuz: Modo[] = [
    ve(co, atacante, objetivo.pos, luces) ? "normal" : "desventaja",
    ve(co, objetivo, atacante.pos, luces) ? "normal" : "ventaja",
  ];
  const porRasgos: Modo[] = [
    objetivo.efectos.temerario ? "ventaja" : "normal",
    objetivo.efectos.esquiva ? "desventaja" : "normal",
    atacante.efectos.escondido ? "ventaja" : "normal",
    objetivo.efectos.escondido ? "desventaja" : "normal",
  ];
  return combinarModos(pedido, porCondiciones, ...porRasgos, ...porLuz);
}

export const FASES_2 = ["furia", "refuerzos", "aguante"] as const;
type Fase2 =
  { tipo: "furia" } | { tipo: "aguante" } | { tipo: "refuerzos"; monstruoId: string; cantidad: number };

export interface Combate {
  id: string;
  ronda: number;
  indice: number;
  orden: string[];
  modo: ModoMuerte;
  participantes: Map<string, Participante>;
  mapa: Mapa;
  /** Lo que el grupo ya vio, "0" y "1" por casilla; null si todavía no se calculó. */
  explorado: string | null;
  expiran: Expira[];
  /** La luz del lugar; las antorchas y linternas de cada uno se suman. */
  luz: Luz;
  /** Pelean bajo el agua. */
  agua: boolean;
  /** Los personajes que no tiraron iniciativa; null si el orden ya está. Vacío: ya se puede ordenar. */
  faltanIniciativa: string[] | null;
  /** El orden se armó recién, en esta misma herramienta: el primero todavía no jugó. */
  recienOrdenado?: boolean;
}

/** La luz de cada casilla ("2", "1", "0"): la del lugar más lo que lleva encendido cada uno. */
const lucesDe = (co: Combate) =>
  iluminacion(
    co.mapa,
    co.luz,
    [...co.participantes.values()].flatMap((p) =>
      p.pos && p.fuente ? [{ pos: p.pos, fuente: p.fuente }] : [],
    ),
  );

/** Si `a` ve la casilla (por defecto, donde está `b`): sin paredes en medio y con luz, o con visión en la oscuridad. */
export const ve = (co: Combate, a: Participante, b: Casilla | null, luces = lucesDe(co)) =>
  !a.pos || !b || veCasilla(co.mapa, luces, a.pos, a.oscuridad, b);

/** Lo que ve el grupo ahora ("1" y "0" por casilla): los personajes en pie, con su luz y su visión. */
const vistaDelGrupo = (co: Combate, luces = lucesDe(co)) =>
  aLaVistaConLuz(
    co.mapa,
    luces,
    [...co.participantes.values()]
      .filter((p) => !esEnemigo(p) && enPie(p) && p.pos)
      .map((p) => ({ pos: p.pos!, oscuridad: p.oscuridad })),
  );

/** Cómo ven los jugadores la vida de un enemigo: sin números. */
export function pvAproximado(pv: number, pvMax: number): string {
  if (pv <= 0) return "caído";
  if (pv >= pvMax) return "ileso";
  return pv > pvMax / 2 ? "herido" : "muy herido";
}

export const esEnemigo = (p: Participante) => p.personajeId === null;
export const enPie = (p: Participante) => p.estado === "consciente";

export async function cargar(
  q: Contexto["tx"] | ReturnType<typeof db>,
  campaniaId: string,
  bloquear: boolean,
): Promise<Combate | null> {
  const [c] = bloquear
    ? await q`select co.id, co.ronda, co.turno_idx, co.orden, co.mapa, co.explorado, co.expiran, co.luz, co.agua, ca.modo_muerte from combate co
        join campania ca on ca.id = co.campania_id
        where co.campania_id = ${campaniaId} and co.estado = 'activo' for update of co`
    : await q`select co.id, co.ronda, co.turno_idx, co.orden, co.mapa, co.explorado, co.expiran, co.luz, co.agua, ca.modo_muerte from combate co
        join campania ca on ca.id = co.campania_id
        where co.campania_id = ${campaniaId} and co.estado = 'activo'`;
  if (!c) return null;
  const filas =
    await q`select pa.id, pa.nombre, pa.personaje_id, pa.iniciativa, pa.ca, pa.pv_actual, pa.pv_max, m.datos, m.vd, m.tipo,
      pa.pos_x, pa.pos_y, pa.movido, pa.es_jefe, pa.fase, pa.fase2, pa.huella, pa.reaccion, pa.luz, p.efectos, p.raza, p.agotamiento, p.puesto, p.rasgos,
      coalesce((p.efectos->'forma'->>'velocidad')::int, p.velocidad) as p_velocidad,
      p.fue as p_fue, p.equipo as p_equipo,
      p.mo_cobre + p.mo_plata + p.mo_electro + p.mo_oro + p.mo_platino as p_monedas,
      coalesce((select jsonb_agg(jsonb_build_object('nombre', o.nombre, 'cantidad', i.cantidad))
        from inventario i join objeto o on o.id = i.objeto_id where i.personaje_id = p.id), '[]') as p_objetos,
      coalesce(p.condiciones, pa.condiciones) as condiciones,
      p.pv_actual as p_pv, p.pv_tope as p_pv_max, p.estado as p_estado,
      coalesce((p.efectos->'forma'->>'ca')::int, p.ca + (magia(p.id)->>'ca')::int) as p_ca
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
        // Pasado de peso anda a 5 pies (o no se mueve); en forma salvaje, la bestia no carga el equipo.
        velocidad: f.personaje_id
          ? f.efectos?.forma
            ? f.p_velocidad
            : f.efectos?.montura?.montado
              ? f.efectos.montura.velocidad
              : velocidadConCarga(
                  f.p_velocidad,
                  cargaDe(f.p_fue, f.p_equipo, f.p_objetos, Number(f.p_monedas)).velocidadMaxima,
                ) - piesQueQuita(f.raza ?? "", f.p_fue, f.puesto)
          : ((f.datos as DatosMonstruo).velocidad ?? 30),
        tipo: f.tipo ?? "",
        efectos: (f.efectos ?? {}) as Efectos,
        reaccion: f.reaccion,
      };
      const m = (f.datos ?? {}) as DatosMonstruo;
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
              tamanio: tamanioDeRaza(f.raza ?? ""),
              mediano: esMediano(f.raza ?? ""),
              stats: null,
              agotamiento: f.agotamiento,
              datos: null,
              oscuridad: visionDeRaza(f.raza ?? ""),
              fuente: esFuenteDeLuz(f.efectos?.luz) ? f.efectos.luz : null,
              nado: f.efectos?.forma?.nado ?? 0,
              jineteExperto: tieneRasgo({ rasgos: f.rasgos }, /combatiente montado|mounted combatant/),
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
              ataque: m.ataque,
              vd: Number(f.vd),
              tamanio: m.tamanio ?? "mediano",
              stats: { fue: m.fue ?? 0, des: m.des ?? 0, percepcion: m.percepcion ?? m.sab ?? 0 },
              agotamiento: 0,
              datos: m,
              oscuridad: m.vision_oscuridad ?? 0,
              fuente: f.luz,
              nado: m.velocidad_nado ?? 0,
              jineteExperto: false,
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
    expiran: c.expiran as Expira[],
    luz: c.luz,
    agua: c.agua,
    faltanIniciativa: filas.some((f) => f.iniciativa === null)
      ? filas.filter((f) => f.iniciativa === null && f.p_estado !== "muerto").map((f) => f.nombre)
      : null,
  };
}

/** El combate en curso, bloqueado y con su orden; null si no hay. Mientras falte iniciativa nadie hace nada. */
export async function combateActivo(c: Contexto) {
  const co = await cargar(c.tx, c.campaniaId, true);
  if (co?.faltanIniciativa?.length)
    throw new ErrorHerramienta(
      `Todavía no empezó la pelea: falta que tiren iniciativa ${co.faltanIniciativa.join(", ")}. Ya les apareció el botón: esperalos.`,
    );
  // El que faltaba murió: se empieza con los que están.
  if (co?.faltanIniciativa) await ordenarCombate(c, co);
  return co;
}

/** Ya tiraron todos: arma el orden y deja el turno en el primero. */
async function ordenarCombate(c: Contexto, co: Combate) {
  await c.tx`update participante set iniciativa = 0 where combate_id = ${co.id} and iniciativa is null`;
  const filas = await c.tx<
    { id: string; total: number; bono: number }[]
  >`select pa.id, pa.iniciativa as total,
      coalesce(floor((p.des - 10) / 2.0), (m.datos->>'iniciativa')::int)::int as bono
    from participante pa left join personaje p on p.id = pa.personaje_id left join monstruo m on m.id = pa.monstruo_id
    where pa.combate_id = ${co.id} and pa.id = any(${co.orden}::uuid[])`;
  const orden = ordenarIniciativa(filas, c.rng);
  Object.assign(co, {
    orden: orden.map((f) => f.id),
    indice: 0,
    faltanIniciativa: null,
    recienOrdenado: true,
  });
  await c.tx`update combate set orden = ${co.orden}::uuid[], turno_idx = 0, version = version + 1, updated_at = now()
    where id = ${co.id}`;
}

/**
 * Ya tiraron todos: arma el orden y, si le toca a un personaje, empieza su turno. Los que no juega nadie (un enemigo,
 * un caído estable) quedan para pasar_turno, así el DM los narra.
 */
export async function empezarPelea(c: Contexto, co: Combate) {
  await ordenarCombate(c, co);
  const primero = turnoActual(co);
  if (!esEnemigo(primero) && !estaEstable(vidaDe(await personaje(c, primero.nombre))))
    await hastaUnJugador(c, co, false);
  return { orden: co.orden.map((id) => co.participantes.get(id)!.nombre), primero: primero.nombre };
}

/** El jugador tira su iniciativa; con la última empieza la pelea. null si todavía falta alguien. */
export async function tirarSuIniciativa(c: Contexto, personajeId: string, total: number) {
  const co = await cargar(c.tx, c.campaniaId, true);
  const yo = co && [...co.participantes.values()].find((x) => x.personajeId === personajeId);
  if (!co?.faltanIniciativa || !yo) throw new ErrorHerramienta("esa pelea ya no espera tu iniciativa.");
  await c.tx`update participante set iniciativa = ${total} where id = ${yo.id}`;
  if (co.faltanIniciativa.some((n) => n !== yo.nombre)) return null;
  return empezarPelea(c, co);
}

export async function guardarExpiran(c: Contexto, co: Combate) {
  await c.tx`update combate set expiran = ${c.tx.json(co.expiran as never)} where id = ${co.id}`;
}

/** Lo que avanza por turno: bajo el agua, lo que nada o la mitad de lo que camina. */
const velocidadDe = (co: Combate, p: Participante) =>
  co.agua ? p.nado || Math.floor(p.velocidad / 2) : p.velocidad;

/**
 * Su velocidad en este turno: 0 si algo lo frena (agarrado, restringido, incapacitado); una vez más por cada
 * carrera (la acción y una adicional); la mitad si arrastra a alguien que agarró.
 */
function velocidadDelTurno(co: Combate, p: Participante) {
  if (sinVelocidad(condicionesDe(p))) return 0;
  const carrera = p.efectos.carrera?.turno === claveTurno(co) ? p.efectos.carrera : null;
  const v =
    velocidadConAgotamiento(velocidadDe(co, p), p.efectos.montura?.montado ? 0 : p.agotamiento) *
    (1 + (carrera?.accion ? 1 : 0) + (carrera?.adicional ? 1 : 0));
  return arrastra(co, p) ? Math.floor(v / 2) : v;
}

/** Lo que le queda para moverse en este turno (pararse, si está derribado, se paga primero). */
export const restantes = (co: Combate, p: Participante) =>
  Math.max(0, velocidadDelTurno(co, p) - p.movido - costoDeLevantarse(p));

/**
 * Pegar con un arma bajo el agua: sin saber nadar, desventaja salvo con las que sirven ahí (daga, lanza, tridente…);
 * a distancia, desventaja siempre salvo ballestas y las que se arrojan como la jabalina.
 */
function modoEnElAgua(co: Combate, a: Participante, arma: string, aDistancia: boolean): Modo {
  if (!co.agua || (!aDistancia && a.nado > 0)) return "normal";
  return pegaBienEnElAgua(reconocerArma(arma)?.nombre ?? null, aDistancia) ? "normal" : "desventaja";
}

/** Si arrastra a alguien que agarró (salvo que sea dos tamaños más chico). */
const arrastra = (co: Combate, p: Participante) =>
  co.expiran.some((x) => {
    const t = x.tipo === "agarre" && x.de === p.id ? co.participantes.get(x.quien) : undefined;
    return !!t && indiceTamanio(t.tamanio) > indiceTamanio(p.tamanio) - 2;
  });

/** Le guarda las condiciones (a un personaje en su ficha; a un enemigo, en el combate). */
export async function guardarCondiciones(c: Contexto, p: Participante, condiciones: string[]) {
  p.condiciones = condiciones;
  if (p.personajeId)
    await c.tx`update personaje set condiciones = ${condiciones} where id = ${p.personajeId}`;
  else await c.tx`update participante set condiciones = ${condiciones} where id = ${p.id}`;
}

/** Puede usar su reacción ahora: en pie, sin incapacitar, sin haberla usado en la ronda y sin estar huyendo. */
const puedeReaccionar = (co: Combate, o: Participante) =>
  enPie(o) &&
  !o.reaccion &&
  !!o.pos &&
  puedeActuar(condicionesDe(o)) &&
  !co.expiran.some((x) => x.tipo === "expulsado" && x.quien === o.id);

/** De quién es el turno. */
export const turnoActual = (co: Combate) => co.participantes.get(co.orden[co.indice]!)!;

/**
 * En combate, cada uno hace lo suyo en su turno. Fuera de él solo vale lo que se hace con la reacción (`reaccion`)
 * o la acción que dejó preparada, y las dos gastan la reacción de la ronda. Devuelve si la usó.
 */
export async function verTurno(
  c: Contexto,
  pj: Record<string, unknown>,
  que: string,
  reaccion = false,
): Promise<boolean> {
  const co = await combateActivo(c);
  const yo = co && [...co.participantes.values()].find((x) => x.personajeId === pj.id);
  if (!co || !yo) return false;
  if (!enPie(yo) || !puedeActuar(condicionesDe(yo)))
    throw new ErrorHerramienta(
      `${yo.nombre} no puede ${que}: está ${yo.condiciones.join(", ") || yo.estado}.`,
    );
  if (reaccion) {
    await gastarReaccion(c, yo);
    return true;
  }
  const turno = turnoActual(co);
  if (turno.id === yo.id) return false;
  const ef = { ...efectosDe(pj) };
  if (!ef.preparada)
    throw new ErrorHerramienta(
      `Es el turno de ${turno.nombre}: ${pj.nombre} no puede ${que} hasta el suyo. Decíselo y seguí con ${turno.nombre}.`,
    );
  await gastarReaccion(c, yo);
  delete ef.preparada;
  await guardarEfectos(c, pj.id as string, ef);
  pj.efectos = ef;
  return true;
}

/** Gasta su reacción de la ronda. */
export async function gastarReaccion(c: Contexto, o: Participante) {
  if (!puedeActuar(condicionesDe(o)))
    throw new ErrorHerramienta(`${o.nombre} no puede reaccionar: está ${o.condiciones.join(", ")}.`);
  if (o.reaccion) throw new ErrorHerramienta(`${o.nombre} ya usó su reacción en esta ronda.`);
  o.reaccion = true;
  await c.tx`update participante set reaccion = true where id = ${o.id}`;
}

/**
 * La cobertura del objetivo contra ese atacante: la del mapa (paredes y criaturas en medio) o la que dice el DM
 * (una mesa, una carreta), la mayor. La total no deja atacar.
 */
function coberturaDe(
  co: Combate,
  a: Participante,
  o: Participante,
  pedida: keyof typeof COBERTURA | "total" = "ninguna",
) {
  if (pedida === "total")
    throw new ErrorHerramienta(`${o.nombre} tiene cobertura total: no se lo puede atacar directamente.`);
  const enMedio = [...co.participantes.values()]
    .filter((x) => x !== a && x !== o && x.pos && x.estado !== "muerto" && x.estado !== "caido")
    .map((x) => x.pos!);
  const delMapa = a.pos && o.pos ? cobertura(co.mapa, a.pos, o.pos, enMedio) : 0;
  return Math.max(delMapa, COBERTURA[pedida]);
}

/**
 * El arma con la que reacciona un personaje (un ataque de oportunidad): la bestia en forma salvaje, si no el
 * primer ataque de cerca de su hoja ("Espada larga: +5, 1d8+3 cortante") y, sin ninguno, un golpe desarmado.
 */
function armaDe(pj: Record<string, unknown>): { bono: number; danio: string; tipo: string; con?: string } {
  const forma = efectosDe(pj).forma;
  if (forma) return forma.ataque;
  const suyos = ataquesConLoQueSabe((pj.ataques as string[] | null) ?? [], {
    ...quienDe(pj),
    raza: pj.raza as string,
    rasgos: (pj.rasgos as string[] | null) ?? [],
  });
  for (const linea of suyos) {
    const m = /([+-]\d+)\s*,\s*(\d+d\d+(?:\s*[+-]\s*\d+)?)\s*([a-záéíóúñ]+)?/i.exec(linea);
    const con = leerLineaDeAtaque(linea)?.nombre;
    // Con un arco no se hacen ataques de oportunidad.
    if (!m || reconocerArma(con ?? linea)?.largo) continue;
    const tipo = (TIPOS_DANIO as readonly string[]).find((t) => normalizar(t) === normalizar(m[3] ?? ""));
    return {
      bono: Number(m[1]),
      danio: m[2]!.replace(/\s/g, ""),
      tipo: tipo ?? "contundente",
      ...(con && { con }),
    };
  }
  const monje = enClase(pj as never, "monje").nivel;
  const mod = monje
    ? Math.max(modificador(pj.fue as number), modificador(pj.des as number))
    : modificador(pj.fue as number);
  const signo = mod < 0 ? `${mod}` : `+${mod}`;
  return {
    bono: bonoCompetencia(pj.nivel as number) + mod,
    danio: monje ? `1d${dadoArtesMarciales(monje)}${signo}` : `1${signo}`,
    tipo: "contundente",
  };
}

export async function activo(c: Contexto): Promise<Combate> {
  const co = await combateActivo(c);
  if (!co) throw new ErrorHerramienta("No hay ningún combate en curso. Empezalo con iniciar_combate.");
  return co;
}

export function buscar(co: Combate, nombre: string): Participante {
  const n = normalizar(nombre);
  const p = [...co.participantes.values()].find((x) => normalizar(x.nombre) === n);
  if (!p) {
    const nombres = [...co.participantes.values()].map((x) => x.nombre).join(", ");
    throw new ErrorHerramienta(`No hay nadie llamado "${nombre}" en el combate. Están: ${nombres}.`);
  }
  return p;
}

/** Las casillas que bloquean a `quien`: las de todos los demás que siguen en pie o tirados (los muertos no). */
export const ocupadas = (co: Combate, quien: Participante) =>
  [...co.participantes.values()]
    .filter((p) => p.id !== quien.id && p.pos && p.estado !== "muerto" && p.estado !== "caido")
    .map((p) => p.pos!);

/** Por dónde puede pasar `quien` entre los demás: no por un enemigo en pie, salvo dos tamaños de diferencia. */
export function genteDe(co: Combate, quien: Participante): Gente {
  const cierra = (p: Participante) => {
    const mas = indiceTamanio(p.tamanio) - indiceTamanio(quien.tamanio);
    return (
      esEnemigo(p) !== esEnemigo(quien) &&
      enPie(p) &&
      // El mediano se escurre entre las piernas de cualquiera más grande.
      !(quien.mediano && mas >= 1) &&
      Math.abs(mas) < 2
    );
  };
  const otros = [...co.participantes.values()].filter(
    (p) => p.id !== quien.id && p.pos && p.estado !== "muerto" && p.estado !== "caido",
  );
  return {
    cerradas: otros.filter(cierra).map((p) => p.pos!),
    lentas: otros.filter((p) => !cierra(p)).map((p) => p.pos!),
  };
}

/** Suma al mapa explorado lo que ven ahora los personajes que siguen en pie. */
async function explorarMapa(c: Contexto, co: Combate) {
  const explorado = explorar(co.explorado, vistaDelGrupo(co));
  if (explorado === co.explorado) return;
  await c.tx`update combate set explorado = ${explorado} where id = ${co.id}`;
  co.explorado = explorado;
}

/** Lo mueve a `hasta` gastando `costo` pies de su turno (en la base y en memoria). */
export async function moverA(c: Contexto, co: Combate, p: Participante, hasta: Casilla, costo: number) {
  const huella = p.pos ? [...p.huella, ...camino(co.mapa, p.pos, hasta, genteDe(co, p))] : p.huella;
  await c.tx`update participante set pos_x = ${hasta.x}, pos_y = ${hasta.y}, movido = movido + ${costo},
    huella = ${c.tx.json(huella as never)}, version = version + 1, updated_at = now() where id = ${p.id}`;
  Object.assign(p, { pos: hasta, movido: p.movido + costo, huella });
  if (!esEnemigo(p)) await explorarMapa(c, co);
}

/**
 * Camina hasta `hasta` por el camino más corto (la casilla ya validada). Al irse del alcance de alguien del otro
 * bando que tiene su reacción, ese le hace un ataque de oportunidad (salvo que se haya destrabado, o que esté
 * escondido de los monstruos): un monstruo lo tira en el acto; un personaje lo tira desde su panel. Si cae, se
 * queda donde lo golpearon. Al que tiene agarrado lo arrastra. Devuelve los ataques que provocó.
 */
export async function caminar(c: Contexto, co: Combate, p: Participante, hasta: Casilla) {
  const gente = genteDe(co, p);
  const pasos = [...camino(co.mapa, p.pos!, hasta, gente), hasta];
  const pies = recorrido(co.mapa, p.pos!, gente);
  // Hasta dónde llega cada uno que puede reaccionar: un personaje con una alabarda, 10 pies; los demás, 5.
  // shortcut: el catálogo no guarda el alcance de los monstruos; todos pegan a 5 pies.
  const llegan = new Map<string, number>();
  for (const o of co.participantes.values())
    if (o.personajeId && esEnemigo(p) && puedeReaccionar(co, o))
      llegan.set(o.id, reconocerArma(armaDe(await personaje(c, o.nombre)).con ?? "")?.alcance ?? 5);
  const llega = (o: Participante) => llegan.get(o.id) ?? ALCANCE_CUERPO_A_CUERPO;
  const ancho = tamanio(co.mapa).ancho;
  const costo = (x: Casilla) => pies[x.y * ancho + x.x]!;
  const reacciones: unknown[] = [];
  const libre = p.efectos.destrabado === claveTurno(co);
  let gastado = 0;
  for (let i = 0; i < pasos.length - 1 && !libre; i++) {
    const aca = pasos[i]!;
    const prox = pasos[i + 1]!;
    const provocan = [...co.participantes.values()].filter(
      (o) =>
        esEnemigo(o) !== esEnemigo(p) &&
        puedeReaccionar(co, o) &&
        !(esEnemigo(o) && p.efectos.escondido) &&
        ve(co, o, aca) &&
        distanciaPies(o.pos!, aca) <= llega(o) &&
        distanciaPies(o.pos!, prox) > llega(o),
    );
    if (!provocan.length) continue;
    if (i > 0) {
      await moverA(c, co, p, aca, costo(aca) - gastado);
      gastado = costo(aca);
    }
    for (const o of provocan) if (enPie(p)) reacciones.push(await ataqueDeOportunidad(c, co, o, p));
    if (!enPie(p)) return { pies: gastado, reacciones };
  }
  await moverA(c, co, p, hasta, costo(hasta) - gastado);
  // Arrastra a los que tiene agarrados: quedan en la casilla por la que pasó antes de llegar.
  for (const x of co.expiran.filter((y) => y.tipo === "agarre" && y.de === p.id)) {
    const t = co.participantes.get(x.quien);
    const atras = pasos.length > 1 ? pasos[pasos.length - 2]! : null;
    if (!t?.pos || distanciaPies(t.pos, hasta) <= ALCANCE_CUERPO_A_CUERPO || !atras) continue;
    if (!ocupadas(co, t).some((o) => o.x === atras.x && o.y === atras.y)) await moverA(c, co, t, atras, 0);
  }
  await revisarAgarres(c, co);
  return { pies: costo(hasta), reacciones };
}

/** `o` usa su reacción para pegarle a `objetivo`, que se le escapa. */
async function ataqueDeOportunidad(c: Contexto, co: Combate, o: Participante, objetivo: Participante) {
  if (esEnemigo(o)) {
    await gastarReaccion(c, o);
    const r = await resolver(c, co, o.nombre, objetivo, {
      ...o.ataque!,
      modo: modoContra(co, o, objetivo, modoEnElAgua(co, o, o.ataque!.nombre, false)),
      cobertura: coberturaDe(co, o, objetivo),
    });
    return { ataque_de_oportunidad: true, ...r };
  }
  const pj = await personaje(c, o.nombre);
  await gastarReaccion(c, o);
  const arma = armaDe(pj);
  const pedido = await pedidoDeAtaque(c, co, o, objetivo, {
    ...arma,
    modo: modoEnElAgua(co, o, arma.con ?? "", false),
    cuerpoACuerpo: true,
    cobertura: coberturaDe(co, o, objetivo),
  });
  // Si tenía otra tirada sin hacer, esta espera su lugar.
  await pedirTirada(c, pj.id, pedido.tipo === "ataque" ? { ...pedido, espera: true } : pedido);
  return {
    ataque_de_oportunidad: o.nombre,
    contra: objetivo.nombre,
    tirada: textoPedido(pedido),
    nota: "Lo tira el jugador desde su panel: pedíselo.",
  };
}

/**
 * El ataque que tira un personaje desde su panel. Suma lo que aplica el sistema: la furia al daño cuerpo a cuerpo,
 * el arma sagrada al ataque, el ataque temerario, la ventaja de estar escondido (y deja de estarlo) y la
 * cobertura del objetivo.
 */
async function pedidoDeAtaque(
  c: Contexto,
  co: Combate,
  atacante: Participante,
  objetivo: Participante,
  a: {
    bono: number;
    danio: string;
    tipo: string;
    modo: Modo;
    cuerpoACuerpo: boolean;
    cobertura: number;
    seguro?: boolean;
    temerario?: boolean;
    con?: string;
    golpe?: Golpe;
  },
): Promise<Pedido> {
  const pj = await personaje(c, atacante.nombre);
  const ef = { ...efectosDe(pj) };
  if (a.temerario) {
    if (enClase(pj as never, "barbaro").nivel < 2 || !a.cuerpoACuerpo)
      throw new ErrorHerramienta("El ataque temerario es del bárbaro de nivel 2 o más, y cuerpo a cuerpo.");
    ef.temerario = true;
  }
  // Pelear con una armadura o un escudo que no sabe usar: desventaja.
  const estorba = !ef.forma && !!puestoAjeno(pj as never, pj.puesto);
  // Combatiente montado: ventaja de cerca contra quien va a pie y es más chico que su montura.
  const m = ef.montura;
  const desdeArriba =
    !!m?.montado &&
    a.cuerpoACuerpo &&
    atacante.jineteExperto &&
    indiceTamanio(objetivo.tamanio) < indiceTamanio(m.tamanio);
  const modo = modoContra(
    co,
    atacante,
    objetivo,
    combinarModos(
      a.modo,
      a.temerario ? "ventaja" : "normal",
      estorba ? "desventaja" : "normal",
      desdeArriba ? "ventaja" : "normal",
    ),
  );
  // Atacar delata al que estaba escondido (la ventaja ya la contó modoContra).
  delete ef.escondido;
  if (JSON.stringify(ef) !== JSON.stringify(efectosDe(pj))) {
    await guardarEfectos(c, pj.id, ef);
    atacante.efectos = ef;
  }
  const comun = {
    objetivoId: objetivo.id,
    objetivo: objetivo.nombre,
    ...(a.con && { con: a.con }),
    ...(a.golpe && { golpe: a.golpe }),
    danio:
      ef.furia && a.cuerpoACuerpo
        ? `${a.danio}+${bonoFuria(enClase(pj as never, "barbaro").nivel)}`
        : a.danio,
    tipoDanio: a.tipo,
  };
  return a.seguro
    ? { tipo: "danio", ...comun, critico: false }
    : {
        tipo: "ataque",
        ...comun,
        bono: a.bono + (ef.arma_sagrada?.bono ?? 0),
        modo,
        cuerpoACuerpo: a.cuerpoACuerpo,
        criticoDesde: golpesDe(pj as never).criticoDesde,
        ...(a.cobertura && { cobertura: a.cobertura }),
      };
}

/**
 * Si alguien ayudó a este personaje: contra ese objetivo (o, con `contraId` null, en su próxima prueba) tiene
 * ventaja. La gasta y devuelve si la había. Fuera de combate no hay ayudas guardadas.
 */
export async function usarAyuda(c: Contexto, personajeId: string, contraId: string | null) {
  const co = await cargar(c.tx, c.campaniaId, true);
  const yo = co && [...co.participantes.values()].find((x) => x.personajeId === personajeId);
  const x = yo && co.expiran.find((y) => y.tipo === "ayuda" && y.quien === yo.id && y.contra === contraId);
  if (!co || !x) return false;
  co.expiran = co.expiran.filter((y) => y !== x);
  await guardarExpiran(c, co);
  return true;
}

/** Suelta los agarres que ya no valen: el que agarra cayó o quedó incapacitado, o se separaron. */
export async function revisarAgarres(c: Contexto, co: Combate) {
  const sueltan = co.expiran.filter((x) => {
    if (x.tipo !== "agarre") return false;
    const g = co.participantes.get(x.de);
    const t = co.participantes.get(x.quien);
    return (
      !g?.pos ||
      !t?.pos ||
      !enPie(g) ||
      !enPie(t) ||
      !puedeActuar(condicionesDe(g)) ||
      distanciaPies(g.pos, t.pos) > ALCANCE_CUERPO_A_CUERPO
    );
  });
  if (!sueltan.length) return [];
  co.expiran = co.expiran.filter((x) => !sueltan.includes(x));
  for (const x of sueltan) {
    const t = co.participantes.get(x.quien);
    if (t && !co.expiran.some((y) => y.tipo === "agarre" && y.quien === t.id))
      await guardarCondiciones(
        c,
        t,
        t.condiciones.filter((k) => k !== "agarrado"),
      );
  }
  await guardarExpiran(c, co);
  return sueltan.map((x) => co.participantes.get(x.quien)?.nombre);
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
    /** Lo que suma la cobertura a la CA del objetivo. */
    cobertura?: number;
    /** Está a 5 pies: contra un inconsciente o paralizado, todo impacto es crítico. */
    pegado?: boolean;
  },
) {
  // A quien va montado le pegan a él o a su animal (con la dote Combatiente montado, siempre a él).
  // shortcut: el enemigo elige al azar, y lo que afecta al jinete (esquivar, derribado) vale para los dos.
  const m = objetivo.efectos.montura;
  const montura = m?.montado && !a.seguro && !objetivo.jineteExperto && entero(c.rng, 1, 2) === 1 ? m : null;
  const ca = (montura ?? objetivo).ca + (a.cobertura ?? 0);
  const r = a.seguro
    ? null
    : resolverAtaque({
        bonoAtaque: a.bono,
        ca,
        rng: c.rng,
        modo: combinarModos(a.modo ?? "normal", montura?.esquiva ? "desventaja" : "normal"),
        criticoAutomatico: criticoAutomatico(condicionesDe(objetivo), a.pegado ?? true),
      });
  const impacta = r ? r.impacta : true;
  const critico = r?.critico ?? false;
  let danio = 0;
  let fase: string | null = null;
  if (montura) {
    if (impacta) danio = tirarDanio(a.danio, critico, c.rng).total;
    return {
      atacante,
      objetivo: `${montura.nombre} de ${objetivo.nombre}`,
      ...(r && { dado: r.tirada.d20, total: r.tirada.total, ca }),
      impacta,
      critico,
      danio,
      tipo: a.tipo,
      ...(impacta && { montura: await golpearMontura(c, co, objetivo, danio, a.tipo) }),
    };
  }
  if (impacta) {
    ({ danio, fase } = await daniar(
      c,
      co,
      objetivo,
      tirarDanio(a.danio, critico, c.rng).total,
      a.tipo,
      critico,
    ));
  }
  return {
    atacante,
    objetivo: objetivo.nombre,
    ...(r && { dado: r.tirada.d20, total: r.tirada.total, ca }),
    ...(a.cobertura && { cobertura: `+${a.cobertura} a la CA` }),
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
 * Le pegan al animal de un jinete. Si cae, el jinete usa su reacción para bajar de pie; si no la tiene, queda
 * derribado. Devuelve cómo quedó, en palabras.
 */
export async function golpearMontura(
  c: Contexto,
  co: Combate,
  jinete: Participante,
  danio: number,
  tipo: string,
) {
  const montado = !!jinete.efectos.montura?.montado;
  const real = co.agua && tipo === "fuego" ? Math.floor(danio / 2) : danio;
  const r = await daniarMontura(c, jinete.personajeId!, jinete.efectos, real);
  jinete.efectos = r.efectos;
  if (r.pv > 0) return `${r.nombre}: PV ${r.pv}/${r.pvMax}`;
  if (!montado) return `${r.nombre} cae`;
  if (puedeReaccionar(co, jinete)) {
    await gastarReaccion(c, jinete);
    return `${r.nombre} cae y ${jinete.nombre} salta a tiempo: queda de pie (usó su reacción)`;
  }
  await guardarCondiciones(c, jinete, [...new Set([...jinete.condiciones, "derribado"])]);
  return `${r.nombre} cae y ${jinete.nombre} queda derribado`;
}

/**
 * Descuenta el daño al objetivo (en la base y en memoria), ajustado por sus resistencias, inmunidades y
 * vulnerabilidades. Devuelve el daño que recibió y, si es un jefe que llega a la mitad de su vida y pasa a la
 * fase 2, el aviso para narrarlo.
 */
export async function daniar(
  c: Contexto,
  co: Combate,
  objetivo: Participante,
  bruto: number,
  tipo: string,
  critico: boolean,
): Promise<{ danio: number; fase: string | null }> {
  // Bajo el agua todos resisten el fuego.
  const enElAgua = co.agua && tipo === "fuego";
  if (objetivo.personajeId) {
    const p = await personaje(c, objetivo.nombre);
    const r = await daniarPersonaje(c, p, bruto, tipo, critico, enElAgua ? ["fuego"] : []);
    Object.assign(objetivo, {
      pv: r.vida.pv,
      estado: r.vida.estado,
      efectos: r.efectos,
      condiciones: r.condiciones,
    });
    return {
      danio: r.danio,
      fase: r.volvio && `${objetivo.nombre} pierde la forma de ${r.volvio} y vuelve a la suya`,
    };
  }
  const defensas = defensasDe(objetivo.datos ?? {});
  if (enElAgua) defensas.resistencias = [...(defensas.resistencias ?? []), "fuego"];
  const danio = esTipoDanio(tipo)
    ? ajustarDanio(bruto, tipo, { ...defensas, condiciones: condicionesDe(objetivo) })
    : bruto;
  // Al que un conjuro durmió, un golpe lo despierta (queda en el piso).
  if (danio > 0 && objetivo.condiciones.includes("inconsciente"))
    await guardarCondiciones(c, objetivo, [
      ...new Set([...objetivo.condiciones.filter((x) => x !== "inconsciente"), "derribado"]),
    ]);
  // Un expulsado deja de huir si lo lastiman.
  if (danio > 0 && co.expiran.some((x) => x.tipo === "expulsado" && x.quien === objetivo.id)) {
    co.expiran = co.expiran.filter((x) => !(x.tipo === "expulsado" && x.quien === objetivo.id));
    objetivo.condiciones = objetivo.condiciones.filter((x) => x !== "asustado");
    await c.tx`update participante set condiciones = ${objetivo.condiciones} where id = ${objetivo.id}`;
    await guardarExpiran(c, co);
  }
  const pv = Math.max(0, objetivo.pv - danio);
  const fase = objetivo.jefe && objetivo.fase === 1 && pv > 0 && pv <= objetivo.pvMax / 2 ? 2 : objetivo.fase;
  await c.tx`update participante set pv_actual = ${pv}, fase = ${fase}, version = version + 1, updated_at = now()
    where id = ${objetivo.id}`;
  const cambio = fase !== objetivo.fase;
  Object.assign(objetivo, { pv, fase, estado: pv > 0 ? "consciente" : "caido" });
  return { danio, fase: cambio ? await segundaFase(c, co, objetivo) : null };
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
  const [m] = await c.tx`select id, nombre, tipo, datos from monstruo where id = ${f.monstruoId}`;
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
      tipo: m!.tipo,
      efectos: {},
      reaccion: false,
      tamanio: d.tamanio ?? "mediano",
      stats: { fue: d.fue ?? 0, des: d.des ?? 0, percepcion: d.percepcion ?? d.sab ?? 0 },
      agotamiento: 0,
      datos: d,
      oscuridad: d.vision_oscuridad ?? 0,
      fuente: null,
      nado: d.velocidad_nado ?? 0,
      jineteExperto: false,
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

/** Lo de la pelea sin tirar deja de valer cuando pasa el turno o termina el combate. */
const cancelarAtaques = (c: Contexto) =>
  c.tx`update tirada set estado = 'cancelada', updated_at = now() where campania_id = ${c.campaniaId}
    and estado in ('pendiente', 'espera') and tipo in ('ataque', 'danio', 'concurso', 'muerte', 'iniciativa')`;

/** Lo que dura una pelea (la furia, el arma sagrada, esconderse…) se termina con ella, y los que están tirados se paran. */
const terminarEfectosDeCombate = (c: Contexto) =>
  c.tx`update personaje set efectos = efectos - ${[...EFECTOS_DE_COMBATE]}::text[],
    condiciones = array_remove(condiciones, 'derribado')
    where campania_id = ${c.campaniaId}`;

/** Termina el combate si cayeron todos los enemigos (reparte la XP) o todos los personajes. */
export async function verFin(c: Contexto, co: Combate) {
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
    // Lo que dura una pelea (la furia, el arma sagrada, un turno) se termina con ella.
    await terminarEfectosDeCombate(c);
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

/** Termina el turno de alguien: se van las condiciones que duraban hasta ahí (el aturdimiento del monje). */
async function terminaSuTurno(c: Contexto, co: Combate, id: string, ronda: number) {
  // Si termina el turno a la vista de un enemigo, ya no está escondido.
  const quien = co.participantes.get(id);
  if (quien?.efectos.escondido && !quien.efectos.tapado) {
    const loVen = [...co.participantes.values()].some(
      (x) =>
        esEnemigo(x) !== esEnemigo(quien) &&
        enPie(x) &&
        puedeActuar(condicionesDe(x)) &&
        ve(co, x, quien.pos),
    );
    if (loVen) {
      const ef = { ...quien.efectos };
      delete ef.escondido;
      await guardarEfectos(c, quien.personajeId!, ef);
      quien.efectos = ef;
    }
  }
  const vencen = co.expiran.filter((x) => x.tipo === "condicion" && x.de === id && ronda > x.ronda);
  if (!vencen.length) return;
  for (const x of vencen) {
    if (x.tipo !== "condicion") continue;
    const p = co.participantes.get(x.quien);
    if (!p) continue;
    p.condiciones = p.condiciones.filter((k) => k !== x.condicion);
    if (p.personajeId)
      await c.tx`update personaje set condiciones = ${p.condiciones} where id = ${p.personajeId}`;
    else await c.tx`update participante set condiciones = ${p.condiciones} where id = ${p.id}`;
  }
  co.expiran = co.expiran.filter((x) => !vencen.includes(x));
  await guardarExpiran(c, co);
}

/**
 * Empieza el turno de un personaje: se terminan el ataque temerario, la esquiva, la carrera, el destrabarse y lo
 * que tenía preparado del turno anterior, y la furia y el arma sagrada si ya pasó un minuto (10 rondas). Devuelve lo que se terminó.
 */
async function empiezaSuTurno(c: Contexto, p: Participante, ronda: number) {
  const ef = { ...p.efectos };
  const terminan: string[] = [];
  for (const k of ["temerario", "esquiva", "carrera", "destrabado", "preparada"] as const) delete ef[k];
  if (ef.montura?.esquiva) ef.montura = { ...ef.montura, esquiva: false };
  if (ef.furia?.ronda != null && ronda >= ef.furia.ronda + 10) {
    delete ef.furia;
    terminan.push("furia");
  }
  if (ef.arma_sagrada?.ronda != null && ronda >= ef.arma_sagrada.ronda + 10) {
    delete ef.arma_sagrada;
    terminan.push("arma sagrada");
  }
  if (JSON.stringify(ef) !== JSON.stringify(p.efectos)) {
    await guardarEfectos(c, p.personajeId!, ef);
    p.efectos = ef;
  }
  return terminan;
}

/**
 * Juega los turnos de los enemigos hasta que le toque a un personaje en pie, a uno caído (que tira su salvación de
 * muerte) o se termine el combate. `avanzar`: primero pasa el turno actual.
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
  let caido: string | null = null;
  let fin = await verFin(c, co);
  // Tope de vueltas por si algo no avanza; en un combate normal se sale antes.
  for (let paso = 0; !fin && paso < co.orden.length * 3; paso++) {
    if (avanzar) await terminaSuTurno(c, co, orden.ids[orden.indice]!, orden.ronda);
    if (avanzar || !puedeJugar(orden.ids[orden.indice]!)) orden = siguienteTurno(orden, puedeJugar);
    avanzar = true;
    const actual = co.participantes.get(orden.ids[orden.indice]!)!;
    // Empieza su turno: recupera todo su movimiento y su reacción, y se borran las huellas del turno anterior.
    if (actual.movido > 0 || actual.huella.length > 0 || actual.reaccion) {
      await c.tx`update participante set movido = 0, huella = '[]', reaccion = false where id = ${actual.id}`;
      Object.assign(actual, { movido: 0, huella: [], reaccion: false });
    }
    // La ayuda que dio en su turno anterior ya no vale; y los agarres que ya no se sostienen se sueltan.
    if (co.expiran.some((x) => x.tipo === "ayuda" && x.de === actual.id)) {
      co.expiran = co.expiran.filter((x) => !(x.tipo === "ayuda" && x.de === actual.id));
      await guardarExpiran(c, co);
    }
    const sueltos = await revisarAgarres(c, co);
    if (sueltos.length) acciones.push({ se_sueltan_del_agarre: sueltos });
    if (!esEnemigo(actual)) {
      const terminan = await empiezaSuTurno(c, actual, orden.ronda);
      if (terminan.length) acciones.push({ se_termina: terminan, de: actual.nombre });
      if (actual.estado === "consciente") break;
      if (estaEstable(vidaDe(await personaje(c, actual.nombre)))) continue;
      // Caído: su turno es la salvación de muerte, y la tira él. Con agotamiento 3 o más, con desventaja.
      await pedirTirada({ ...c, privado: null }, actual.personajeId!, {
        tipo: "muerte",
        bono: 0,
        modo: actual.agotamiento >= 3 ? "desventaja" : "normal",
        suave: co.modo === "suave",
      });
      caido = actual.nombre;
      break;
    }
    if (!puedeActuar(condicionesDe(actual))) {
      acciones.push({ pierde_el_turno: actual.nombre, condiciones: actual.condiciones });
      continue;
    }
    if (await levantarse(c, actual)) acciones.push({ se_levanta: actual.nombre });
    const enPieTodos = [...co.participantes.values()].filter((p) => !esEnemigo(p) && enPie(p));
    let objetivos = enPieTodos.filter((p) => !p.efectos.escondido);
    const expulsado = co.expiran.find(
      (x): x is Extract<Expira, { tipo: "expulsado" }> => x.tipo === "expulsado" && x.quien === actual.id,
    );
    if (expulsado && expulsado.hasta < orden.ronda) {
      // Pasó el minuto: se le va el miedo.
      co.expiran = co.expiran.filter((x) => x !== expulsado);
      actual.condiciones = actual.condiciones.filter((x) => x !== "asustado");
      await c.tx`update participante set condiciones = ${actual.condiciones} where id = ${actual.id}`;
      await guardarExpiran(c, co);
    } else if (expulsado) {
      // Expulsado: no ataca, se aleja todo lo que puede de los personajes.
      if (actual.pos) {
        const lejosDe = (x: Casilla) =>
          Math.min(...enPieTodos.filter((o) => o.pos).map((o) => distanciaPies(x, o.pos!)));
        const opciones = alcanzables(
          actual.pos,
          restantes(co, actual),
          ocupadas(co, actual),
          co.mapa,
          genteDe(co, actual),
        );
        const hasta = opciones.reduce((a, b) => (lejosDe(b) > lejosDe(a) ? b : a), actual.pos);
        if (hasta.x !== actual.pos.x || hasta.y !== actual.pos.y)
          acciones.push(...(await caminar(c, co, actual, hasta)).reacciones);
      }
      acciones.push({
        huye_expulsado: actual.nombre,
        ...(actual.pos && { llego_a: nombreCasilla(actual.pos) }),
      });
      continue;
    }
    if (!objetivos.length && enPieTodos.length) {
      // No ve a nadie: busca a los escondidos que tiene a la vista (su Percepción contra el Sigilo de cada uno).
      const busca = entero(c.rng, 1, 20) + (actual.stats?.percepcion ?? 0);
      objetivos = enPieTodos.filter((o) => busca >= o.efectos.escondido! && ve(co, actual, o.pos));
      for (const o of objetivos) {
        const ef = { ...o.efectos };
        delete ef.escondido;
        await guardarEfectos(c, o.personajeId!, ef);
        o.efectos = ef;
      }
      acciones.push({
        busca: actual.nombre,
        percepcion: busca,
        ...(objetivos.length
          ? { encuentra: objetivos.map((o) => o.nombre) }
          : { no_encuentra_a_nadie: true }),
      });
      if (!objetivos.length) continue;
    }
    if (!actual.pos) {
      // Combate sin grilla (empezado antes de la 3.1): ataca a cualquiera, como antes.
      const objetivo = objetivos[entero(c.rng, 0, objetivos.length - 1)]!;
      acciones.push(
        await resolver(c, co, actual.nombre, objetivo, {
          ...actual.ataque!,
          modo: modoContra(co, actual, objetivo, modoEnElAgua(co, actual, actual.ataque!.nombre, false)),
        }),
      );
      fin = await verFin(c, co);
      continue;
    }
    // Va por el más cercano a pie (si empatan, uno al azar), se acerca con su velocidad y ataca si llega.
    const aPie = recorrido(co.mapa, actual.pos, {
      ...genteDe(co, actual),
      cerradas: [],
    });
    const ancho = tamanio(co.mapa).ancho;
    const camino = (p: Participante) => (p.pos ? aPie[p.pos.y * ancho + p.pos.x]! : Infinity);
    const lejos = (p: Participante) => (p.pos ? distanciaPies(actual.pos!, p.pos) : Infinity);
    const cerca = Math.min(...objetivos.map(camino));
    const masCerca = objetivos.filter((p) => camino(p) === cerca);
    const objetivo = masCerca[entero(c.rng, 0, masCerca.length - 1)]!;
    if (objetivo.pos && lejos(objetivo) > ALCANCE_CUERPO_A_CUERPO) {
      const hasta = pasoHacia(
        actual.pos,
        objetivo.pos,
        restantes(co, actual),
        ocupadas(co, actual),
        co.mapa,
        genteDe(co, actual),
      );
      if (hasta.x !== actual.pos.x || hasta.y !== actual.pos.y)
        acciones.push(...(await caminar(c, co, actual, hasta)).reacciones);
    }
    if (lejos(objetivo) <= ALCANCE_CUERPO_A_CUERPO) {
      // Un jefe furioso ataca dos veces (al mismo, si sigue en pie).
      const ataques = actual.jefe && actual.fase === 2 && (actual.fase2?.tipo ?? "furia") === "furia" ? 2 : 1;
      for (let n = 0; n < ataques && enPie(objetivo) && !fin; n++) {
        acciones.push(
          await resolver(c, co, actual.nombre, objetivo, {
            ...actual.ataque!,
            modo: modoContra(co, actual, objetivo, modoEnElAgua(co, actual, actual.ataque!.nombre, false)),
            cobertura: coberturaDe(co, actual, objetivo),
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
    ...(!fin &&
      caido && {
        pendiente: `${caido} está caído: ya le apareció el botón para tirar su salvación de muerte. Narrá y terminá ahí; cuando te llegue su resultado, pasar_turno (salvo que se haya levantado: juega su turno).`,
      }),
    ...(acciones.length > 0 && { acciones_enemigos: acciones }),
  };
}

/** Los ataques que ya tiró en este turno (los que tienen la tirada sin hacer se reemplazan: no cuentan). */
const golpesHechos = async (q: Contexto["tx"] | ReturnType<typeof db>, co: Combate, personajeId: string) =>
  (
    await q`select datos->'golpe' as golpe from tirada where personaje_id = ${personajeId} and estado = 'hecha'
      and datos->'golpe'->>'turno' = ${claveTurno(co)} order by created_at`
  ).map((f) => f.golpe as Golpe);

const noMas = (nombre: unknown, porque: string) =>
  new ErrorHerramienta(
    `${nombre} ${porque}. Decíselo: todavía puede moverse; si no hace otra cosa, usá pasar_turno.`,
  );

/** Anota lo que hizo en su turno, si entra en él (`cambio` se suma a lo que ya había). */
export async function anotarEnElTurno(
  c: Contexto,
  co: Combate,
  pj: Record<string, unknown>,
  cambio: (t: EsteTurno) => Partial<EsteTurno>,
) {
  const ef = { ...efectosDe(pj) };
  const antes = deEsteTurno(ef.este_turno, claveTurno(co));
  ef.este_turno = { ...antes, ...cambio(antes) };
  const porque = porQueNoPega(
    pj as unknown as ConEquipo,
    ef.este_turno,
    await golpesHechos(c.tx, co, pj.id as string),
  );
  if (porque) throw noMas(pj.nombre, porque);
  await guardarEfectos(c, pj.id as string, ef);
  pj.efectos = ef;
}

/**
 * En combate, gasta la acción del personaje (o la adicional) en algo que no es atacar ni lanzar un conjuro: tiene
 * que ser su turno y quedarle. Si lo hace con la reacción (algo que preparó), no la cuenta. Fuera de combate, nada.
 */
export async function gastarAccion(c: Contexto, pj: Record<string, unknown>, que: string, adicional = false) {
  if (await verTurno(c, pj, que)) return;
  const co = await combateActivo(c);
  if (co && [...co.participantes.values()].some((x) => x.personajeId === pj.id))
    await anotarEnElTurno(c, co, pj, (t) => ({ otras: [...(t.otras ?? []), { que, adicional }] }));
}

/**
 * Si le queda un ataque en este turno para pegar con eso: con su acción, con el que da Acelerar o con la adicional.
 * Devuelve lo que se guarda en la tirada para contarlo; si no le queda, el error dice por qué.
 */
export async function contarGolpe(
  c: Contexto,
  co: Combate,
  pj: Record<string, unknown>,
  con: Pick<ConQue, "nombre" | "danio" | "sinTirar" | "conjuro">,
  e: { impacto_seguro?: boolean; segunda_arma?: boolean; extra?: { por: string } } = {},
): Promise<{ golpe: Golpe | null; nota?: string; danio?: string }> {
  const p = pj as unknown as ConEquipo;
  const turno = claveTurno(co);
  const ef = efectosDe(pj);
  const t = deEsteTurno(ef.este_turno, turno);
  const hechos = await golpesHechos(c.tx, co, pj.id as string);
  const probar = (g: Omit<Golpe, "turno" | "con">) => {
    const golpe: Golpe = { turno, con: con.nombre, ...g };
    return { golpe, porque: porQueNoPega(p, t, [...hechos, golpe]) };
  };
  if (con.sinTirar) {
    const cj = con.conjuro ? buscarConjuro(con.nombre) : null;
    // El daño de un conjuro que ya sostenía (un muro, una nube) no es un ataque nuevo.
    if (cj?.concentracion && e.impacto_seguro) return { golpe: null };
    const adicional = /adicional/i.test(cj?.tiempo ?? "");
    const r = probar({
      uso: "conjuro",
      ...(e.impacto_seguro && { seguro: true }),
      ...(adicional && { adicional }),
    });
    if (r.porque) throw noMas(pj.nombre, r.porque);
    return { golpe: r.golpe };
  }
  const yaAtaco = hechos.some((g) => g.uso === "arma");
  if (e.segunda_arma) {
    if (!yaAtaco)
      throw new ErrorHerramienta(
        `${pj.nombre} pega con la otra mano después de atacar con la primera: usá atacar sin segunda_arma.`,
      );
    // Las dos tienen que ser ligeras y de cerca (la dote Combatiente con dos armas lo perdona).
    const pesada = [con.nombre, hechos.findLast((g) => g.uso === "arma")!.con].find((x) => {
      const a = reconocerArma(x);
      return a && (a.largo || (!a.ligera && !tieneRasgo(p, /combatiente con dos armas|dual wielder/)));
    });
    if (pesada)
      throw new ErrorHerramienta(
        `Para pegar con las dos manos, las dos armas tienen que ser ligeras y de cerca: ${pesada} no sirve.`,
      );
    const r = probar({ uso: "adicional" });
    if (r.porque) throw noMas(pj.nombre, r.porque);
    return { golpe: r.golpe };
  }
  if (/acelerar|haste/i.test(e.extra?.por ?? "")) {
    const r = probar({ uso: "acelerar" });
    if (r.porque) throw noMas(pj.nombre, r.porque);
    return { golpe: r.golpe };
  }
  const primero = probar({ uso: "arma" });
  if (!primero.porque) {
    const { hechos: van, max } = ataquesDelTurno(p, t, [...hechos, primero.golpe]);
    return { golpe: primero.golpe, ...(max > 1 && { nota: `ataque ${van} de ${max} de este turno` }) };
  }
  // No le queda la acción: la ráfaga del monje, o lo que le dé un golpe con la adicional.
  const desarmado = con.nombre === "Golpe desarmado";
  if (t.rafaga && desarmado) {
    const r = probar({ uso: "rafaga" });
    if (r.porque) throw noMas(pj.nombre, r.porque);
    return { golpe: r.golpe, nota: "de la ráfaga de golpes" };
  }
  const arma = reconocerArma(con.nombre);
  const da = golpeAdicional(p, arma, desarmado, t, !!ef.furia);
  if (!da || (da.tras && !yaAtaco)) throw noMas(pj.nombre, primero.porque);
  const r = probar({ uso: "adicional" });
  if (r.porque) throw noMas(pj.nombre, `${primero.porque}, y también usó su acción adicional`);
  return {
    golpe: r.golpe,
    nota: `con su acción adicional: ${da.por}`,
    // El otro extremo del arma de asta pega con un d4.
    ...(/asta/.test(da.por) && { danio: con.danio.replace(/^\d+d\d+/, "1d4") }),
  };
}

/** Herramientas del DM para pelear. Los enemigos juegan solos: pasar_turno resuelve sus ataques. */
export const HERRAMIENTAS_COMBATE = [
  herramienta(
    "iniciar_combate",
    "Empieza un combate: pone a todos los personajes jugadores y a los enemigos que digas. Cada jugador tira su iniciativa con el botón que le aparece: contá cómo empieza la pelea, pedísela y terminá ahí. Cuando tiraron todos te llega el orden.",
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
      luz: z
        .enum(LUCES)
        .optional()
        .describe(
          "La luz del lugar: brillante (de día, una sala con antorchas), tenue (anochecer, luna llena, penumbra) u oscuridad (de noche sin luna, cueva o mazmorra sin luz). Sin el dato: oscuridad en cueva y mazmorra, brillante afuera. Las antorchas que llevan se suman solas",
        ),
      bajo_el_agua: z
        .boolean()
        .default(false)
        .describe(
          "Pelean sumergidos: el sistema baja a la mitad el movimiento de quien no nada, da desventaja a las armas que ahí no sirven y resistencia al fuego",
        ),
    }),
    async (c, e) => {
      if (await cargar(c.tx, c.campaniaId, true))
        throw new ErrorHerramienta("Ya hay un combate en curso. Terminalo antes de empezar otro.");
      const catalogo = await c.tx`select id, slug, nombre, vd, datos from monstruo`;
      const personajes = await c.tx`select *, ca + (magia(id)->>'ca')::int as ca_total from personaje
        where campania_id = ${c.campaniaId} and estado <> 'muerto' order by created_at`;
      if (personajes.length === 0) throw new ErrorHerramienta("No hay personajes jugadores para pelear.");

      const filas: Record<string, unknown>[] = [];
      const bonos: { id: string; bonoIniciativa: number }[] = [];
      for (const p of personajes) {
        const id = crypto.randomUUID();
        filas.push({ id, personaje_id: p.id, nombre: p.nombre, ca: p.ca_total });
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
      const luz = e.luz ?? (e.mapa === "cueva" || e.mapa === "mazmorra" ? "oscuridad" : "brillante");
      const [co] = await c.tx`insert into combate (campania_id, orden, mapa, luz, agua)
        values (${c.campaniaId}, ${filas.map((f) => f.id as string)}::uuid[], ${c.tx.json(mapa as never)}, ${luz}, ${e.bajo_el_agua}) returning id`;
      const iniciativa = new Map(tiradas.map((t) => [t.id, t.total]));
      for (const f of filas) {
        await c.tx`insert into participante ${c.tx({ ...f, combate_id: co!.id, iniciativa: iniciativa.get(f.id as string) ?? null })}`;
      }
      const combate = (await cargar(c.tx, c.campaniaId, false))!;
      await explorarMapa(c, combate);
      for (const p of personajes)
        await pedirTirada({ ...c, privado: null }, p.id, {
          tipo: "iniciativa",
          // Prueba de Destreza: con lo de los objetos y Polivalente, y Alerta (+5).
          bono:
            (await bonoDe(c, p, { tipo: "atributo", atributo: "des" })).bono +
            (tieneRasgo(p as never, /^dote: alerta/) ? 5 : 0),
          // Instinto salvaje (bárbaro 7): ventaja. Es una prueba de Destreza: cuentan el agotamiento y las condiciones.
          modo: modoPorRasgos(p, "des", enClase(p as never, "barbaro").nivel >= 7 ? "ventaja" : "normal"),
        });
      // El jefe tiene el doble de vida: cuenta como dos de su tipo.
      const vds = e.enemigos.flatMap((x) =>
        Array<number>(x.cantidad * (x.jefe ? 2 : 1)).fill(Number(delCatalogo(x.monstruo).vd)),
      );
      return {
        pendiente: `Que tiren iniciativa ${personajes.map((p) => p.nombre).join(", ")}: ya les apareció el botón.`,
        enemigos: tiradas.map((t) => combate.participantes.get(t.id)!.nombre),
        luz,
        dificultad: dificultadDe(
          personajes.map((p) => p.nivel),
          vds,
        ).dificultad,
      };
    },
  ),

  herramienta(
    "armar_encuentro",
    "Arma un encuentro balanceado para el grupo con monstruos del catálogo, según la dificultad que buscás (media es un desafío justo; mortal puede matar a alguien). No empieza la pelea: devuelve los enemigos para pasarle a iniciar_combate (ahí podés marcar un jefe). Con 'de' limitalo a lo que cuadra con el lugar: monstruos ('lobo', 'goblin') o tipos ('bestia', 'humanoide', 'muerto viviente', 'gigante').",
    z.object({
      dificultad: z.enum(["facil", "media", "dificil", "mortal"]).default("media"),
      de: z
        .array(z.string().min(1))
        .max(10)
        .optional()
        .describe("Monstruos o tipos de monstruo que pueden aparecer"),
    }),
    async (c, e) => {
      const catalogo = await c.tx`select slug, nombre, vd, tipo from monstruo`;
      const niveles = (
        await c.tx`select nivel from personaje where campania_id = ${c.campaniaId} and estado <> 'muerto'`
      ).map((f) => f.nivel as number);
      if (!niveles.length) throw new ErrorHerramienta("No hay personajes jugadores para pelear.");
      const pedidos = (e.de ?? []).map(normalizar);
      const disponibles = catalogo.filter(
        (m) =>
          !pedidos.length ||
          pedidos.some((n) =>
            [normalizar(m.nombre), m.slug, normalizar(m.tipo)].some(
              (k) => k === n || `${k}s` === n || `${k}es` === n,
            ),
          ),
      );
      if (!disponibles.length)
        throw new ErrorHerramienta(
          `Nada del catálogo coincide. Tipos: ${[...new Set(catalogo.map((m) => m.tipo))].join(", ")}. Monstruos: ${catalogo.map((m) => m.nombre).join(", ")}.`,
        );
      const enc = armarEncuentro({
        niveles,
        dificultad: e.dificultad,
        disponibles: disponibles.map((m) => ({ slug: m.slug, vd: Number(m.vd) })),
        rng: c.rng,
        // iniciar_combate acepta hasta 8 de cada uno.
        maxMonstruos: 8,
      });
      const cuantos = new Map<string, number>();
      for (const m of enc.monstruos) cuantos.set(m.slug, (cuantos.get(m.slug) ?? 0) + 1);
      const quedo = dificultadDe(
        niveles,
        enc.monstruos.map((m) => m.vd),
      ).dificultad;
      return {
        enemigos: [...cuantos].map(([slug, cantidad]) => ({
          monstruo: catalogo.find((m) => m.slug === slug)!.nombre,
          cantidad,
        })),
        dificultad: quedo,
        ...(quedo !== e.dificultad && {
          nota: "Con lo que hay en el catálogo no se llega justo a esa dificultad: ajustá la cantidad o pedí otros monstruos.",
        }),
      };
    },
  ),

  herramienta(
    "atacar",
    "Ataque en el combate. Si ataca un personaje jugador, pasá en 'con' el arma o el conjuro de su hoja: el sistema pone el bono, el daño y el alcance (de un conjuro, pasá vos los dados y el tipo). Si no lo tiene o no es su turno, vuelve un error: decíselo. El jugador tira el ataque y el daño desde su panel y el resultado te llega como mensaje suyo (pedíselo en tu narración y no llames pasar_turno hasta que llegue). Si ataca un enemigo, se tira en el acto con los datos de su ficha.",
    z.object({
      atacante: z.string().min(1).describe("Quien ataca, tal como figura en el combate"),
      objetivo: z.string().min(1).describe("A quién ataca, tal como figura en el combate"),
      con: z
        .string()
        .min(1)
        .max(80)
        .optional()
        .describe(
          "Con qué ataca el personaje (obligatorio si ataca un jugador): un arma o un conjuro que tenga en su hoja, 'golpe desarmado' o 'arma improvisada' (una silla, una botella)",
        ),
      bono: z
        .number()
        .int()
        .min(-5)
        .max(20)
        .optional()
        .describe(
          "Bono de ataque de un enemigo, si no es el de su ficha. El de un personaje sale de su hoja",
        ),
      dados: dados
        .optional()
        .describe(
          "Dados de daño de un conjuro ('3d6'), o de un enemigo si no son los de su ficha. Los de las armas salen de la hoja (con una versátil a dos manos, pasá su dado: '1d10')",
        ),
      extra: z
        .object({
          por: z
            .string()
            .min(3)
            .max(60)
            .describe("El conjuro activo, objeto, dote o subclase que lo da, como figura en el estado"),
          dados: dados.optional().describe("Lo que suma al daño: '1d6'"),
          bono: z.number().int().min(-5).max(5).optional().describe("Lo que cambia al ataque"),
        })
        .optional()
        .describe(
          "Algo que se suma a este golpe: Marca del cazador (1d6 al daño), Arma mágica, Bendecir, Francotirador (-5 al ataque, 10 al daño)… La furia y los rasgos de clase los suma solo el sistema",
        ),
      tipo: z.enum(TIPOS_DANIO).optional(),
      modo: z.enum(["normal", "ventaja", "desventaja"]).default("normal"),
      impacto_seguro: z
        .boolean()
        .default(false)
        .describe("Pega sin tirar (solo conjuros y alientos): por ejemplo, el objetivo falló la salvación"),
      temerario: z
        .boolean()
        .default(false)
        .describe(
          "Ataque temerario del bárbaro (nivel 2+), cuerpo a cuerpo: ataca con ventaja, pero hasta su próximo turno lo atacan con ventaja",
        ),
      alcance_pies: z
        .number()
        .int()
        .min(5)
        .max(600)
        .default(ALCANCE_CUERPO_A_CUERPO)
        .describe(
          "Hasta dónde llega el ataque de un enemigo o de un arma que no es del manual: 5 cuerpo a cuerpo. El de las armas y conjuros de los personajes lo pone el sistema",
        ),
      alcance_largo_pies: z
        .number()
        .int()
        .min(10)
        .max(1000)
        .optional()
        .describe(
          "El alcance largo de ese ataque: más allá del normal se tira con desventaja (lo aplica el sistema)",
        ),
      cobertura: z
        .enum(["ninguna", "media", "tres_cuartos", "total"])
        .default("ninguna")
        .describe(
          "Cobertura que el mapa no muestra (una mesa, una carreta, una aspillera). La de las paredes y criaturas del mapa la calcula el sistema",
        ),
      segunda_arma: z
        .boolean()
        .default(false)
        .describe(
          "El ataque con la otra mano (pelear con dos armas ligeras, acción adicional): el sistema saca el modificador del daño salvo que tenga el estilo de combate con dos armas",
        ),
      reaccion: z
        .boolean()
        .default(false)
        .describe(
          "Ataca con su reacción fuera de su turno (una acción preparada que se dispara): gasta la reacción de la ronda. Los ataques de oportunidad los hace solo el sistema al moverse",
        ),
    }),
    async (c, e) => {
      const co = await activo(c);
      const atacante = buscar(co, e.atacante);
      const objetivo = buscar(co, e.objetivo);
      if (!enPie(atacante) || !puedeActuar(condicionesDe(atacante)))
        throw new ErrorHerramienta(
          `${atacante.nombre} no está en condiciones de atacar${atacante.condiciones.length ? ` (${atacante.condiciones.join(", ")})` : ""}.`,
        );
      if (objetivo.estado === "muerto" || objetivo.estado === "caido")
        throw new ErrorHerramienta(`${objetivo.nombre} ya cayó.`);
      const turno = turnoActual(co);
      if (atacante.personajeId && !e.reaccion && turno.id !== atacante.id)
        throw new ErrorHerramienta(
          `Es el turno de ${turno.nombre}: ${atacante.nombre} no puede atacar hasta el suyo. Decíselo y seguí con ${turno.nombre}.`,
        );
      const lejos = atacante.pos && objetivo.pos ? distanciaPies(atacante.pos, objetivo.pos) : 0;
      // Un personaje pega con lo que tiene en su hoja y con esos números; un enemigo, con su ficha.
      const suyo = atacante.personajeId
        ? await conQueAtaca(c, await personaje(c, atacante.nombre), e, lejos)
        : null;
      if (suyo?.conjuro) {
        const pj = await personaje(c, atacante.nombre);
        const ajeno = puestoAjeno(pj as never, pj.puesto);
        if (ajeno)
          throw new ErrorHerramienta(
            `${atacante.nombre} lleva puesto algo que no sabe usar (${ajeno}): así no puede lanzar conjuros.`,
          );
      }
      if (suyo && e.impacto_seguro && !suyo.sinTirar)
        throw new ErrorHerramienta(`${suyo.nombre} no pega solo: hay que tirar el ataque.`);
      // Un conjuro de área llega más lejos que su punto de origen: sin tirar el ataque, no se mide.
      const alcance = suyo?.conjuro && e.impacto_seguro ? 1000 : (suyo?.alcance?.normal ?? e.alcance_pies);
      const largo = suyo?.alcance ? suyo.alcance.largo : e.alcance_largo_pies;
      verAlcance(co, atacante, objetivo, largo ?? alcance);
      const base = suyo ?? atacante.ataque;
      const bono = suyo ? suyo.bono + (e.extra?.bono ?? 0) : (e.bono ?? base?.bono);
      let danio = suyo?.danio ?? e.dados ?? base?.danio;
      if (bono === undefined || danio === undefined)
        throw new ErrorHerramienta(
          `Para que ataque ${atacante.nombre}, pasá el bono de ataque y los dados de daño.`,
        );
      // A distancia: desventaja más allá del alcance normal, o con un enemigo al lado que lo ve.
      const notas: string[] = [];
      const modos: Modo[] = [e.modo];
      if (largo && lejos > alcance) {
        modos.push("desventaja");
        notas.push(`a distancia larga (${lejos} pies): desventaja`);
      }
      if (!suyo?.conjuro && !e.impacto_seguro) {
        const arma = suyo?.nombre ?? base?.nombre ?? "";
        const aDistancia = alcance > 10;
        if (co.agua && aDistancia && lejos > alcance)
          throw new ErrorHerramienta(
            `Bajo el agua, más allá de ${alcance} pies ese ataque falla siempre (${objetivo.nombre} está a ${lejos}): que se acerque.`,
          );
        if (modoEnElAgua(co, atacante, arma, aDistancia) === "desventaja") {
          modos.push("desventaja");
          notas.push("bajo el agua esa arma no sirve bien: desventaja");
        }
        if (reconocerArma(arma)?.nombre === "Lanza de caballería" && lejos <= ALCANCE_CUERPO_A_CUERPO) {
          modos.push("desventaja");
          notas.push("la lanza de caballería es incómoda a 5 pies: desventaja");
        }
      }
      if (alcance > 10 && !e.impacto_seguro && !atacante.efectos.escondido) {
        const alLado = [...co.participantes.values()].find(
          (x) =>
            esEnemigo(x) !== esEnemigo(atacante) &&
            enPie(x) &&
            puedeActuar(condicionesDe(x)) &&
            !!x.pos &&
            !!atacante.pos &&
            distanciaPies(x.pos, atacante.pos) <= ALCANCE_CUERPO_A_CUERPO,
        );
        if (alLado) {
          modos.push("desventaja");
          notas.push(`ataca a distancia con ${alLado.nombre} al lado: desventaja`);
        }
      }
      const cubre = coberturaDe(co, atacante, objetivo, e.cobertura);
      if (cubre) notas.push(`${objetivo.nombre} tiene cobertura: +${cubre} a su CA`);
      // Un conjuro con la reacción ya la gastó al lanzarlo.
      if (e.reaccion && !(suyo?.conjuro && atacante.reaccion)) {
        await gastarReaccion(c, atacante);
        notas.push("usa su reacción");
      }
      if (atacante.personajeId) {
        const pj = await personaje(c, atacante.nombre);
        const preparada = efectosDe(pj).preparada;
        // Sin acción preparada, solo pegan con la reacción quienes tienen un rasgo o una dote que lo permite.
        const puede = [pj.subclase, ...((pj.rasgos as string[]) ?? [])].some((r) =>
          /represalia|centinela|asesino de magos|maestro de batalla|adepto marcial/i.test(r ?? ""),
        );
        if (e.reaccion && turno.id !== atacante.id && !preparada && !suyo?.conjuro && !puede)
          throw new ErrorHerramienta(
            `${atacante.nombre} no preparó ninguna acción: no puede atacar fuera de su turno (es el de ${turno.nombre}).`,
          );
        if (e.reaccion && preparada) {
          const ef = { ...efectosDe(pj) };
          delete ef.preparada;
          await guardarEfectos(c, pj.id, ef);
          atacante.efectos = ef;
        }
        const golpe = e.reaccion ? null : await contarGolpe(c, co, pj, suyo!, e);
        if (golpe?.nota) notas.push(golpe.nota);
        if (golpe?.danio) danio = golpe.danio;
        // Con la otra mano, el daño va sin el modificador (salvo el estilo de combate con dos armas).
        const conEstilo = (pj.rasgos as string[]).some((r) =>
          /combate con dos armas|two.weapon fighting/i.test(r),
        );
        if (e.segunda_arma && !conEstilo) {
          const sin = danio.replace(/\s*\+\s*\d+\s*$/, "");
          if (sin !== danio) notas.push("segunda arma: sin el modificador al daño");
          danio = sin;
        }
        if (e.extra) {
          await verExtra(c, pj, e.extra.por);
          if (e.extra.dados) danio = `${danio}+${e.extra.dados.replace(/\s/g, "")}`;
          notas.push(`suma ${e.extra.por}`);
        }
        // Alguien lo ayudó contra este objetivo: ventaja.
        if (await usarAyuda(c, pj.id, objetivo.id)) {
          modos.push("ventaja");
          notas.push("lo ayudaron: ventaja");
        }
        const pedido = await pedidoDeAtaque(c, co, atacante, objetivo, {
          bono,
          danio,
          con: suyo!.nombre,
          ...(golpe?.golpe && { golpe: golpe.golpe }),
          tipo: suyo!.tipo,
          modo: combinarModos(...modos),
          cuerpoACuerpo: alcance <= 10 && !suyo!.conjuro,
          cobertura: cubre,
          seguro: e.impacto_seguro,
          temerario: e.temerario,
        });
        await pedirTirada(c, atacante.personajeId, pedido);
        return {
          pendiente: true,
          atacante: atacante.nombre,
          tirada: textoPedido(pedido),
          ...(notas.length && { notas }),
          nota: "Tira el jugador desde su panel. Pedíselo y terminá la narración; el resultado te llega como mensaje suyo.",
        };
      }
      const r = await resolver(c, co, atacante.nombre, objetivo, {
        bono,
        danio,
        tipo: e.tipo ?? base?.tipo ?? "contundente",
        modo: modoContra(co, atacante, objetivo, combinarModos(...modos)),
        seguro: e.impacto_seguro,
        cobertura: cubre,
        pegado: lejos <= ALCANCE_CUERPO_A_CUERPO,
      });
      const fin = await verFin(c, co);
      return { ...r, ...(notas.length && { notas }), ...(fin && { fin }) };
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
      correr: z
        .boolean()
        .default(false)
        .describe(
          "Usa su acción para correr: el doble de movimiento en este turno (queda para el resto del turno)",
        ),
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
      const levantarseCuesta = costoDeLevantarse(p);
      if (e.correr && p.personajeId) {
        // La carrera queda guardada para el resto del turno, y es su acción (montado, la hace el animal).
        const pj = await personaje(c, p.nombre);
        if (!efectosDe(pj).montura?.montado) await gastarAccion(c, pj, "correr");
        const ef = efectosDe(pj);
        const antes = ef.carrera?.turno === claveTurno(co) ? ef.carrera : {};
        p.efectos = { ...ef, carrera: { ...antes, turno: claveTurno(co), accion: true } };
        await guardarEfectos(c, pj.id, p.efectos);
      }
      // Los enemigos no guardan efectos: su carrera vale para este movimiento.
      const quedan = restantes(co, p) + (e.correr && !p.personajeId ? p.velocidad : 0);
      if (sinVelocidad(condicionesDe(p)))
        throw new ErrorHerramienta(`${p.nombre} no se puede mover: está ${p.condiciones.join(", ")}.`);
      let hasta: Casilla;
      if (e.hacia) {
        const objetivo = buscar(co, e.hacia);
        if (!objetivo.pos) throw new ErrorHerramienta(`${objetivo.nombre} no está en la grilla.`);
        hasta = pasoHacia(p.pos, objetivo.pos, quedan, ocupadas(co, p), co.mapa, genteDe(co, p));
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
          restantes: quedan,
          ocupadas: ocupadas(co, p),
          mapa: co.mapa,
          gente: genteDe(co, p),
        });
      } catch (err) {
        if (err instanceof ErrorReglas) throw new ErrorHerramienta(err.message);
        throw err;
      }
      await levantarse(c, p);
      const { reacciones } = await caminar(c, co, p, hasta);
      const llego = p.pos!;
      const fin = reacciones.length ? await verFin(c, co) : null;
      const cerca = [...co.participantes.values()]
        .filter(
          (o) => o.id !== p.id && o.pos && enPie(o) && distanciaPies(llego, o.pos) <= ALCANCE_CUERPO_A_CUERPO,
        )
        .map((o) => o.nombre);
      return {
        quien: p.nombre,
        ...(levantarseCuesta && { se_levanto: `pararse le costó ${levantarseCuesta} pies` }),
        a: nombreCasilla(llego),
        ...((llego.x !== hasta.x || llego.y !== hasta.y) && {
          no_llego: `cayó en ${nombreCasilla(llego)}, antes de llegar`,
        }),
        pies: costo,
        le_quedan: Math.max(0, quedan - costo),
        cuerpo_a_cuerpo_con: cerca,
        ...(reacciones.length && { ataques_de_oportunidad: reacciones }),
        ...(fin && { fin }),
      };
    },
  ),

  herramienta(
    "condicion",
    "Pone o saca una condición del SRD (envenenado, derribado, asustado…) a un personaje jugador, en cualquier momento, o a un enemigo del combate. Cuentan solas en los ataques (ventaja o desventaja) y un enemigo incapacitado, aturdido, paralizado o petrificado pierde sus turnos. Sacala cuando se termine (se levanta, se le pasa el veneno). El descanso largo saca las de los personajes. A quien va montado, antes de derribarlo pedile una salvación de Destreza CD 10: si la pasa sigue arriba; si no, se cae de la montura.",
    z.object({
      quien: z.string().min(1).describe("Personaje o enemigo, tal como figura"),
      condicion: z
        .enum(CONDICIONES)
        .describe(
          "inconsciente: dormido por un conjuro o un veneno (un golpe lo despierta), no caído a 0 PV",
        ),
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
      if (e.poner && enemigo?.datos?.inmune_condiciones?.includes(e.condicion))
        throw new ErrorHerramienta(`${enemigo.nombre} no puede quedar ${e.condicion}: es inmune.`);
      const antes: string[] = enemigo ? enemigo.condiciones : fila!.condiciones;
      const despues = e.poner
        ? [...new Set([...antes, e.condicion])]
        : antes.filter((x) => x !== e.condicion);
      if (enemigo) await c.tx`update participante set condiciones = ${despues} where id = ${enemigo.id}`;
      else
        await c.tx`update personaje set condiciones = ${despues}, updated_at = now() where id = ${fila!.id}`;
      const nombre = enemigo?.nombre ?? fila!.nombre;
      // Si no puede actuar, pierde la concentración.
      const suelta = e.poner && !puedeActuar([e.condicion]) ? (fila?.concentracion as string | null) : null;
      if (suelta) await c.tx`update personaje set concentracion = null where id = ${fila!.id}`;
      // El derribado se cae de su montura.
      const ef = fila ? efectosDe(fila) : {};
      if (fila && e.poner && e.condicion === "derribado" && ef.montura?.montado)
        await guardarEfectos(c, fila.id, { ...ef, montura: { ...ef.montura, montado: false } });
      await c.tx`insert into evento (campania_id, tipo, actor, datos) values (${c.campaniaId}, 'condicion',
        ${fila?.id ?? "dm"}, ${c.tx.json({ texto: `${nombre} ${e.poner ? "queda" : "ya no está"} ${e.condicion}${suelta ? ` y pierde la concentración en ${suelta}` : ""}` })})`;
      return { quien: nombre, condiciones: despues, ...(suelta && { pierde_la_concentracion_en: suelta }) };
    },
  ),

  herramienta(
    "luz",
    "Prende o apaga lo que alumbra (antorcha, linterna, vela o el conjuro Luz) que lleva un personaje o, en combate, un enemigo; o cambia la luz del lugar del combate (se apagan las antorchas de la sala, se nubla la luna). Con eso el sistema calcula qué ve el grupo en el mapa y quién ve a quién: atacar a quien no se ve es con desventaja, y al que no ve a su atacante le pegan con ventaja.",
    z.object({
      quien: z.string().min(1).optional().describe("El personaje o el enemigo que la prende o la apaga"),
      fuente: z
        .enum([...(Object.keys(FUENTES_DE_LUZ) as FuenteDeLuz[]), "ninguna"])
        .optional()
        .describe("Qué prende; ninguna para apagar lo que tenía"),
      ambiente: z.enum(LUCES).optional().describe("Solo en combate: la nueva luz del lugar"),
    }),
    async (c, e) => {
      if (!e.ambiente && !(e.quien && e.fuente))
        throw new ErrorHerramienta("Pasá quien y fuente, o ambiente (o las dos cosas).");
      let co = await cargar(c.tx, c.campaniaId, true);
      const textos: string[] = [];
      if (e.ambiente) {
        if (!co) throw new ErrorHerramienta("La luz del lugar es del combate: fuera de él, narrala.");
        await c.tx`update combate set luz = ${e.ambiente} where id = ${co.id}`;
        textos.push(`La luz del lugar queda ${e.ambiente === "oscuridad" ? "a oscuras" : e.ambiente}`);
      }
      if (e.quien && e.fuente) {
        const fuente = e.fuente === "ninguna" ? null : e.fuente;
        const enemigo =
          co &&
          [...co.participantes.values()].find(
            (p) => esEnemigo(p) && normalizar(p.nombre) === normalizar(e.quien!),
          );
        if (enemigo) {
          await c.tx`update participante set luz = ${fuente} where id = ${enemigo.id}`;
          textos.push(
            fuente
              ? `${enemigo.nombre} alumbra con ${FUENTES_DE_LUZ[fuente].nombre}`
              : `${enemigo.nombre} apaga su luz`,
          );
        } else {
          const p = await personaje(c, e.quien);
          // shortcut: las antorchas y velas no se gastan (no se lleva la hora); sacalas con quitar_objeto si se acaban.
          const necesita: Record<FuenteDeLuz, [RegExp, string]> = {
            antorcha: [/antorcha|paquete de (explorador|mazmorra)/, "antorchas"],
            linterna: [/linterna/, "una linterna"],
            vela: [/vela|paquete de sacerdote/, "velas"],
            luz: [/^luz\b|^light\b/, "el truco Luz"],
          };
          if (fuente) {
            const [patron, que] = necesita[fuente];
            const tiene =
              fuente === "luz"
                ? (p.conjuros as string[]).some((x) => patron.test(normalizar(x)))
                : await lleva(c, p, patron);
            if (!tiene) throw new ErrorHerramienta(`${p.nombre} no tiene ${que} en su hoja.`);
          }
          const ef = { ...efectosDe(p) };
          if (fuente) ef.luz = fuente;
          else delete ef.luz;
          await guardarEfectos(c, p.id, ef);
          textos.push(
            fuente ? `${p.nombre} alumbra con ${FUENTES_DE_LUZ[fuente].nombre}` : `${p.nombre} apaga su luz`,
          );
        }
      }
      if (co) {
        co = (await cargar(c.tx, c.campaniaId, true))!;
        await explorarMapa(c, co);
      }
      await c.tx`insert into evento (campania_id, tipo, actor, datos) values (${c.campaniaId}, 'luz', 'dm',
        ${c.tx.json({ texto: textos.join(" · ") })})`;
      return { hecho: textos, ...(co && { luz_del_lugar: co.luz }) };
    },
  ),

  herramienta(
    "pasar_turno",
    "Termina el turno actual del combate. Los enemigos que siguen juegan solos (eligen a quién atacar y se tiran sus ataques); devuelve lo que hicieron y de qué personaje es el turno ahora. Narrá lo que hicieron. Si el turno es de un enemigo (recién se tiró la iniciativa), lo juega.",
    z.object({}),
    async (c) => {
      const co = await activo(c);
      const turno = turnoActual(co);
      const [falta] = await c.tx`select 1 from tirada where personaje_id = ${turno.personajeId}
        and estado = 'pendiente' and tipo = 'muerte'`;
      if (falta)
        throw new ErrorHerramienta(
          `${turno.nombre} todavía no tiró su salvación de muerte: ya le apareció el botón, esperá su resultado.`,
        );
      // Con la iniciativa recién tirada, el primero todavía no jugó.
      return hastaUnJugador(c, co, !esEnemigo(turno) && !co.recienOrdenado);
    },
  ),

  herramienta(
    "terminar_combate",
    "Termina el combate sin que caigan todos: huyeron, se rindieron o se negoció. Si caen todos los enemigos o todos los personajes, termina solo.",
    z.object({ motivo: z.string().min(1).max(200) }),
    async (c, e) => {
      const co = await activo(c);
      await c.tx`update combate set estado = 'terminado', updated_at = now() where id = ${co.id}`;
      await cancelarAtaques(c);
      await terminarEfectosDeCombate(c);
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
export async function tirarAtaque(
  c: Contexto,
  pj: Record<string, unknown>,
  p: Extract<Pedido, { tipo: "ataque" }>,
) {
  const { co, objetivo } = await objetivoEnPie(c, p);
  const ca = objetivo.ca + (p.cobertura ?? 0);
  const yo = [...co.participantes.values()].find((x) => x.personajeId === pj.id);
  const r = resolverAtaque({
    bonoAtaque: p.bono,
    ca,
    rng: c.rng,
    modo: p.modo,
    criticoDesde: p.criticoDesde,
    criticoAutomatico: criticoAutomatico(
      condicionesDe(objetivo),
      !yo?.pos || !objetivo.pos || distanciaPies(yo.pos, objetivo.pos) <= ALCANCE_CUERPO_A_CUERPO,
    ),
    afortunado: esMediano((pj.raza as string) ?? ""),
  });
  if (r.impacta) {
    const { objetivoId, objetivo: nombre, danio, tipoDanio, con } = p;
    // Crítico brutal: dados del arma de más, que no se duplican.
    // (y uno más el semiorco, con sus Ataques salvajes).
    const brutal =
      r.critico && p.cuerpoACuerpo
        ? golpesDe(pj as never).brutal + (esSemiorco((pj.raza as string) ?? "") ? 1 : 0)
        : 0;
    const dadoArma = /(\d*)d(\d+)/.exec(danio);
    await pedirTirada(c, pj.id as string, {
      tipo: "danio",
      objetivoId,
      objetivo: nombre,
      ...(con && { con }),
      danio,
      tipoDanio,
      critico: r.critico,
      extras: extrasDelGolpe(co, pj, p, objetivo),
      ...(brutal && dadoArma && { sinDoblar: `${brutal}d${dadoArma[2]}` }),
    });
  }
  return { tirada: r.tirada, ca, impacta: r.impacta, critico: r.critico };
}

/** El ataque furtivo es con un arma sutil o a distancia: ni a puñetazos, ni con un hacha, ni con un conjuro. */
function sirveParaElFurtivo(con: string) {
  const arma = reconocerArma(con);
  if (arma) return arma.atributo === "fino" || !!arma.largo;
  return !/desarmad|improvisad/i.test(con) && !buscarConjuro(con);
}

/**
 * Lo que el jugador puede sumar al daño de un golpe que pegó: ataque furtivo (con ventaja o con un aliado al lado
 * del objetivo), castigo divino (cuerpo a cuerpo, un espacio por nivel), asesino de colosos (si el objetivo ya
 * estaba herido) y golpe divino; los de una vez por turno, si no los usó en este turno.
 */
function extrasDelGolpe(
  co: Combate,
  pj: Record<string, unknown>,
  p: Extract<Pedido, { tipo: "ataque" }>,
  objetivo: Participante,
): Extra[] {
  const clases = pj as unknown as ConClases;
  const picaro = enClase(clases, "picaro").nivel;
  const explorador = enClase(clases, "explorador");
  const clerigo = enClase(clases, "clerigo");
  const usado = (id: string) => efectosDe(pj).una_vez?.[id] === claveTurno(co);
  const yo = [...co.participantes.values()].find((x) => x.personajeId === pj.id);
  const aliadoAlLado = [...co.participantes.values()].some(
    (x) =>
      !esEnemigo(x) &&
      enPie(x) &&
      x !== yo &&
      !!x.pos &&
      !!objetivo.pos &&
      distanciaPies(x.pos, objetivo.pos) <= ALCANCE_CUERPO_A_CUERPO,
  );
  const extras: Extra[] = [];
  if (
    picaro > 0 &&
    !usado("ataque_furtivo") &&
    sirveParaElFurtivo(p.con ?? "") &&
    p.modo !== "desventaja" &&
    (p.modo === "ventaja" || aliadoAlLado)
  )
    extras.push({
      id: "ataque_furtivo",
      texto: `Ataque furtivo (+${dadosFurtivo(picaro)})`,
      dados: dadosFurtivo(picaro),
    });
  if (enClase(clases, "paladin").nivel >= 2 && p.cuerpoACuerpo) {
    const espacios = espaciosDe(clases, pj.espacios_conjuro as never);
    for (const [n, e] of Object.entries(espacios))
      if (e.usados < e.max) {
        const d = dadosCastigo(Number(n), esMaldito(objetivo));
        extras.push({
          id: `castigo_${n}`,
          texto: `Castigo divino con un espacio de nivel ${n} (+${d} radiante)`,
          dados: d,
        });
      }
  }
  if (explorador.nivel >= 3 && explorador.srd && !usado("asesino_de_colosos") && objetivo.pv < objetivo.pvMax)
    extras.push({ id: "asesino_de_colosos", texto: "Asesino de colosos (+1d8)", dados: "1d8" });
  if (clerigo.nivel >= 8 && clerigo.srd && !usado("golpe_divino")) {
    const d = clerigo.nivel >= 14 ? "2d8" : "1d8";
    extras.push({ id: "golpe_divino", texto: `Golpe divino (+${d} radiante)`, dados: d });
  }
  return extras;
}

/** De dónde sale el daño: los dados que salieron y lo que se suma siempre, por cada cosa que aporta. */
export type ParteDanio = { por: string | null; dados: { caras: number; valor: number }[]; fijo: number };

/**
 * El jugador tira el daño de su ataque, con lo que eligió sumar. Devuelve la cuenta, cómo quedó el objetivo y si
 * terminó el combate.
 */
export async function tirarDanioPedido(
  c: Contexto,
  p: Extract<Pedido, { tipo: "danio" }>,
  extras: { por: string; dados: string }[] = [],
) {
  const { co, objetivo } = await objetivoEnPie(c, p);
  const partes: ParteDanio[] = [
    { por: null, dados: p.danio, critico: p.critico },
    ...extras.map((x) => ({ ...x, critico: p.critico })),
    ...(p.sinDoblar ? [{ por: "Crítico brutal", dados: p.sinDoblar, critico: false }] : []),
  ].map((x) => {
    const t = tirar(x.dados, c.rng, { critico: x.critico });
    return { por: x.por, dados: t.dados, fijo: t.modificador };
  });
  const danio = Math.max(
    0,
    partes.reduce((n, x) => n + x.fijo + x.dados.reduce((s, d) => s + d.valor, 0), 0),
  );
  const r = await daniar(c, co, objetivo, danio, p.tipoDanio, p.critico);
  const turno = claveTurno(co);
  const fin = await verFin(c, co);
  return {
    partes,
    danio: r.danio,
    /** Lo que hacía antes de sus defensas, si cambió ("resiste", "inmune", "vulnerable"). */
    defensa:
      r.danio === danio
        ? null
        : `${r.danio === 0 ? "inmune" : r.danio > danio ? "vulnerable" : "resiste"}: ${danio} sin ajustar`,
    turno,
    fase: r.fase,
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
    if (co.faltanIniciativa) throw new ErrorSala("La pelea empieza cuando todos tiren iniciativa.");
    const turno = co.participantes.get(co.orden[co.indice]!)!;
    if (turno.personajeId !== pj.id) throw new ErrorSala(`Es el turno de ${turno.nombre}: esperá el tuyo.`);
    if (!enPie(turno) || !turno.pos) throw new ErrorSala("Ahora no podés moverte.");
    if (sinVelocidad(condicionesDe(turno)))
      throw new ErrorSala(`No te podés mover: estás ${turno.condiciones.join(", ")}.`);
    try {
      validarMovimiento({
        desde: turno.pos,
        hasta,
        restantes: restantes(co, turno),
        ocupadas: ocupadas(co, turno),
        mapa: co.mapa,
        gente: genteDe(co, turno),
      });
    } catch (e) {
      if (e instanceof ErrorReglas) throw new ErrorSala(e.message);
      throw e;
    }
    const c = { tx, campaniaId: pj.campania_id, rng: rngDelSistema };
    const desde = turno.pos;
    const levanto = await levantarse(c, turno);
    const { pies, reacciones } = await caminar(c, co, turno, hasta);
    const llego = turno.pos!;
    // Los ataques de oportunidad que recibió, en palabras para la mesa.
    const golpes = (reacciones as { atacante?: string; impacta?: boolean; danio?: number }[])
      .filter((r) => r.atacante)
      .map((r) => `${r.atacante} le pega al irse${r.impacta ? ` (${r.danio} de daño)` : ", pero falla"}`);
    const fin = reacciones.length ? await verFin(c, co) : null;
    // El evento avisa a la sala por Realtime y deja el movimiento en el registro. `desde`, `costo` y `turno`
    // (combate, ronda y lugar en la ronda) sirven para deshacerlo mientras sea su turno; si le pegaron, no se deshace.
    const texto =
      `${turno.nombre} ${levanto ? `se levantó (${levanto} pies) y ` : ""}se movió a ${nombreCasilla(llego)} (${pies} pies)` +
      (golpes.length ? ` · ${golpes.join(" · ")}` : "") +
      (enPie(turno) ? "" : ` · cae ${turno.estado}`) +
      (fin?.resultado === "derrota" ? " · cayeron todos los personajes" : "");
    await tx`insert into evento (campania_id, tipo, actor, datos) values (${pj.campania_id}, 'mover', ${pj.id},
      ${tx.json({
        texto,
        desde,
        costo: pies + levanto,
        levanto: levanto > 0,
        turno: claveTurno(co),
        ...(reacciones.length && { sinDeshacer: true }),
      })})`;
    // Si le pegaron al irse, el DM lo narra.
    if (golpes.length)
      await tx`insert into mensaje (campania_id, autor_tipo, personaje_id, contenido)
        values (${pj.campania_id}, 'jugador', ${pj.id}, ${`Me muevo a ${nombreCasilla(llego)}: ${golpes.join("; ")}.`})`;
    return pj.campania_id as string;
  });
}

/** Qué turno es: el mismo combate, la misma ronda y el mismo que juega. */
// Con el participante y no su lugar: si llegan refuerzos, el lugar cambia en medio del turno.
export const claveTurno = (co: Combate) => `${co.id}:${co.ronda}:${co.orden[co.indice]}`;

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
    if (co.faltanIniciativa) throw new ErrorSala("La pelea empieza cuando todos tiren iniciativa.");
    const turno = co.participantes.get(co.orden[co.indice]!)!;
    if (turno.personajeId !== pj.id) throw new ErrorSala(`Es el turno de ${turno.nombre}: esperá el tuyo.`);
    if (turno.movido === 0) throw new ErrorSala("Todavía no te moviste en este turno.");
    const pasos = await tx<
      { id: string; desde: Casilla; costo: number; levanto: boolean | null; sin_deshacer: boolean | null }[]
    >`
      select id, datos->'desde' as desde, (datos->>'costo')::int as costo, (datos->>'levanto')::boolean as levanto,
        (datos->>'sinDeshacer')::boolean as sin_deshacer
      from evento
      where campania_id = ${pj.campania_id} and tipo = 'mover' and actor = ${pj.id}
        and datos->>'turno' = ${claveTurno(co)}
      order by created_at`;
    if (pasos.some((p) => p.sin_deshacer))
      throw new ErrorSala("Te atacaron al moverte: ese movimiento ya no se puede deshacer.");
    const total = pasos.reduce((s, p) => s + p.costo, 0);
    if (pasos.length === 0 || total !== turno.movido)
      throw new ErrorSala("Ese movimiento no se puede deshacer: contale al DM adónde querés volver.");
    const inicio = pasos[0]!.desde;
    await tx`update participante set pos_x = ${inicio.x}, pos_y = ${inicio.y}, movido = 0, huella = '[]',
      version = version + 1, updated_at = now() where id = ${turno.id}`;
    if (pasos.some((p) => p.levanto))
      await tx`update personaje set condiciones = array_append(condiciones, 'derribado') where id = ${pj.id}`;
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
  /** Se movió y lo puede deshacer: no le pegaron al moverse. */
  deshacible: boolean;
  /** Quien tiene el turno se mueve sin provocar ataques de oportunidad (se destrabó o está escondido). */
  libreDeOportunidad: boolean;
  ancho: number;
  alto: number;
  mapa: Mapa;
  /** Lo que el grupo ya vio ("0" y "1" por casilla); null si nadie miró todavía. */
  explorado: string | null;
  /** La luz del lugar. */
  luz: Luz;
  /** Pelean bajo el agua. */
  agua: boolean;
  /** Quiénes no tiraron iniciativa: la pelea todavía no empezó. null si ya hay orden. */
  faltanIniciativa: string[] | null;
  /** Los ataques con la acción de quien tiene el turno, si es un personaje: los que hizo y los que tiene. */
  ataques: { hechos: number; max: number } | null;
  /** La luz de cada casilla, fila por fila: "2" brillante, "1" tenue, "0" oscuridad. */
  luces: string[];
  /** Lo que ve ahora el grupo, fila por fila ("1" se ve): con paredes, luz y visión en la oscuridad. */
  vista: string[];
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
    /** Puede hacer un ataque de oportunidad ahora (tiene su reacción y no está incapacitado). */
    reacciona: boolean;
    /** Quien tiene el turno no puede pasar por su casilla (es del otro bando y está en pie). */
    cierraElPaso: boolean;
    /** Lo que tiene activo (escondido, esquivando, preparó…) y su agotamiento, en palabras. */
    efectos: string[];
  }[];
  /** Ayudas y agarres en curso, en palabras. */
  estados: string[];
  /**
   * Solo para el DM (los jugadores las descubren pegando): a qué es vulnerable, resistente o inmune cada
   * monstruo que tiene alguna, por nombre.
   */
  defensas: Record<string, string>;
}

/** El combate en curso de la campaña, para el contexto del DM y el panel. null si no hay. */
export async function verCombate(campaniaId: string): Promise<VistaCombate | null> {
  const co = await cargar(db(), campaniaId, false);
  if (!co) return null;
  const { ancho } = tamanio(co.mapa);
  const filas = (t: string) => co.mapa.filas.map((_, y) => t.slice(y * ancho, (y + 1) * ancho));
  const turno = co.participantes.get(co.orden[co.indice]!)!;
  const [pj] = turno.personajeId ? await db()`select * from personaje where id = ${turno.personajeId}` : [];
  const golpes =
    pj &&
    ataquesDelTurno(
      pj as never,
      deEsteTurno(turno.efectos.este_turno, claveTurno(co)),
      await golpesHechos(db(), co, pj.id),
    );
  return {
    ronda: co.ronda,
    agua: co.agua,
    faltanIniciativa: co.faltanIniciativa,
    ataques: golpes ? { hechos: golpes.hechos, max: golpes.max } : null,
    turnoDe: co.faltanIniciativa ? "" : turno.nombre,
    restantes: restantes(co, turno),
    movido: turno.movido,
    deshacible:
      turno.movido > 0 &&
      !(
        await db()`select 1 from evento where campania_id = ${campaniaId} and tipo = 'mover'
          and datos->>'turno' = ${claveTurno(co)} and (datos->>'sinDeshacer')::boolean limit 1`
      ).length,
    libreDeOportunidad: turno.efectos.destrabado === claveTurno(co) || !!turno.efectos.escondido,
    ...tamanio(co.mapa),
    mapa: co.mapa,
    explorado: co.explorado,
    luz: co.luz,
    luces: filas(lucesDe(co)),
    vista: filas(vistaDelGrupo(co)),
    participantes: co.orden.map((id, i) => {
      const p = co.participantes.get(id)!;
      return {
        nombre: p.nombre,
        enemigo: esEnemigo(p),
        pv: p.pv,
        pvMax: p.pvMax,
        estado: esEnemigo(p) ? pvAproximado(p.pv, p.pvMax) : p.estado,
        actual: i === co.indice && !co.faltanIniciativa,
        personajeId: p.personajeId,
        pos: p.pos,
        jefe: p.jefe,
        fase: p.fase,
        condiciones: p.condiciones,
        huella: p.huella,
        reacciona: puedeReaccionar(co, p),
        cierraElPaso: genteDe(co, turno).cerradas.some((o) => o === p.pos),
        efectos: [...textoEfectos(p.efectos), ...lineaAgotamiento(p.agotamiento)],
      };
    }),
    estados: co.expiran.flatMap((x) => {
      const nombre = (id: string) => co.participantes.get(id)?.nombre ?? "?";
      if (x.tipo === "agarre") return [`${nombre(x.de)} tiene agarrado a ${nombre(x.quien)}`];
      if (x.tipo === "ayuda")
        return [
          `${nombre(x.de)} ayuda a ${nombre(x.quien)}: ventaja ${x.contra ? `en su próximo ataque a ${nombre(x.contra)}` : "en su próxima prueba"}`,
        ];
      return [];
    }),
    defensas: Object.fromEntries(
      [...co.participantes.values()].flatMap((p) => {
        const t = p.datos ? textoDefensas(p.datos) : "";
        return t ? [[p.nombre, t]] : [];
      }),
    ),
  };
}
