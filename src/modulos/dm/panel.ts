import "server-only";
import { db } from "@/modulos/db";
import {
  MINUTOS_SIN_JUGAR,
  textoDadoLibre,
  turnoDeOtro,
  ultimaJugada,
  verHoja,
  type DadoLibre,
  type Hoja,
} from "@/modulos/personajes";
import { verCombate, type ParteDanio, type VistaCombate } from "./combate";
import { verMundo, type MapaMundo } from "./mundo";
import {
  explicarPedido,
  extrasDeTirada,
  nivelReputacion,
  signo,
  textoPedido,
  type Pedido,
} from "./herramienta";
import { sugerirAcciones, type Sugerencia } from "./sugerencias";
import { votacionAbierta } from "./votaciones";
import { tiendasAbiertas } from "./tienda";
import {
  type Luz,
  dadosD20,
  enCobre,
  explorar,
  tamanio,
  textoMonedas,
  lineaAgotamiento,
  lineaCriaturas,
  textoEfectos,
  textoPrecio,
  type TipoMapa,
  type Casilla,
} from "@/modulos/reglas";

const MENSAJES = 50;
const TIRADAS = 15;

export interface MensajeMesa {
  id: string;
  autor: "jugador" | "dm" | "sistema";
  /** Nombre del personaje que habla, si es un jugador. */
  nombre: string | null;
  contenido: string;
  turnoId: string | null;
  /** Mensaje del DM solo para este jugador. */
  secreto: boolean;
}

/** El daño que hizo un jugador: la cuenta completa y cómo quedó el otro. */
export interface Golpe {
  quien: string | null;
  objetivo: string;
  con: string | null;
  total: number;
  tipo: string;
  critico: boolean;
  partes: ParteDanio[];
  /** "resiste: 8 sin ajustar" si el daño cambió por sus defensas. */
  defensa: string | null;
  queda: string;
}

export interface Mesa {
  campaniaId: string;
  codigo: string;
  nombre: string;
  tienePersonaje: boolean;
  mision: { titulo: string; descripcion: string | null };
  escena: string | null;
  /** Del más viejo al más nuevo. */
  mensajes: MensajeMesa[];
  /** Tu personaje entero, para tu panel al lado de la mesa; null si no tenés. */
  hoja: Hoja | null;
  /** Los personajes de la campaña con sus PV, para «El grupo». */
  grupo: {
    nombre: string;
    clase: string;
    pv: number;
    pvMax: number;
    estado: string;
    /** El id de su foto; null: el dibujo de su clase. */
    foto: string | null;
    condiciones: string[];
    /** Lo activo por sus rasgos: "en furia", "en forma de Lobo (…)". */
    efectos: string[];
  }[];
  /** El mapa del mundo como lo conoce el grupo; null mientras la campaña no tiene lugares. */
  mundo: MapaMundo | null;
  /** De la más nueva a la más vieja. */
  /** `dados`: los que salieron, para animarlos; con ventaja, el que no cuenta va `descartado`. */
  /** `mia`: la tiró este jugador. */
  /** `golpe`: el daño de un ataque, con los dados que salieron. */
  tiradas: {
    id: string;
    texto: string;
    exito: boolean | null;
    dados?: { caras: number; valor: number; descartado?: boolean }[];
    mia?: boolean;
    golpe?: Golpe | null;
  }[];
  /** El DM está procesando un turno. */
  pensando: boolean;
  /** Sin los PV exactos de los enemigos: los jugadores ven solo "herido", "muy herido". */
  combate: {
    ronda: number;
    /** Quiénes no tiraron iniciativa todavía (la pelea no empezó y no hay turnos); null si ya hay orden. */
    faltanIniciativa: string[] | null;
    turnoDe: string;
    /** Es el turno de tu personaje y está en pie: podés mover tu ficha. */
    miTurno: boolean;
    /** Le toca a otro jugador: hay que esperar, salvo que tengas una reacción para usar. null si podés hablar. */
    espera: { de: string; reaccion: boolean } | null;
    /** Milisegundos que faltan para poder saltear a quien tiene el turno, si sigue sin pasar nada. */
    paraSaltear: number;
    /** Pelean bajo el agua. */
    agua: boolean;
    /** Los ataques con la acción de quien tiene el turno: los que hizo y los que tiene. */
    ataques: { hechos: number; max: number } | null;
    /** Pies de movimiento que le quedan a quien tiene el turno. */
    restantes: number;
    /** Pies que ya se movió quien tiene el turno. */
    movido: number;
    /** Puede deshacer su movimiento (no le pegaron al moverse). */
    deshacible: boolean;
    pararse: number | null;
    teme: Casilla[];
    /** Quien tiene el turno se mueve sin provocar ataques de oportunidad (se destrabó o está escondido). */
    libreDeOportunidad: boolean;
    /** Ayudas y agarres en curso, en palabras. */
    estados: string[];
    ancho: number;
    alto: number;
    /**
     * El mapa con niebla: en `filas`, "#" es pared (o roca, o árbol), "." piso, "~" terreno difícil y "?" lo que nadie exploró;
     * en `vista`, "1" lo que el grupo ve ahora (con la luz y su visión en la oscuridad); en `luces`, la luz de lo que
     * ve: "2" brillante, "1" tenue, "0" a oscuras (lo ve en la oscuridad).
     */
    mapa: { tipo: TipoMapa; filas: string[]; vista: string[]; luces: string[] };
    /** Los conjuros que hay en el mapa (lo que se sabe de ellos) y dónde frenan a quien tiene el turno. */
    zonas: VistaCombate["zonas"];
    frenos: VistaCombate["frenos"];
    /** La luz del lugar. */
    luz: Luz;
    /**
     * En orden de iniciativa. `pv` ("7/12") solo de los personajes; `pos` null si el combate no tiene grilla
     * o si es un enemigo que el grupo no ve.
     */
    participantes: {
      nombre: string;
      enemigo: boolean;
      /** Una criatura del grupo: de quién es, qué hace y qué se le puede ordenar. */
      aliado: VistaCombate["participantes"][number]["aliado"];
      pv: string | null;
      estado: string;
      actual: boolean;
      mio: boolean;
      jefe: boolean;
      /** 2: el jefe pasó a su segunda fase. */
      fase: number;
      pos: { x: number; y: number } | null;
      /** Envenenado, derribado…; "inconsciente" va en `estado`. */
      condiciones: string[];
      /** Por dónde caminó en su último turno (de un enemigo, solo lo que el grupo ve). */
      huella: { x: number; y: number }[];
      /** Puede hacer un ataque de oportunidad ahora: al irte de su lado, te pega. */
      reacciona: boolean;
      /** Por su casilla no se puede pasar en este turno. */
      cierraElPaso: boolean;
      /** Escondido, esquivando, preparó…, en palabras. */
      efectos: string[];
    }[];
  } | null;
  /** Ideas de qué hacer, desde la ficha del jugador. En combate, solo en su turno. */
  sugerencias: Sugerencia[];
  /** Tiradas que pidió el DM y nadie tiró todavía. `mia`: la tira este jugador. */
  pendientes: {
    personaje: string;
    texto: string;
    /** Lo que dice el botón, y qué se está por tirar en criollo. */
    boton: string;
    explica: string;
    /** Las caras del dado que se tira, para dibujarlo. */
    caras: number;
    mia: boolean;
    conInspiracion: boolean;
    /** Es una reacción: se toca una de las opciones de `extras`, o se deja pasar. */
    elige: boolean;
    extras: { id: string; texto: string }[];
  }[];
  /** El personaje de este jugador tiene inspiración para gastar. */
  inspiracion: boolean;
  /** PNJ que conoció el grupo, del último trato al primero. */
  pnj: { nombre: string; descripcion: string; actitud: string; vivo: boolean; faccion: string | null }[];
  /** La misión personal activa del personaje de este jugador (nadie más la ve). */
  misionesPersonales: {
    titulo: string;
    descripcion: string | null;
    estado: "activa" | "completada" | "fallida";
  }[];
  /** Las monedas del personaje de este jugador, en texto ("12 po, 3 pp"). */
  monedas: string | null;
  /** Tiendas abiertas, con lo que vende cada una y si te alcanza. */
  tiendas: {
    pnjId: string;
    mercader: string;
    objetos: { id: string; nombre: string; precio: string; stock: number; alcanza: boolean }[];
  }[];
  /** Con una tienda abierta: lo que lleva y se puede vender, a la mitad de su precio. */
  vendibles: { id: string; nombre: string; cantidad: number; paga: string }[];
  /** El acertijo abierto: lo que ven y las pistas que ya dio el DM (la solución, nunca). */
  acertijo: { titulo: string; enunciado: string; pistas: string[] } | null;
  /** La votación abierta: cada opción con quién la votó, tu voto y quién falta. */
  votacion: {
    pregunta: string;
    opciones: { texto: string; votos: string[] }[];
    miVoto: number | null;
    faltan: string[];
  } | null;
  /** Facciones que conocen, con su reputación (-100 a 100) y lo que significa. */
  facciones: { nombre: string; descripcion: string; reputacion: number; nivel: string }[];
}

const ACTITUD: Record<string, string> = {
  hostil: "hostil con el grupo",
  desconfiado: "desconfía del grupo",
  neutral: "neutral con el grupo",
  amistoso: "amigable con el grupo",
  aliado: "aliado del grupo",
};

type Datos = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- jsonb escrito por el propio servidor

/** Una línea del registro de tiradas, para principiantes: quién, qué, cuánto y si salió. */
export function describirEvento(
  tipo: string,
  actor: string | null,
  d: Datos,
): Omit<Mesa["tiradas"][number], "id"> | null {
  const r: Datos = d.resultado ?? {};
  switch (tipo) {
    case "tirada":
      if (d.libre)
        return {
          texto: `${actor} tiró ${textoDadoLibre(d as DadoLibre)}`,
          exito: null,
          dados: ((d.valores as number[]) ?? [d.total]).map((valor) => ({ caras: d.caras, valor })),
        };
      return {
        texto: d.inspiracion
          ? `${actor} tiró ${d.nombre}: ${d.total} (dados ${d.d20.join(" y ")}, ${signo(d.bono)}) · con inspiración`
          : `${actor} tiró ${d.nombre}: ${d.total} (dado ${d.d20}, ${signo(d.bono)})`,
        exito: null,
        dados: dadosD20(d.d20, d.natural),
      };
    case "tiro":
      return {
        texto: d.texto,
        exito: d.exito,
        // Las de antes guardaban solo el d20 que valió.
        dados: d.dados ?? (d.dado != null ? [{ caras: 20, valor: d.dado }] : []),
        ...(d.golpe && { golpe: { quien: actor, ...d.golpe } }),
      };
    case "pedir_tirada":
      // Ahora la tira el jugador (evento "tiro"); las de antes del cambio las tiraba el servidor en el acto.
      if (r.pendiente) return null;
      if (r.falla_sola)
        return { texto: `${r.personaje} falla sola la ${r.tirada} (${r.falla_sola})`, exito: false };
      return {
        texto: `${r.personaje} tiró ${r.tirada}: ${r.total} contra ${r.cd} (dado ${r.d20}, ${signo(r.bono)}) · ${r.exito ? "le salió" : "no le salió"}`,
        exito: r.exito,
      };
    case "aplicar_danio":
      return {
        texto: `${r.personaje} recibió ${r.danio} de daño ${r.tipo} · le quedan ${r.pv} de ${r.pvMax} PV${r.estado === "consciente" ? "" : `, ${r.estado}`}`,
        exito: null,
      };
    case "curar":
      if (r.temporales !== undefined)
        return {
          texto: `${r.personaje} gana ${r.temporales} PV temporales · tiene ${r.tiene_temporales}`,
          exito: null,
        };
      return { texto: `${r.personaje} recuperó ${r.curado} PV · tiene ${r.pv} de ${r.pvMax}`, exito: null };
    case "anotar_pnj":
      if (r.nuevo) return { texto: `Conocieron a ${r.pnj}: ${ACTITUD[r.actitud]}`, exito: null };
      if (r.vivo === false) return null;
      return r.antes !== r.actitud
        ? { texto: `${r.pnj} ahora está ${ACTITUD[r.actitud]}`, exito: null }
        : null;
    case "dar_objeto":
      return {
        texto: `${r.personaje} recibió ${r.objeto}${r.recibio > 1 ? ` (x${r.recibio})` : ""}`,
        exito: null,
      };
    case "quitar_objeto":
      return {
        texto: `${r.personaje} ya no tiene ${r.objeto}${r.quedan > 0 ? ` (le quedan ${r.quedan})` : ""}`,
        exito: null,
      };
    case "anotar_faccion":
      if (r.cambio === 0)
        return r.nueva ? { texto: `Conocieron a ${r.faccion}: ${r.nivel}`, exito: null } : null;
      return {
        texto: `${r.faccion} ${signo(r.cambio)} de reputación${r.motivo ? ` (${r.motivo})` : ""} · ${r.nivel}`,
        exito: r.cambio > 0,
      };
    case "compra":
      return { texto: d.texto, exito: null };
    case "pocion":
    case "nivel":
      return { texto: d.texto, exito: true };
    case "mover":
      // La ficha que mueve el jugador trae su texto; la que mueve el DM, su resultado.
      return { texto: d.texto ?? `${r.quien} se movió a ${r.a} (${r.pies} pies)`, exito: null };
    case "dar_monedas":
      return r.cobro
        ? { texto: `${r.personaje} pagó ${r.cambio} (${r.motivo})`, exito: null }
        : { texto: `${r.personaje} recibió ${r.cambio} (${r.motivo})`, exito: true };
    case "tirar_botin":
      return {
        texto: `${r.personaje} encontró ${r.monedas}${r.objeto ? ` y ${r.objeto} (${r.rareza}): ${r.efecto}` : ""}`,
        exito: true,
      };
    case "abrir_tienda":
      return { texto: `${r.mercader} abrió su tienda`, exito: null };
    case "disparar_trampa":
      return {
        texto: `¡Se activó una trampa: ${r.trampa}! Tiran su salvación: ${r.tiran.join(", ")}`,
        exito: false,
      };
    case "marcar_trampa":
      return {
        texto: `${r.estado === "desarmada" ? "Desarmaron" : "Encontraron"} una trampa: ${r.trampa}`,
        exito: true,
      };
    case "plantear_acertijo":
      return { texto: `Nuevo acertijo: ${r.acertijo}`, exito: null };
    case "dar_pista":
      return { texto: `Pista para ${r.acertijo}: ${r.pista}`, exito: null };
    case "cerrar_acertijo":
      return r.resuelto
        ? { texto: `¡Resolvieron el acertijo ${r.acertijo}! Era: ${r.solucion}`, exito: true }
        : { texto: `Dejaron sin resolver el acertijo ${r.acertijo}`, exito: false };
    case "abrir_votacion":
      return { texto: `El DM abrió una votación: ${r.pregunta}`, exito: null };
    case "dar_inspiracion":
      return { texto: `${r.personaje} ganó inspiración: ${r.motivo}`, exito: true };
    case "mision_personal":
      // El título es solo para su jugador: el registro dice que cambió, no cuál es.
      if (r.estado === "completada")
        return { texto: `${r.personaje} cumplió su misión personal`, exito: true };
      if (r.estado === "fallida") return { texto: `${r.personaje} perdió su misión personal`, exito: false };
      return r.nueva ? { texto: `${r.personaje} tiene una misión personal nueva`, exito: null } : null;
    case "tirar_dados":
      return { texto: `El DM tiró ${r.expresion} (${r.motivo}): ${r.total}`, exito: null };
    default:
      // Lo que hacen los jugadores desde su panel (proponer una votación) ya trae su texto.
      return typeof d.texto === "string" ? { texto: d.texto, exito: null } : null;
  }
}

/** Lo que ve un jugador en la mesa. null si no es miembro de la sala. */
export async function verMesa(perfilId: string, codigoSala: string): Promise<Mesa | null> {
  const sql = db();
  const [c] = await sql`select c.id, c.nombre, c.codigo_sala, s.biblia->>'premisa' as premisa,
      (select pj.id from personaje pj where pj.campania_id = c.id and pj.perfil_id = ${perfilId}
        and pj.estado <> 'muerto') as personaje_id,
      coalesce((select pj.inspiracion from personaje pj where pj.campania_id = c.id and pj.perfil_id = ${perfilId}
        and pj.estado <> 'muerto'), false) as inspiracion
    from campania c
    join miembro m on m.campania_id = c.id and m.perfil_id = ${perfilId}
    left join campania_secreto s on s.campania_id = c.id
    where c.codigo_sala = ${codigoSala} and c.deleted_at is null`;
  if (!c) return null;

  const [mision] = await sql`select titulo, descripcion from mision
    where campania_id = ${c.id} and tipo = 'principal' and estado = 'activa' order by created_at desc limit 1`;
  // Las activas primero; después las cerradas, como historial.
  const misionesPersonales = await sql`select titulo, descripcion, estado from mision
    where personaje_id = ${c.personaje_id ?? null} and tipo = 'personal'
    order by estado = 'activa' desc, updated_at desc`;
  const [escena] = await sql`select e.titulo from escena e join sesion s on s.id = e.sesion_id
    where s.campania_id = ${c.id} order by s.numero desc, e.orden desc limit 1`;
  // Los secretos de otros no salen de la base: la misma regla que la policy mensaje_ver.
  const mensajes = await sql`select m.id, m.autor_tipo, pj.nombre, m.contenido, m.turno_id,
      m.destinatario_id is not null as secreto
    from mensaje m left join personaje pj on pj.id = m.personaje_id
    where m.campania_id = ${c.id}
      and (m.destinatario_id is null or m.destinatario_id = ${c.personaje_id ?? null})
    order by m.created_at desc limit ${MENSAJES}`;
  const eventos =
    await sql`select e.id, e.tipo, pj.nombre as actor, e.datos, coalesce(pj.perfil_id = ${perfilId}, false) as mia from evento e
    left join personaje pj on pj.id::text = e.actor
    where e.campania_id = ${c.id}
      and (e.datos->>'para' is null or e.datos->>'para' = ${c.personaje_id ?? ""})
      and e.tipo in ('tirada', 'tiro', 'pedir_tirada', 'aplicar_danio', 'curar', 'tirar_dados', 'anotar_pnj', 'anotar_faccion', 'mision_personal', 'dar_inspiracion', 'abrir_votacion', 'compra', 'pocion', 'nivel', 'aviso', 'mover', 'dar_monedas', 'abrir_tienda', 'tirar_botin', 'dar_objeto', 'quitar_objeto', 'disparar_trampa', 'marcar_trampa', 'plantear_acertijo', 'dar_pista', 'cerrar_acertijo', 'conjuro', 'rasgo', 'condicion', 'descanso', 'luz', 'viaje', 'equipo', 'criatura')
    order by e.created_at desc limit ${TIRADAS}`;
  const pendientes =
    await sql`select t.datos, p.nombre, p.efectos, p.clase, p.subclase, p.nivel, p.otras_clases, p.rasgos, p.recursos,
      p.fue, p.des, p.con, p.intel, p.sab, p.car, p.perfil_id = ${perfilId} as mia from tirada t
    join personaje p on p.id = t.personaje_id
    where t.campania_id = ${c.id} and t.estado = 'pendiente'
      and (t.datos->>'para' is null or p.perfil_id = ${perfilId}) order by t.created_at`;
  const pnj = await sql`select n.nombre, n.descripcion, n.actitud, n.vivo, f.nombre as faccion from pnj n
    left join faccion f on f.id = n.faccion_id
    where n.campania_id = ${c.id} order by n.updated_at desc`;
  const facciones = await sql`select nombre, descripcion, reputacion from faccion
    where campania_id = ${c.id} order by updated_at desc`;
  const votacion = await votacionAbierta(sql, c.id);
  const tiendas = await tiendasAbiertas(sql, c.id);
  const vendibles =
    tiendas.length > 0 && c.personaje_id
      ? await sql`select o.id, o.nombre, i.cantidad, o.precio_pc / 2 as paga from inventario i
          join objeto o on o.id = i.objeto_id
          where i.personaje_id = ${c.personaje_id} and o.precio_pc >= 2 order by o.nombre`
      : [];
  // Un turno secreto (lo que alguien le dijo al DM en secreto) no se anuncia a los demás.
  const [turno] = await sql`select 1 from turno t where t.campania_id = ${c.id} and t.estado = 'en_curso'
    and not exists (select 1 from mensaje m where m.turno_id = t.id and m.destinatario_id is not null
      and m.destinatario_id is distinct from ${c.personaje_id})`;
  const combate = await verCombate(c.id);
  const [acertijo] = await sql<{ titulo: string; enunciado: string; pistas: string[] }[]>`
    select titulo, enunciado, pistas[1:pistas_dadas] as pistas from acertijo
    where campania_id = ${c.id} and estado = 'abierto'`;
  const hoja = c.personaje_id ? await verHoja(perfilId, codigoSala) : null;
  const objetos = hoja
    ? await sql`select o.nombre, o.tipo from inventario i join objeto o on o.id = i.objeto_id
        where i.personaje_id = ${hoja.id} order by i.equipado desc, o.nombre`
    : [];

  return {
    campaniaId: c.id,
    codigo: c.codigo_sala,
    nombre: c.nombre,
    tienePersonaje: c.personaje_id !== null,
    mision: mision
      ? { titulo: mision.titulo, descripcion: mision.descripcion }
      : { titulo: "La aventura está por empezar", descripcion: c.premisa },
    misionesPersonales: misionesPersonales.map((m) => ({
      titulo: m.titulo,
      descripcion: m.descripcion,
      estado: m.estado,
    })),
    escena: escena?.titulo ?? null,
    // Preparar conjuros se hace en la ficha: la lista entera no viaja con cada aviso de la mesa.
    hoja: hoja && { ...hoja, prepara: [] },
    grupo: (
      await sql`select nombre, clase, foto, pv_actual, pv_tope as pv_max, estado, condiciones, efectos, concentracion, agotamiento from personaje
        where campania_id = ${c.id} and estado <> 'muerto' order by created_at`
    ).map((p) => ({
      nombre: p.nombre,
      clase: p.clase,
      pv: p.pv_actual,
      pvMax: p.pv_max,
      estado: p.estado,
      foto: p.foto,
      condiciones: p.condiciones,
      efectos: [...textoEfectos(p.efectos), ...lineaCriaturas(p), ...lineaAgotamiento(p.agotamiento)],
    })),
    mundo: await verMundo(c.id),
    mensajes: mensajes.reverse().map((m) => ({
      id: m.id,
      autor: m.autor_tipo,
      nombre: m.nombre,
      contenido: m.contenido,
      turnoId: m.turno_id,
      secreto: m.secreto,
    })),
    tiradas: eventos.flatMap((e) => {
      const d = describirEvento(e.tipo, e.actor, e.datos);
      return d ? [{ id: e.id, ...d, mia: e.mia }] : [];
    }),
    pensando: Boolean(turno),
    combate: combate && {
      ronda: combate.ronda,
      faltanIniciativa: combate.faltanIniciativa,
      turnoDe: combate.turnoDe,
      espera: c.personaje_id ? await turnoDeOtro(c.id, c.personaje_id) : null,
      paraSaltear:
        (
          await sql`select greatest(0, ${MINUTOS_SIN_JUGAR * 60000} - 1000 * extract(epoch from now() - ${ultimaJugada(sql)}))::int as ms
          from combate co where co.campania_id = ${c.id} and co.estado = 'activo'`
        )[0]?.ms ?? 0,
      miTurno: combate.participantes.some(
        (p) => p.actual && p.personajeId === c.personaje_id && p.estado === "consciente",
      ),
      agua: combate.agua,
      ataques: combate.ataques,
      restantes: combate.restantes,
      movido: combate.movido,
      pararse: combate.pararse,
      teme: combate.teme,
      deshacible: combate.deshacible,
      libreDeOportunidad: combate.libreDeOportunidad,
      estados: combate.estados,
      ancho: combate.ancho,
      alto: combate.alto,
      ...conNiebla(combate, c.personaje_id),
    },
    sugerencias: hoja
      ? sugerirAcciones(
          {
            nombre: hoja.nombre,
            clase: hoja.clase,
            subclase: hoja.subclase,
            nivel: hoja.nivel,
            otras_clases: hoja.otras_clases,
            pv: hoja.pvActual,
            pvMax: hoja.pvMax,
            estado: hoja.estado,
            ficha: hoja.ficha,
            objetos: objetos.map((o) => ({ nombre: o.nombre, tipo: o.tipo })),
          },
          combate,
        )
      : [],
    pendientes: pendientes.map((t) => ({
      personaje: t.nombre,
      texto: textoPedido(t.datos as Pedido),
      ...explicarPedido(t.datos as Pedido),
      mia: t.mia,
      // Una reacción se elige con un botón por opción; lo demás se suma antes de tirar.
      elige: t.datos.tipo === "reaccion",
      // Inspiración: solo para pruebas y ataques propios que no tengan ya ventaja.
      conInspiracion: t.mia && c.inspiracion && "modo" in t.datos && t.datos.modo !== "ventaja",
      // Lo que puede sumar al tirar (ataque furtivo, castigo divino, inspiración bárdica…).
      extras: t.mia ? extrasDeTirada(t, t.datos as Pedido).map(({ id, texto }) => ({ id, texto })) : [],
    })),
    inspiracion: c.inspiracion,
    monedas: hoja ? textoMonedas(hoja.monedas) : null,
    tiendas: tiendas.map((t) => ({
      pnjId: t.pnjId,
      mercader: t.mercader,
      objetos: t.objetos.map((o) => ({
        id: o.objeto_id,
        nombre: o.nombre,
        precio: textoPrecio(o.precio_pc),
        stock: o.stock,
        alcanza: hoja !== null && enCobre(hoja.monedas) >= o.precio_pc,
      })),
    })),
    vendibles: vendibles.map((v) => ({
      id: v.id,
      nombre: v.nombre,
      cantidad: v.cantidad,
      paga: textoPrecio(v.paga),
    })),
    acertijo: acertijo ?? null,
    votacion: votacion && {
      pregunta: votacion.pregunta,
      opciones: votacion.opciones,
      miVoto: votacion.votos.find((v) => v.personaje_id === c.personaje_id)?.opcion ?? null,
      faltan: votacion.faltan,
    },
    pnj: pnj.map((n) => ({
      nombre: n.nombre,
      descripcion: n.descripcion,
      actitud: n.vivo ? ACTITUD[n.actitud]! : "murió",
      vivo: n.vivo,
      faccion: n.faccion,
    })),
    facciones: facciones.map((f) => ({
      nombre: f.nombre,
      descripcion: f.descripcion ?? "",
      reputacion: f.reputacion,
      nivel: nivelReputacion(f.reputacion),
    })),
  };
}

/**
 * Lo que el grupo sabe del mapa: lo explorado se ve (el resto queda en "?") y los enemigos que nadie ve
 * no aparecen en la grilla. shortcut: el grupo comparte lo que ve; separarlo por jugador si hace falta.
 */
function conNiebla(co: VistaCombate, miPersonaje: string | null) {
  // Lo que ve el grupo ya cuenta las paredes, la luz y la visión en la oscuridad de cada uno.
  const vista = co.vista.join("");
  const visto = explorar(co.explorado, vista);
  const { ancho } = tamanio(co.mapa);
  const seVe = (c: { x: number; y: number }) => vista[c.y * ancho + c.x] === "1";
  return {
    mapa: {
      tipo: co.mapa.tipo,
      filas: co.mapa.filas.map((f, y) =>
        [...f].map((ch, x) => (visto[y * ancho + x] === "1" ? ch : "?")).join(""),
      ),
      vista: co.vista,
      // La luz solo de lo que ven: lo demás no se sabe.
      luces: co.luces.map((f, y) => [...f].map((l, x) => (vista[y * ancho + x] === "1" ? l : "0")).join("")),
    },
    luz: co.luz,
    frenos: co.frenos,
    zonas: co.zonas.map((z) => {
      const conocida = (k: Casilla) => visto[k.y * ancho + k.x] === "1";
      return { ...z, casillas: z.casillas.filter(conocida), calor: z.calor.filter(conocida) };
    }),
    participantes: co.participantes.map(({ pv, pvMax, personajeId, pos, huella, ...p }) => ({
      ...p,
      pos: pos && (!p.enemigo || seVe(pos)) ? pos : null,
      huella: p.enemigo ? huella.filter(seVe) : huella,
      mio: personajeId !== null && personajeId === miPersonaje,
      pv: p.enemigo ? null : `${pv}/${pvMax}`,
    })),
  };
}
