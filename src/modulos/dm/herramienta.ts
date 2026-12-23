import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { TransactionSql } from "postgres";
import { z } from "zod";
import {
  ajustarCa,
  anotarPuesto,
  bonoDeTirada,
  buscarConjuro,
  competenciasDeHoy,
  conjurosListos,
  fichaDesdeFila,
  modoDeSigilo,
  modoPorRasgos,
  ritualesDe,
  type Tirable,
} from "@/modulos/personajes";
import {
  estaEstable,
  ACEITE,
  ANTORCHAS,
  VELAS,
  componenteDe,
  FUENTES_DE_LUZ,
  gastarUno,
  HORAS_DE_LUZ,
  municionEn,
  sirveDeComponente,
  valorEn,
  type FuenteDeLuz,
  type Municion,
  ATRIBUTOS,
  buscarObjetoMagico,
  datosDeMagico,
  PRECIO_RAREZA,
  ajustarDanio,
  type Golpe,
  aplicarDanio,
  condicionesEfectivas,
  esTipoDanio,
  esSemiorco,
  resistenciasDeRaza,
  resistenciasDeSubclase,
  tieneDote,
  tieneSubclase,
  type TipoDanio,
  fallaSalvacionAutomatica,
  parsear,
  rangoDeDados,
  recursosDe,
  validarVida,
  type Atributo,
  type Casilla,
  type Condicion,
  type GolpeRecibido,
  type ModoMuerte,
  type Efectos,
  type Quien,
  type Modo,
  type Monedas,
  type OtraClase,
  type Rng,
  type Vida,
} from "@/modulos/reglas";

// Piezas comunes de las herramientas del DM (las de siempre y las de combate).

/** Un error que la IA puede corregir: vuelve como tool_result con is_error, no rompe el turno. */
export class ErrorHerramienta extends Error {}

export interface Contexto {
  tx: TransactionSql;
  campaniaId: string;
  rng: Rng;
  /** Turno privado: id del personaje que lo ve. Lo que pase solo lo ve él (eventos y tiradas). */
  privado?: string | null;
}
export type Resultado = Record<string, unknown>;

export interface Herramienta {
  definicion: Anthropic.Tool;
  esquema: z.ZodType;
  ejecutar(c: Contexto, entrada: unknown): Promise<Resultado>;
}

export function herramienta<S extends z.ZodType>(
  nombre: string,
  descripcion: string,
  esquema: S,
  ejecutar: (c: Contexto, e: z.output<S>) => Promise<Resultado>,
): Herramienta {
  // io "input": los campos con valor por defecto quedan opcionales para la IA.
  const input_schema = z.toJSONSchema(esquema, { io: "input" });
  delete input_schema.$schema;
  return {
    definicion: {
      name: nombre,
      description: descripcion,
      input_schema: input_schema as Anthropic.Tool.InputSchema,
    },
    esquema,
    ejecutar: (c, e) => ejecutar(c, e as z.output<S>),
  };
}

export const normalizar = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

export const nombrePersonaje = z
  .string()
  .min(1)
  .describe("Nombre del personaje jugador, tal como aparece en la mesa");
export const dados = z.string().min(1).max(60).describe("Notación de dados, por ejemplo '2d6+3'");

/** Bloquea la fila del personaje hasta el final de la herramienta. Con un nombre que no existe, la IA ve los válidos. */
export async function personaje(c: Contexto, nombre: string) {
  const filas = await c.tx`select p.*, c.modo_muerte from personaje p join campania c on c.id = p.campania_id
    where p.campania_id = ${c.campaniaId} and p.estado <> 'muerto' for update of p`;
  const p = filas.find((f) => normalizar(f.nombre) === normalizar(nombre));
  if (!p) {
    const nombres = filas.map((f) => f.nombre).join(", ") || "ninguno";
    throw new ErrorHerramienta(
      `No hay ningún personaje llamado "${nombre}". Personajes en la mesa: ${nombres}.`,
    );
  }
  // Lo que puede lanzar hoy: con lo que le da su subclase y, si es mago, solo lo que preparó.
  p.rituales = ritualesDe(p as never);
  p.conjuros = conjurosListos(p as never);
  return p;
}

export const vidaDe = (p: Record<string, number | string>): Vida =>
  validarVida({
    pv: Number(p.pv_actual),
    // Con agotamiento 4 o más, el máximo que vale es la mitad (pv_tope).
    pvMax: Number(p.pv_tope ?? p.pv_max),
    pvTemp: Number(p.pv_temp),
    estado: p.estado as Vida["estado"],
    exitos: Number(p.exitos_muerte),
    fallos: Number(p.fallos_muerte),
  });

/** Lo que el DM le pide tirar a un jugador. Queda pendiente hasta que el jugador toca "Tirar" (tiradas.ts). */
export type Pedido =
  // `estabiliza`: el personaje caído al que estabiliza si le sale (Medicina CD 10). `agota`: los niveles de
  // agotamiento que suma si la falla (marcha forzada, poca agua).
  | {
      tipo: "prueba";
      nombre: string;
      bono: number;
      cd: number;
      modo: Modo;
      /** Es una salvación (le suman Bendecir y Resistencia, no Orientación divina). */
      salvacion?: Atributo;
      /** Talento confiable: el dado no baja de 10. */
      confiable?: boolean;
      estabiliza?: string;
      agota?: number;
    }
  | {
      tipo: "ataque";
      objetivoId: string;
      objetivo: string;
      /** El arma o el conjuro con el que pega. */
      con?: string;
      bono: number;
      danio: string;
      tipoDanio: string;
      modo: Modo;
      /** Cuerpo a cuerpo (hasta 10 pies): cuenta para la furia, el castigo divino y el crítico brutal. */
      cuerpoACuerpo?: boolean;
      /** El campeón hace crítico con 19 o 18. */
      criticoDesde?: number;
      /** Lo que suma la cobertura del objetivo a su CA (+2 media, +5 tres cuartos). */
      cobertura?: number;
      /** Qué ataque de su turno es, para contarlos; sin el dato, no cuenta (una reacción). */
      golpe?: Golpe;
      /** Un ataque de oportunidad: si había otra tirada sin hacer, espera su lugar. */
      espera?: boolean;
      /** Lo que puede sumar para pegar (Ataque de precisión, Impacto guiado…): elige él. */
      extras?: Extra[];
      /** El arma es mágica (o la potencia un rasgo). */
      magica?: boolean;
      /** Gasta una munición al tirar. */
      municion?: boolean;
      /** Centinela: si pega, el que se iba se queda en esta casilla. */
      frena?: Casilla;
      /** Pega su compañero animal: si está pegado al objetivo (de él no lo dice la distancia del personaje). */
      pegado?: boolean;
    }
  | {
      tipo: "danio";
      objetivoId: string;
      objetivo: string;
      con?: string;
      danio: string;
      tipoDanio: string;
      critico: boolean;
      /** Un arma que no es mágica: hay quien la resiste. */
      comun?: boolean;
      /** Lo que puede sumar el jugador al tirar (ataque furtivo, castigo divino…): elige él. */
      extras?: Extra[];
      /** Dados que se suman sin duplicar por el crítico (el crítico brutal). */
      sinDoblar?: string;
      golpe?: Golpe;
      /** Con cuánto pegó. */
      total?: number;
    }
  // El daño de algo que alcanza a varios: una sola tirada para todos. Los enemigos ya tiraron su salvación; a los
  // `aliados` que quedaron en medio se les pide después, con ese mismo daño.
  | {
      tipo: "area";
      con: string;
      danio: string;
      tipoDanio: string;
      siPasa: "mitad" | "nada";
      objetivos: { id: string; nombre: string; pasa: boolean }[];
      aliados: string[];
      salvacion: { atributo: Atributo; cd: number };
      condicion?: {
        condicion: Condicion;
        atributo: Atributo;
        cd: number;
        conjuro: string | null;
        turnos: number;
        repite?: boolean;
        alDanio?: boolean;
        empeora?: string;
        concentra?: string;
        zona?: string;
      };
      extras?: Extra[];
    }
  // Le pegaron y puede usar su reacción para cambiar el golpe (sin elegir ninguna, lo deja pasar).
  // `pasada`: ya empezó su turno siguiente, así que no le gasta la reacción de ahora.
  | { tipo: "reaccion"; golpe: GolpeRecibido; opciones: Extra[]; pasada?: boolean }
  // Una salvación contra algo que hace daño (una trampa): la mitad si la pasa.
  | {
      tipo: "salvacion";
      nombre: string;
      bono: number;
      cd: number;
      modo: Modo;
      contra: string;
      danio: string;
      tipoDanio: string;
      atributo?: Atributo;
      /** Si la pasa no recibe nada, en vez de la mitad. */
      siPasa?: "mitad" | "nada";
      /** Queda así si la falla. */
      condicion?: string;
      /** Hasta cuándo le dura (en turnos suyos) y si vuelve a salvar al final de cada uno. */
      dura?: { turnos: number; repite?: boolean; zona?: string };
      /** Si vuelve a fallar, queda así para siempre. */
      empeora?: string;
      /** El enemigo que se concentra en eso, y el que se lo hizo (con concentración o sin ella). */
      concentra?: string;
      fuente?: string;
      /** Se la hizo un enemigo en su turno: la pelea no la espera. */
      enemigo?: boolean;
      /** El golpe del que viene: si una reacción lo evita, no hay nada que salvar. */
      porGolpe?: string;
      /** Salva de nuevo para sacarse esta condición. `traba`: por ella pierde este turno, y la pelea lo espera. */
      quita?: string;
      traba?: boolean;
      /** Es un conjuro: a algunos les hace la mitad. */
      conjuro?: boolean;
      /** Recibe la mitad de ese daño (Explorador de mazmorras). */
      resiste?: boolean;
      /** Experto en escudos: con su reacción, si la pasa no recibe nada. */
      extras?: Extra[];
    }
  // Descanso corto: gasta un dado de golpe y cura lo que sale más la Constitución.
  | {
      tipo: "dado_golpe";
      caras: number;
      bono: number;
      /** Canción de descanso del bardo: un dado más. */ cancion?: number;
    }
  // Los dados de un rasgo: si `cura`, curan a ese personaje; si no, el resultado le llega al DM.
  // `forma`: cura a la bestia en la que está transformado, no a él.
  | { tipo: "dado"; motivo: string; dados: string; cura?: string; forma?: boolean }
  // Recibió daño mientras sostiene un conjuro: salvación de Constitución para no perderlo.
  | { tipo: "concentracion"; conjuro: string; bono: number; cd: number; modo: Modo }
  // Una prueba contra otro: agarrar, empujar (derribar o alejar) o escapar de un agarre, contra la tirada del
  // monstruo (ya tirada: `contra`); o esconderse, contra la Percepción pasiva de los enemigos.
  | {
      tipo: "concurso";
      golpe?: Golpe;
      accion: "agarrar" | "derribar" | "alejar" | "escapar" | "esconderse";
      nombre: string;
      bono: number;
      modo: Modo;
      contra: number;
      /** La tirada del otro, en palabras: "Goblin sacó 14 (dado 12, +2)". */
      contraTexto: string;
      /** Talento confiable: el dado no baja de 10. */
      confiable?: boolean;
      /** Esconderse: lo tapa algo que el mapa no muestra. */
      tapado?: boolean;
      /** A quién agarra, empuja o de quién escapa (el participante del combate). */
      objetivoId?: string;
      /** Escapar: del conjuro que lo tiene atrapado, y no de alguien. */
      zona?: string;
    }
  // Empieza su turno a 0 PV: 10 o más es un éxito. No suma nada propio (`bono` es para la inspiración bárdica).
  // `suave`: en esa sala nadie muere, tres fallos lo dejan inconsciente.
  | { tipo: "muerte"; bono: number; modo: Modo; suave: boolean }
  // Empieza un combate: en qué lugar juega.
  | { tipo: "iniciativa"; bono: number; modo: Modo };

/** Las que traban la pelea hasta que se tiran: no se reemplazan por otra. */
const IMPRESCINDIBLES = ["muerte", "iniciativa"];

/** El bono de un personaje (una fila de `personaje`) para una tirada, con su magia. */
export async function bonoDe(c: Contexto, p: Record<string, unknown>, t: Tirable) {
  const atributos = Object.fromEntries(ATRIBUTOS.map((a) => [a, p[a]])) as Record<Atributo, number>;
  const [{ m }] = (await c.tx`select magia(${p.id as string}) as m`) as unknown as [{ m: never }];
  return bonoDeTirada(fichaDesdeFila(p.nivel as number, atributos, competenciasDeHoy(p), m, p as never), t);
}

/** Las que no se pierden aunque llegue otra: si hay una pendiente, esperan su lugar. */
const noSePierde = (p: Pedido) =>
  ["concentracion", "salvacion", "danio", "area", "reaccion"].includes(p.tipo) ||
  (p.tipo === "prueba" && !!p.agota) ||
  (p.tipo === "ataque" && !!p.espera);

/**
 * Deja pendiente una tirada del personaje. Si tenía otra sin tirar, la reemplaza; salvo las imprescindibles (hay que
 * esperarlas) y las que no se pierden (la concentración, una trampa, el daño de un golpe), que se tiran primero y esta espera. Al
 * resolverse la pendiente, la base pasa la siguiente (trigger tirada_en_espera).
 */
export async function pedirTirada(c: Contexto, personajeId: string, p: Pedido) {
  const [antes] = await c.tx`select t.datos, p.nombre from tirada t join personaje p on p.id = t.personaje_id
    where t.personaje_id = ${personajeId} and t.estado = 'pendiente' and t.tipo = any(${IMPRESCINDIBLES})`;
  if (antes && !noSePierde(p))
    throw new ErrorHerramienta(
      `${antes.nombre} primero tiene que tirar ${textoPedido(antes.datos as Pedido)}: ya le apareció el botón, esperalo.`,
    );
  const suyas = await c.tx`select id, datos, estado from tirada
    where personaje_id = ${personajeId} and estado in ('pendiente', 'espera')`;
  // Caer a 0 PV borra todo lo demás. La iniciativa va primero: lo que no se pierde queda detrás.
  const sobran = noSePierde(p)
    ? []
    : suyas.filter((t) => p.tipo === "muerte" || !noSePierde(t.datos as Pedido)).map((t) => t.id as string);
  // La reacción a un golpe se decide antes que lo que trajo ese golpe (la concentración).
  const primero =
    p.tipo === "reaccion" && (suyas.find((t) => t.estado === "pendiente")?.datos as Pedido)?.tipo;
  if (primero === "concentracion" || primero === "salvacion")
    await c.tx`update tirada set estado = 'espera' where personaje_id = ${personajeId} and estado = 'pendiente'`;
  if (p.tipo === "iniciativa")
    await c.tx`update tirada set estado = 'espera' where personaje_id = ${personajeId} and estado = 'pendiente'
      and id <> all(${sobran}::uuid[])`;
  // Primero las que esperan: si se cancela antes la pendiente, la base pasaría una de esas.
  for (const estado of ["espera", "pendiente"])
    await c.tx`update tirada set estado = 'cancelada', updated_at = now()
      where id = any(${sobran}::uuid[]) and estado = ${estado}`;
  if (p.tipo === "iniciativa")
    await c.tx`update tirada set estado = 'espera' where personaje_id = ${personajeId} and estado = 'pendiente'`;
  await c.tx`insert into tirada (campania_id, personaje_id, tipo, estado, datos)
    values (${c.campaniaId}, ${personajeId}, ${p.tipo},
      case when exists (select 1 from tirada where personaje_id = ${personajeId} and estado = 'pendiente')
        then 'espera' else 'pendiente' end, ${c.tx.json({ ...p, ...(c.privado && { para: c.privado }) } as never)})`;
}

/** Cómo trata una facción al grupo según su reputación (de -100 a 100). */
export const nivelReputacion = (r: number) =>
  r <= -60
    ? "enemiga del grupo"
    : r <= -20
      ? "desconfía del grupo"
      : r < 20
        ? "neutral con el grupo"
        : r < 60
          ? "amiga del grupo"
          : "aliada del grupo";

export const signo = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/** Lo que hay que tirar, como lo ve la mesa antes de tirar (sin la CD): "Atletismo (d20+5)". */
export function textoPedido(p: Pedido): string {
  if (p.tipo === "muerte" || p.tipo === "iniciativa")
    return `${p.tipo === "muerte" ? "su salvación de muerte" : "iniciativa"} (d20${p.bono ? signo(p.bono) : ""}${p.modo === "normal" ? "" : `, con ${p.modo}`})`;
  if (p.tipo === "prueba")
    return `${p.nombre} (d20${signo(p.bono)}${p.modo === "normal" ? "" : `, con ${p.modo}`})`;
  if (p.tipo === "ataque")
    return `ataque a ${p.objetivo}${p.con ? ` con ${p.con}` : ""} (d20${signo(p.bono)}${p.modo === "normal" ? "" : `, con ${p.modo}`})`;
  if (p.tipo === "salvacion")
    return `${p.nombre} contra ${p.contra} (d20${signo(p.bono)}${p.modo === "normal" ? "" : `, con ${p.modo}`})`;
  if (p.tipo === "dado_golpe")
    return `dado de golpe (d${p.caras}${signo(p.bono)}${p.cancion ? `, +d${p.cancion} por la canción de descanso` : ""})`;
  if (p.tipo === "dado") return `${p.motivo} (${p.dados})`;
  if (p.tipo === "concurso")
    return `${p.nombre} (d20${signo(p.bono)}${p.modo === "normal" ? "" : `, con ${p.modo}`})`;
  if (p.tipo === "reaccion") return `si usa su reacción contra el golpe de ${p.golpe.de}`;
  if (p.tipo === "area")
    return `daño de ${p.con} a ${p.objetivos.map((x) => x.nombre).join(", ") || "todos"} (${p.danio})`;
  if (p.tipo === "concentracion")
    return `concentración en ${p.conjuro} (d20${signo(p.bono)}${p.modo === "normal" ? "" : `, con ${p.modo}`})`;
  return `daño a ${p.objetivo}${p.con ? ` con ${p.con}` : ""} (${p.danio}${p.critico ? ", crítico: dados dobles" : ""})`;
}

/** "1d8+3" → "un dado de 8 y le sumás 3"; el crítico tira el doble de dados. */
function dadosEnPalabras(expresion: string, critico = false) {
  const { grupos, modificador } = parsear(expresion);
  const veces = critico ? 2 : 1;
  const tira = grupos
    .map((g) =>
      g.cantidad * veces === 1 ? `un dado de ${g.caras}` : `${g.cantidad * veces} dados de ${g.caras}`,
    )
    .join(" y ");
  const fijo = modificador ? `${modificador > 0 ? "le sumás" : "le restás"} ${Math.abs(modificador)}` : "";
  return [tira && `Tirás ${tira}`, fijo].filter(Boolean).join(" y ");
}

/** La tirada pendiente para quien la tiene que hacer: qué dice el botón y qué está por pasar, sin jerga. */
export function explicarPedido(p: Pedido): { boton: string; explica: string; caras: number } {
  return { ...enCriollo(p), caras: carasDe(p) };
}

/** Qué dado dibujar: el primero que se tira. */
const carasDe = (p: Pedido) =>
  p.tipo === "danio" || p.tipo === "area"
    ? (parsear(p.danio).grupos[0]?.caras ?? 6)
    : p.tipo === "dado"
      ? (parsear(p.dados).grupos[0]?.caras ?? 6)
      : p.tipo === "dado_golpe"
        ? p.caras
        : 20;

function enCriollo(p: Pedido): { boton: string; explica: string } {
  if (p.tipo === "danio") {
    const [min, max] = rangoDeDados(p.danio, p.critico);
    return {
      boton: `Tirar el daño${p.con ? ` de ${p.con}` : ""}`,
      explica:
        `${p.critico ? `¡Golpe crítico a ${p.objetivo}! Tirás el doble de dados` : `¡Le diste a ${p.objetivo}!`}` +
        `${p.critico ? "." : ""} Ahora se ve cuánto lo lastimás. ${dadosEnPalabras(p.danio, p.critico)}: ` +
        `${min === max ? `${max}` : `entre ${min} y ${max}`} de daño ${p.tipoDanio}.` +
        (p.sinDoblar ? ` Sumás ${p.sinDoblar} por tu crítico brutal.` : ""),
    };
  }
  if (p.tipo === "area") {
    const [min, max] = rangoDeDados(p.danio);
    const pasan = p.objetivos.filter((x) => x.pasa).map((x) => x.nombre);
    return {
      boton: `Tirar el daño de ${p.con}`,
      explica:
        `${dadosEnPalabras(p.danio)}: entre ${min} y ${max} de daño ${p.tipoDanio}, para todos los que alcanza` +
        ` (${[...p.objetivos.map((x) => x.nombre), ...p.aliados].join(", ")}).` +
        (pasan.length
          ? ` ${pasan.join(", ")} ${pasan.length > 1 ? "aguantaron" : "aguantó"}: ${p.siPasa === "mitad" ? "la mitad" : "nada"}.`
          : ""),
    };
  }
  if (p.tipo === "reaccion")
    return {
      boton: "Dejarlo pasar",
      explica: `${p.golpe.de} te pegó: ${p.golpe.danio} de daño ${p.golpe.tipo}${p.golpe.cayo ? ", y te deja en el piso" : ""}. Podés usar tu reacción${p.pasada ? "" : " (una por ronda)"} para cambiarlo.`,
    };
  if (p.tipo === "dado")
    return {
      boton: `Tirar ${p.motivo}`,
      explica: `${dadosEnPalabras(p.dados)}${p.cura ? ": es lo que curás" : ""}.`,
    };
  if (p.tipo === "dado_golpe")
    return {
      boton: "Tirar para curarte",
      explica: `Tirás un dado de ${p.caras}${p.bono ? ` y le ${p.bono > 0 ? "sumás" : "restás"} ${Math.abs(p.bono)}` : ""}: son los PV que recuperás.`,
    };
  const cuenta = p.bono ? ` y le ${p.bono > 0 ? "sumás" : "restás"} ${Math.abs(p.bono)}` : "";
  const dado =
    p.modo === "ventaja"
      ? `Con ventaja: tirás dos dados de 20, vale el mejor${cuenta}.`
      : p.modo === "desventaja"
        ? `Con desventaja: tirás dos dados de 20, vale el peor${cuenta}.`
        : `Tirás un dado de 20${cuenta}.`;
  if (p.tipo === "iniciativa")
    return {
      boton: "Tirar iniciativa",
      explica: `¡Empieza una pelea! ${dado} El que saca más alto juega primero.`,
    };
  if (p.tipo === "muerte")
    return {
      boton: "Tirar salvación de muerte",
      explica: `Estás caído y peleás por tu vida. ${dado} Con 10 o más es un éxito: tres éxitos te estabilizan y ${p.suave ? "con tres fallos quedás inconsciente (en esta sala nadie muere)" : "tres fallos son el final"}. Un 20 te levanta con 1 PV; un 1 cuenta como dos fallos.`,
    };
  if (p.tipo === "ataque")
    return {
      boton: `Atacar a ${p.objetivo}${p.con ? ` con ${p.con}` : ""}`,
      explica: `Primero se ve si le pegás. ${dado} Si llegás a su armadura, le diste y después tirás el daño.`,
    };
  if (p.tipo === "salvacion" && p.quita)
    return {
      boton: "Tirar para sacártelo",
      explica: `Estás ${p.quita}. ${dado} Si te sale, se te pasa${p.empeora ? `; si no, quedás ${p.empeora}` : ""}.`,
    };
  if (p.tipo === "salvacion")
    return {
      boton: `Tirar ${p.nombre}`,
      explica: `Para esquivar o aguantar: ${p.contra}. ${dado} Si te sale, ${p.danio === "0" ? "no te pasa nada" : p.siPasa === "nada" ? "no recibís daño" : "recibís la mitad del daño"}.`,
    };
  if (p.tipo === "concentracion")
    return {
      boton: "Tirar para no perder el conjuro",
      explica: `Te lastimaron mientras sostenías ${p.conjuro}. ${dado} Si no te sale, el conjuro se corta.`,
    };
  return { boton: `Tirar ${p.nombre}`, explica: `${dado} Cuanto más alto, mejor.` };
}

/** Descansar (o un ritual) no se puede en pleno combate. */
export async function sinCombate(c: Contexto, que = "descansar") {
  const [co] = await c.tx`select 1 from combate where campania_id = ${c.campaniaId} and estado = 'activo'`;
  if (co) throw new ErrorHerramienta(`No se puede ${que} en pleno combate: terminalo primero.`);
}

/** Un agregado que el jugador puede sumar a su tirada. */
export interface Extra {
  id: string;
  texto: string;
  dados: string;
  /** El rasgo con usos que gasta. */
  recurso?: string;
  /** Lo que cambia fijo al ataque y a su daño. */
  ajuste?: { bono: number; danio: number };
}

export type { Efectos } from "@/modulos/reglas";

/** Clase, subclase, nivel y atributos de una fila de `personaje`, para las reglas de los rasgos. */
export const quienDe = (p: Record<string, unknown>): Quien => ({
  clase: p.clase as string,
  subclase: (p.subclase as string | null) ?? null,
  nivel: p.nivel as number,
  otras_clases: p.otras_clases as OtraClase[],
  rasgos: (p.rasgos as string[] | null) ?? [],
  atributos: Object.fromEntries(ATRIBUTOS.map((a) => [a, p[a]])) as Record<Atributo, number>,
});

export const efectosDe = (p: Record<string, unknown>) => (p.efectos ?? {}) as Efectos;

export async function guardarEfectos(c: Contexto, id: string, e: Efectos) {
  await c.tx`update personaje set efectos = ${c.tx.json(e as never)} where id = ${id}`;
}

/** Las condiciones que valen para un personaje (una fila de `personaje`): las suyas y la de estar a 0 PV. */
export const condicionesDePj = (p: Record<string, unknown>) =>
  condicionesEfectivas(p.condiciones as string[], vidaDe(p as never));

export { modoDeSigilo, modoPorRasgos };

/** Conjurador de guerra: ventaja para no perder la concentración. */
export const modoDeConcentracion = (p: Record<string, unknown>): Modo =>
  tieneDote(p as never, "Conjurador de guerra") ? "ventaja" : "normal";

/** Paralizado, petrificado, aturdido o inconsciente: falla sola esa salvación. Devuelve por qué, o null. */
export function fallaSola(p: Record<string, unknown>, atributo: Atributo): string | null {
  const c = condicionesDePj(p);
  if (!fallaSalvacionAutomatica(c, atributo)) return null;
  return c.filter((x) => ["paralizado", "petrificado", "aturdido", "inconsciente"].includes(x)).join(", ");
}

/** Lo que el jugador puede sumar a una tirada pendiente: los del daño y el dado de inspiración bárdica. */
export function extrasDeTirada(p: Record<string, unknown>, pedido: Pedido): Extra[] {
  const { inspiracion_bardica: d, inspiracion_valor } = efectosDe(p);
  const conD20 = "modo" in pedido;
  // La del Colegio del Valor sirve también para el daño.
  const bardica =
    d && (conD20 || (inspiracion_valor && pedido.tipo === "danio"))
      ? [{ id: "inspiracion_bardica", texto: `Inspiración bárdica (+1d${d})`, dados: `1d${d}` }]
      : [];
  const suerte = conD20 && recursosDe(quienDe(p), (p.recursos ?? {}) as Record<string, number>).suerte;
  return [
    ...(pedido.tipo === "reaccion" ? pedido.opciones : "extras" in pedido ? (pedido.extras ?? []) : []),
    ...bardica,
    ...(suerte && suerte.usados < suerte.max!
      ? [
          {
            id: "suerte",
            texto: `Punto de suerte: un d20 más y vale el mejor (te quedan ${suerte.max! - suerte.usados})`,
            dados: "0",
            recurso: "suerte",
          },
        ]
      : []),
  ];
}

const RESISTE_EN_FURIA: TipoDanio[] = ["contundente", "perforante", "cortante"];

/**
 * Le hace daño a un personaje (una fila de `personaje`, bloqueada): en furia resiste el daño físico, en forma
 * salvaje lo recibe primero la bestia (si cae, vuelve a su forma con lo que sobra), y después revisa la
 * concentración. Si queda inconsciente, se le corta la furia.
 */
export async function daniarPersonaje(
  c: Contexto,
  p: Record<string, unknown>,
  danio: number,
  tipo: string,
  critico = false,
  /** Otras resistencias del momento (el fuego bajo el agua). */
  resiste: TipoDanio[] = [],
  /** El mismo golpe trae más daño, de otro tipo. */
  mas: { danio: number; tipo: string } | null = null,
) {
  const ef = { ...efectosDe(p) };
  // Petrificado resiste todo; la furia, el daño físico; y lo de su raza. Aunque se junten, es una sola mitad.
  const ajustado = (n: number, t: string) =>
    esTipoDanio(t)
      ? ajustarDanio(n, t, {
          condiciones: condicionesDePj(p),
          resistencias: [
            ...resiste,
            ...(ef.furia ? RESISTE_EN_FURIA : []),
            ...resistenciasDeSubclase(p as never, !!ef.furia),
            ...resistenciasDeRaza({ raza: (p.raza as string) ?? "", rasgos: p.rasgos as string[] | null }),
          ],
        })
      : n;
  let recibe = ajustado(danio, tipo) + (mas ? ajustado(mas.danio, mas.tipo) : 0);
  // Guardián arcano (Abjuración): la barrera recibe el daño primero.
  if (ef.guardian && ef.guardian.pv > 0 && recibe > 0) {
    const frena = Math.min(ef.guardian.pv, recibe);
    ef.guardian = { ...ef.guardian, pv: ef.guardian.pv - frena };
    recibe -= frena;
  }
  let resto = recibe;
  let volvio: string | null = null;
  if (ef.forma && resto > 0) {
    const absorbe = Math.min(ef.forma.pv, resto);
    resto -= absorbe;
    if (ef.forma.pv - absorbe > 0) ef.forma = { ...ef.forma, pv: ef.forma.pv - absorbe };
    else {
      volvio = ef.forma.nombre;
      delete ef.forma;
    }
  }
  const antes = vidaDe(p as never);
  let v = resto > 0 ? aplicarDanio(antes, resto, { modo: p.modo_muerte as ModoMuerte, critico }) : antes;
  // Resistencia implacable del semiorco: una vez por descanso largo, en vez de caer queda con 1 PV.
  const aguanta =
    antes.estado === "consciente" &&
    v.estado === "inconsciente" &&
    !ef.implacable &&
    esSemiorco((p.raza as string) ?? "");
  if (aguanta) {
    v = { ...v, pv: 1, estado: "consciente" };
    ef.implacable = true;
    await c.tx`insert into evento (campania_id, tipo, actor, datos) values (${c.campaniaId}, 'rasgo',
      ${p.id as string}, ${c.tx.json({ texto: `${p.nombre} se niega a caer: queda con 1 PV (Resistencia implacable)` })})`;
  }
  // Centinela imperecedero (paladín de los Ancestros 15): lo mismo, una vez por descanso largo.
  const centinela = recursosDe(
    quienDe(p),
    (p.recursos ?? {}) as Record<string, number>,
  ).centinela_imperecedero;
  if (antes.estado === "consciente" && v.estado === "inconsciente" && centinela && !centinela.usados) {
    v = { ...v, pv: 1, estado: "consciente" };
    await c.tx`update personaje set recursos = recursos || '{"centinela_imperecedero": 1}' where id = ${p.id as string}`;
    await c.tx`insert into evento (campania_id, tipo, actor, datos) values (${c.campaniaId}, 'rasgo',
      ${p.id as string}, ${c.tx.json({ texto: `${p.nombre} no cae: queda con 1 PV (Centinela imperecedero)` })})`;
  }
  let condiciones = p.condiciones as string[];
  // Al que un conjuro durmió, un golpe lo despierta. El que cae a 0 PV queda tirado en el piso.
  if (recibe > 0) condiciones = condiciones.filter((x) => x !== "inconsciente");
  if (condiciones.length !== (p.condiciones as string[]).length || (v.pv === 0 && antes.pv > 0))
    condiciones = [...new Set([...condiciones, "derribado"])];
  if (condiciones !== p.condiciones)
    await c.tx`update personaje set condiciones = ${condiciones} where id = ${p.id as string}`;
  if (resto > 0) await guardarVida(c, p.id as string, v);
  if (v.estado !== "consciente") {
    delete ef.furia;
    if (p.concentracion && ef.conjuros)
      ef.conjuros = ef.conjuros.filter((x) => !(x.concentracion && x.de === p.id));
    if (ef.montura) ef.montura = { ...ef.montura, montado: false };
  }
  if (JSON.stringify(ef) !== JSON.stringify(efectosDe(p))) await guardarEfectos(c, p.id as string, ef);
  await revisarConcentracion(c, p, recibe, v);
  return { vida: v, danio: recibe, forma: ef.forma ?? null, volvio, efectos: ef, condiciones };
}

/** Le baja los PV a su montura; si cae, la pierde (también de lo que lleva). */
export async function daniarMontura(c: Contexto, personajeId: string, efectos: Efectos, danio: number) {
  const m = efectos.montura!;
  const pv = Math.max(0, m.pv - danio);
  const ef = { ...efectos };
  if (pv > 0) ef.montura = { ...m, pv };
  else delete ef.montura;
  await guardarEfectos(c, personajeId, ef);
  if (pv === 0 && m.de) {
    const [inv] = await c.tx`select i.objeto_id from inventario i join objeto o on o.id = i.objeto_id
      where i.personaje_id = ${personajeId} and o.nombre = ${m.de}`;
    if (inv) await sacarDeInventario(c.tx, personajeId, inv.objeto_id);
    else
      await c.tx`update personaje set equipo = equipo[:array_position(equipo, ${m.de}) - 1]
        || equipo[array_position(equipo, ${m.de}) + 1:] where id = ${personajeId} and ${m.de} = any(equipo)`;
  }
  return { nombre: m.nombre, pv, pvMax: m.pvMax, efectos: ef };
}

/**
 * Recibió daño: si sostenía un conjuro, a 0 PV lo pierde y si no, le pide la salvación de Constitución
 * (CD 10 o la mitad del daño, lo que sea más). `p` es la fila del personaje antes del daño.
 */
export async function revisarConcentracion(c: Contexto, p: Record<string, unknown>, danio: number, v: Vida) {
  const conjuro = p.concentracion as string | null;
  if (!conjuro || danio <= 0) return;
  if (v.estado !== "consciente") {
    await c.tx`update personaje set concentracion = null where id = ${p.id as string}`;
    await c.tx`insert into evento (campania_id, tipo, actor, datos) values (${c.campaniaId}, 'concentracion',
      ${p.id as string}, ${c.tx.json({ texto: `${p.nombre} cae y pierde la concentración en ${conjuro}` })})`;
    return;
  }
  // Conjuración concentrada (Conjuración 10): el daño no le corta una conjuración.
  if (
    tieneSubclase(p as never, "mago", "Escuela de Conjuración", 10) &&
    buscarConjuro(conjuro)?.escuela === "conjuración"
  )
    return;
  const { bono } = await bonoDe(c, p, { tipo: "salvacion", atributo: "con" });
  await pedirTirada(c, p.id as string, {
    tipo: "concentracion",
    conjuro,
    bono,
    cd: Math.max(10, Math.floor(danio / 2)),
    modo: modoPorRasgos(p, "con", modoDeConcentracion(p), true),
  });
}

/**
 * Fuera de combate, el que cayó también se juega la vida: después de cada turno del DM le aparece el botón, así los
 * demás tienen tiempo de atenderlo entre una tirada y la otra.
 */
export async function pedirSalvacionesDeMuerte(c: Contexto) {
  const caidos =
    await c.tx`select p.*, ca.modo_muerte from personaje p join campania ca on ca.id = p.campania_id
    where p.campania_id = ${c.campaniaId} and p.estado = 'inconsciente'
      and not exists (select 1 from combate co where co.campania_id = p.campania_id and co.estado = 'activo')
      and not exists (select 1 from tirada t where t.personaje_id = p.id and t.tipo = 'muerte'
        and t.estado in ('pendiente', 'espera'))
    for update of p`;
  for (const p of caidos)
    if (!estaEstable(vidaDe(p as never)))
      await pedirTirada(c, p.id, {
        tipo: "muerte",
        bono: 0,
        modo: p.agotamiento >= 3 ? "desventaja" : "normal",
        suave: p.modo_muerte === "suave",
      });
}

export async function guardarVida(c: Contexto, id: string, v: Vida) {
  await c.tx`update personaje set pv_actual = ${v.pv}, pv_temp = ${v.pvTemp}, estado = ${v.estado},
    exitos_muerte = ${v.exitos}, fallos_muerte = ${v.fallos}, version = version + 1, updated_at = now()
    where id = ${id}`;
  // Lo curaron o lo estabilizaron antes de que tirara: ya no hace falta.
  if (v.estado !== "inconsciente" || estaEstable(v))
    await c.tx`update tirada set estado = 'cancelada', updated_at = now()
      where personaje_id = ${id} and estado = 'pendiente' and tipo = 'muerte'`;
}

export const TIPOS_OBJETO = ["arma", "armadura", "equipo", "consumible", "magico", "tesoro"] as const;

/**
 * El objeto con ese nombre: del catálogo si está, o propio de la campaña (se crea la primera vez).
 * `extra` completa los datos de uno nuevo (el precio). Si es un objeto mágico de la tabla del botín, trae su tipo,
 * rareza, precio y efectos, aunque lo dé el DM a mano: así la capa de protección suma a la CA igual.
 */
export async function objetoDeCampania(
  tx: TransactionSql,
  campaniaId: string,
  nombre: string,
  tipo: (typeof TIPOS_OBJETO)[number],
  extra: { precio_pc?: number; rareza?: string; datos?: Record<string, unknown> } = {},
) {
  const slug = normalizar(nombre)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (!slug) throw new ErrorHerramienta(`Nombre de objeto inválido: "${nombre}"`);
  const magico = buscarObjetoMagico(nombre);
  const datos = magico ? datosDeMagico(magico) : (extra.datos ?? {});
  // Uno que ya existía sin efectos (una poción dada antes como objeto común) los recibe ahora.
  await tx`insert into objeto (campania_id, slug, nombre, tipo, precio_pc, rareza, datos)
    values (${campaniaId}, ${slug}, ${magico?.nombre ?? nombre}, ${magico?.tipo ?? tipo},
      ${extra.precio_pc ?? (magico ? PRECIO_RAREZA[magico.rareza] * 100 : null)}, ${magico?.rareza ?? extra.rareza ?? null},
      ${tx.json(datos as never)})
    on conflict (coalesce(campania_id, '00000000-0000-0000-0000-000000000000'::uuid), slug)
    do update set datos = excluded.datos, rareza = excluded.rareza
      where objeto.datos = '{}'::jsonb and excluded.datos <> '{}'::jsonb`;
  const [o] = await tx<{ id: string; nombre: string }[]>`select id, nombre from objeto where slug = ${slug}
    and (campania_id = ${campaniaId} or campania_id is null) order by campania_id nulls first limit 1`;
  return o!;
}

/** Si lleva algo cuyo nombre (en su equipo o en lo que recibió jugando) coincide con `patron`. */
export async function lleva(c: Contexto, p: Record<string, unknown>, patron: RegExp) {
  const inv = await c.tx`select o.nombre from inventario i join objeto o on o.id = i.objeto_id
    where i.personaje_id = ${p.id as string}`;
  return [...(p.equipo as string[]), ...inv.map((f) => f.nombre as string)].some((x) =>
    patron.test(normalizar(x)),
  );
}

/**
 * Gasta uno de eso: de su equipo (o del paquete que lo trae) y, si no, de lo que recibió jugando. Devuelve cuántos
 * le quedan en total, o null si no tiene.
 */
export async function gastarUnidad(c: Contexto, p: Record<string, unknown>, m: Municion) {
  const inv = (
    await c.tx`select i.objeto_id, i.cantidad, o.nombre from inventario i join objeto o on o.id = i.objeto_id
      where i.personaje_id = ${p.id as string}`
  ).flatMap((f) => {
    const n = municionEn([f.nombre], m)?.total;
    return n
      ? [{ id: f.objeto_id as string, cantidad: f.cantidad as number, nombre: f.nombre as string, n }]
      : [];
  });
  const enInventario = inv.reduce((s, x) => s + x.n * x.cantidad, 0);
  let r = gastarUno(p.equipo as string[], m);
  if (r) r.quedan += enInventario;
  else if (inv[0]) {
    // Abre el que recibió: si trae varios usos, lo que sobra pasa a su equipo.
    await sacarDeInventario(c.tx, p.id as string, inv[0].id);
    const equipo = [...(p.equipo as string[])];
    r = {
      equipo: inv[0].n > 1 ? [...equipo, ...gastarUno([inv[0].nombre], m)!.equipo] : equipo,
      quedan: enInventario - 1,
    };
  }
  if (!r) return null;
  p.equipo = r.equipo;
  await c.tx`update personaje set equipo = ${r.equipo} where id = ${p.id as string}`;
  return r.quedan;
}

/** Prende esa luz: la que tenía a medio gastar o una nueva. Devuelve cuántas le quedan (null si no gasta). */
export async function encender(c: Contexto, p: Record<string, unknown>, fuente: FuenteDeLuz) {
  const ef = { ...efectosDe(p) };
  const aMedias = (ef.queda_luz?.[fuente] ?? 0) > 0;
  let quedan: number | null = null;
  if (fuente === "luz") {
    if (!(p.conjuros as string[]).some((x) => /^(luz|light)\b/.test(normalizar(x))))
      throw new ErrorHerramienta(`${p.nombre} no sabe el truco Luz.`);
  } else {
    if (fuente === "linterna" && !(await lleva(c, p, /linterna|lantern|paquete de ladr/)))
      throw new ErrorHerramienta(`${p.nombre} no tiene una linterna en su hoja.`);
    if (!aMedias) {
      const [m, que] =
        fuente === "linterna"
          ? [ACEITE, "aceite para la linterna"]
          : fuente === "antorcha"
            ? [ANTORCHAS, "antorchas"]
            : [VELAS, "velas"];
      quedan = await gastarUnidad(c, p, m as Municion);
      if (quedan === null) throw new ErrorHerramienta(`${p.nombre} no tiene ${que as string} en su hoja.`);
    }
  }
  ef.luz = fuente;
  if (!aMedias || fuente === "luz") ef.queda_luz = { ...ef.queda_luz, [fuente]: HORAS_DE_LUZ[fuente] };
  await guardarEfectos(c, p.id as string, ef);
  p.efectos = ef;
  return quedan;
}

/** Pasan esas horas: lo que llevaban encendido se consume, y se apaga si no le quedaba tanto. */
export async function seGastanLasLuces(c: Contexto, horas: number) {
  const pjs = await c.tx`select id, nombre, efectos from personaje
    where campania_id = ${c.campaniaId} and efectos ? 'luz' for update`;
  const apagadas: string[] = [];
  for (const p of pjs) {
    const ef = { ...efectosDe(p) };
    const luz = ef.luz!;
    const queda = (ef.queda_luz?.[luz] ?? HORAS_DE_LUZ[luz]) - horas;
    ef.queda_luz = { ...ef.queda_luz, [luz]: Math.max(0, queda) };
    if (queda <= 0) {
      delete ef.luz;
      apagadas.push(`${p.nombre}: se apagó ${FUENTES_DE_LUZ[luz].nombre}`);
    }
    await guardarEfectos(c, p.id, ef);
  }
  if (apagadas.length)
    await c.tx`insert into evento (campania_id, tipo, actor, datos) values (${c.campaniaId}, 'luz', 'dm',
      ${c.tx.json({ texto: apagadas.join(" · ") })})`;
  return apagadas;
}

/** Busca (y gasta, si el conjuro lo consume) el material con precio que pide. Si no lo tiene, el conjuro no sale. */
export async function usarComponente(c: Contexto, p: Record<string, unknown>, conjuro: string) {
  const k = componenteDe(conjuro);
  if (!k) return null;
  const inv = await c.tx`select i.objeto_id, o.nombre, o.precio_pc from inventario i
    join objeto o on o.id = i.objeto_id where i.personaje_id = ${p.id as string} order by o.precio_pc nulls first`;
  const deInv = inv.find((f) =>
    sirveDeComponente(k, f.nombre, valorEn(f.nombre) ?? (f.precio_pc === null ? null : f.precio_pc / 100)),
  );
  const equipo = p.equipo as string[];
  const i = equipo.findIndex((x) => sirveDeComponente(k, x));
  if (!deInv && i < 0)
    throw new ErrorHerramienta(
      `${conjuro} pide ${k.que} por valor de ${k.po} po${k.seGasta ? ", que se gasta al lanzarlo" : ""}, y ${p.nombre} no lo lleva: no gastó nada. ` +
        `Decíselo; lo puede comprar en una tienda (abrir_tienda) o encontrar (dar_objeto, con el valor en el nombre: "… (${k.po} po)").`,
    );
  const nombre = (deInv?.nombre as string | undefined) ?? equipo[i]!;
  if (k.seGasta && deInv) await sacarDeInventario(c.tx, p.id as string, deInv.objeto_id);
  else if (k.seGasta) {
    // "2 diamantes (300 po)": queda uno menos.
    const n = Number(/^(\d+) /.exec(nombre)?.[1] ?? 1);
    p.equipo = n > 1 ? equipo.with(i, nombre.replace(/^\d+/, `${n - 1}`)) : equipo.filter((_, j) => j !== i);
    await c.tx`update personaje set equipo = ${p.equipo as string[]} where id = ${p.id as string}`;
  }
  return k.seGasta ? `gastó ${nombre}` : `usó ${nombre} (no se gasta)`;
}

/** Saca una unidad del inventario (y la fila, si era la última). */
export async function sacarDeInventario(tx: TransactionSql, personajeId: string, objetoId: string) {
  await anotarPuesto(tx, personajeId);
  await tx`delete from inventario where personaje_id = ${personajeId} and objeto_id = ${objetoId} and cantidad <= 1`;
  await tx`update inventario set cantidad = cantidad - 1 where personaje_id = ${personajeId} and objeto_id = ${objetoId}`;
  await ajustarCa(tx, personajeId);
}

/** Suma cantidad de un objeto al inventario del personaje. Devuelve cuántos tiene ahora. */
export async function ponerEnInventario(
  tx: TransactionSql,
  personajeId: string,
  objetoId: string,
  cantidad: number,
) {
  // Un objeto mágico puede cambiarle un atributo: la CA se vuelve a calcular.
  await anotarPuesto(tx, personajeId);
  const [inv] = await tx`insert into inventario (personaje_id, objeto_id, cantidad)
    values (${personajeId}, ${objetoId}, ${cantidad})
    on conflict (personaje_id, objeto_id) do update set cantidad = inventario.cantidad + excluded.cantidad
    returning cantidad`;
  await ajustarCa(tx, personajeId);
  return inv!.cantidad as number;
}

export const monedasDe = (p: Record<string, unknown>): Monedas => ({
  cobre: Number(p.mo_cobre),
  plata: Number(p.mo_plata),
  electro: Number(p.mo_electro),
  oro: Number(p.mo_oro),
  platino: Number(p.mo_platino),
});

export async function guardarMonedas(tx: TransactionSql, personajeId: string, m: Monedas) {
  await tx`update personaje set mo_cobre = ${m.cobre}, mo_plata = ${m.plata}, mo_electro = ${m.electro},
    mo_oro = ${m.oro}, mo_platino = ${m.platino}, version = version + 1 where id = ${personajeId}`;
}
