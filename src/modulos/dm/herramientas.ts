import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { db } from "@/modulos/db";
import { HERRAMIENTAS_COMBATE } from "./combate";
import {
  dados,
  ErrorHerramienta,
  guardarVida,
  herramienta,
  nombrePersonaje,
  normalizar,
  personaje,
  vidaDe,
  type Resultado,
} from "./herramienta";
import { bonoDeTirada, fichaDesdeFila, type Tirable } from "@/modulos/personajes";
import {
  aplicarDanio,
  ATRIBUTOS,
  curar,
  ErrorReglas,
  esAtributo,
  esHabilidad,
  HABILIDADES,
  rngDelSistema,
  TIPOS_DANIO,
  tirar,
  tirarD20,
  type Atributo,
  type ModoMuerte,
  type Rng,
} from "@/modulos/reglas";

// La tirada en el formato que entiende la IA: habilidad ("sigilo"), atributo ("fue") o salvación ("salvacion_des").
const TIRABLES = [...Object.keys(HABILIDADES), ...ATRIBUTOS, ...ATRIBUTOS.map((a) => `salvacion_${a}`)];
function tirable(s: string): Tirable {
  if (esHabilidad(s)) return { tipo: "habilidad", habilidad: s };
  if (s.startsWith("salvacion_")) return { tipo: "salvacion", atributo: s.slice(10) as Atributo };
  if (esAtributo(s)) return { tipo: "atributo", atributo: s };
  throw new ErrorHerramienta(`Tirada desconocida: ${s}`);
}

const HERRAMIENTAS = [
  herramienta(
    "tirar_dados",
    "Tira dados para algo que no es de un personaje jugador: ataques y daño de monstruos, tablas, azar. Devuelve el total; narrá a partir de ese número.",
    z.object({ expresion: dados, motivo: z.string().min(1).max(200).describe("Para qué es la tirada") }),
    async (c, e) => {
      const t = tirar(e.expresion, c.rng);
      return { motivo: e.motivo, expresion: e.expresion, dados: t.dados.map((d) => d.valor), total: t.total };
    },
  ),
  herramienta(
    "pedir_tirada",
    "Un personaje jugador intenta algo con resultado incierto: tira una prueba de habilidad, de atributo o una salvación con su bono de la hoja contra una CD. Devuelve si tuvo éxito.",
    z.object({
      personaje: nombrePersonaje,
      tirada: z
        .enum(TIRABLES as [string, ...string[]])
        .describe("Habilidad (ej. 'percepcion'), atributo (ej. 'fue') o salvación (ej. 'salvacion_des')"),
      cd: z.number().int().min(1).max(30).describe("Dificultad: 10 fácil, 15 media, 20 difícil"),
      modo: z.enum(["normal", "ventaja", "desventaja"]).default("normal"),
    }),
    // shortcut: la tira el servidor en el acto; que el jugador toque su botón cuando exista el panel de juego (1d.1).
    async (c, e) => {
      const p = await personaje(c, e.personaje);
      const atributos = Object.fromEntries(ATRIBUTOS.map((a) => [a, p[a]])) as Record<Atributo, number>;
      const { nombre, bono } = bonoDeTirada(
        fichaDesdeFila(p.nivel, atributos, p.competencias),
        tirable(e.tirada),
      );
      const t = tirarD20(bono, e.modo, c.rng);
      return {
        personaje: p.nombre,
        tirada: nombre,
        bono,
        d20: t.d20,
        total: t.total,
        cd: e.cd,
        exito: t.total >= e.cd,
      };
    },
  ),
  herramienta(
    "aplicar_danio",
    "Le hace daño a un personaje jugador. Pasá los dados del daño; el servidor los tira y descuenta los PV (primero los temporales).",
    z.object({
      personaje: nombrePersonaje,
      dados,
      tipo: z.enum(TIPOS_DANIO),
      critico: z.boolean().default(false).describe("Golpe crítico: se duplican los dados"),
    }),
    async (c, e) => {
      const p = await personaje(c, e.personaje);
      const t = tirar(e.dados, c.rng, { critico: e.critico });
      const danio = Math.max(0, t.total);
      const v = aplicarDanio(vidaDe(p), danio, { modo: p.modo_muerte as ModoMuerte, critico: e.critico });
      await guardarVida(c, p.id, v);
      return { personaje: p.nombre, danio, tipo: e.tipo, pv: v.pv, pvMax: v.pvMax, estado: v.estado };
    },
  ),
  herramienta(
    "curar",
    "Cura a un personaje jugador (poción, conjuro, descanso). Pasá los dados de la curación; a 0 PV lo despierta.",
    z.object({ personaje: nombrePersonaje, dados }),
    async (c, e) => {
      const p = await personaje(c, e.personaje);
      const curado = Math.max(0, tirar(e.dados, c.rng).total);
      const v = curar(vidaDe(p), curado);
      await guardarVida(c, p.id, v);
      return { personaje: p.nombre, curado, pv: v.pv, pvMax: v.pvMax, estado: v.estado };
    },
  ),
  herramienta(
    "dar_objeto",
    "Pone un objeto en el inventario de un personaje jugador (botín, regalo, compra).",
    z.object({
      personaje: nombrePersonaje,
      objeto: z.string().min(1).max(80).describe("Nombre del objeto, por ejemplo 'Poción de curación'"),
      tipo: z.enum(["arma", "armadura", "equipo", "consumible", "magico", "tesoro"]),
      cantidad: z.number().int().min(1).max(99).default(1),
    }),
    async (c, e) => {
      const p = await personaje(c, e.personaje);
      const slug = normalizar(e.objeto)
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      if (!slug) throw new ErrorHerramienta(`Nombre de objeto inválido: "${e.objeto}"`);
      // Si no está en el catálogo, queda como objeto propio de la campaña.
      await c.tx`insert into objeto (campania_id, slug, nombre, tipo) values (${c.campaniaId}, ${slug}, ${e.objeto}, ${e.tipo})
        on conflict (coalesce(campania_id, '00000000-0000-0000-0000-000000000000'::uuid), slug) do nothing`;
      const [o] = await c.tx`select id, nombre from objeto where slug = ${slug}
        and (campania_id = ${c.campaniaId} or campania_id is null) order by campania_id nulls first limit 1`;
      const [inv] =
        await c.tx`insert into inventario (personaje_id, objeto_id, cantidad) values (${p.id}, ${o!.id}, ${e.cantidad})
        on conflict (personaje_id, objeto_id) do update set cantidad = inventario.cantidad + excluded.cantidad
        returning cantidad`;
      return { personaje: p.nombre, objeto: o!.nombre, recibio: e.cantidad, tiene: inv!.cantidad };
    },
  ),
  herramienta(
    "registrar_hecho",
    "Anota algo que pasó y conviene recordar en sesiones futuras: una promesa, un enemigo nuevo, un secreto descubierto.",
    z.object({
      texto: z.string().min(1).max(500),
      importancia: z
        .number()
        .int()
        .min(1)
        .max(3)
        .default(1)
        .describe("1 detalle, 2 importante, 3 clave para la historia"),
    }),
    async (c, e) => {
      await c.tx`insert into hecho (campania_id, texto, importancia) values (${c.campaniaId}, ${e.texto}, ${e.importancia})`;
      return { anotado: true };
    },
  ),

  herramienta(
    "fijar_mision",
    "Cambia la misión principal que ven los jugadores en la mesa. La anterior queda como completada o fallida.",
    z.object({
      titulo: z
        .string()
        .min(1)
        .max(120)
        .describe("lo que el grupo tiene que lograr, por ejemplo 'Encontrar al farero'"),
      descripcion: z.string().max(500).optional().describe("una o dos frases con lo que saben hasta ahora"),
      anterior: z.enum(["completada", "fallida"]).default("completada"),
    }),
    async (c, e) => {
      await c.tx`update mision set estado = ${e.anterior}, updated_at = now()
        where campania_id = ${c.campaniaId} and tipo = 'principal' and estado = 'activa'`;
      await c.tx`insert into mision (campania_id, titulo, descripcion, tipo)
        values (${c.campaniaId}, ${e.titulo}, ${e.descripcion ?? null}, 'principal')`;
      return { mision: e.titulo };
    },
  ),

  herramienta(
    "cambiar_escena",
    "Cierra la escena actual y abre otra. Usala cuando el grupo se va a otro lugar o pasa bastante tiempo; la escena que se cierra queda resumida en tu memoria.",
    z.object({
      titulo: z
        .string()
        .min(1)
        .max(120)
        .describe("título corto de la escena nueva, por ejemplo 'El faro de noche'"),
    }),
    async (c, e) => {
      // shortcut: una sola sesión de juego por campaña; cuando existan inicio y cierre de partida, una por noche.
      await c.tx`insert into sesion (campania_id, numero) values (${c.campaniaId}, 1)
        on conflict (campania_id, numero) do nothing`;
      const [s] = await c.tx`select s.id, coalesce(max(e.orden), 0)::int as ultima from sesion s
        left join escena e on e.sesion_id = s.id
        where s.campania_id = ${c.campaniaId} and s.numero = 1 group by s.id`;
      let ultima: number = s!.ultima;
      if (ultima === 0) {
        // Lo jugado antes de la primera escena pasa a ser la escena 1, para que se resuma como las demás.
        const [primera] = await c.tx`insert into escena (sesion_id, orden, titulo)
          values (${s!.id}, 1, 'El comienzo') returning id`;
        await c.tx`update mensaje set escena_id = ${primera!.id}
          where campania_id = ${c.campaniaId} and escena_id is null`;
        ultima = 1;
      }
      await c.tx`insert into escena (sesion_id, orden, titulo) values (${s!.id}, ${ultima + 1}, ${e.titulo})`;
      return { escena: ultima + 1, titulo: e.titulo };
    },
  ),
  ...HERRAMIENTAS_COMBATE,
];

/** Las definiciones que se le pasan a Claude en `tools`. Orden fijo, para no romper la caché del prompt. */
export const definicionesHerramientas: Anthropic.Tool[] = HERRAMIENTAS.map((h) => h.definicion);
const POR_NOMBRE = new Map(HERRAMIENTAS.map((h) => [h.definicion.name, h]));

const fallo = (uso: Anthropic.ToolUseBlock, mensaje: string): Anthropic.ToolResultBlockParam => ({
  type: "tool_result",
  tool_use_id: uso.id,
  content: mensaje,
  is_error: true,
});

/**
 * Ejecuta un pedido de herramienta de la IA en una transacción, junto con su evento en el registro.
 * Un reintento con el mismo tool_use_id devuelve el resultado guardado sin volver a aplicar nada.
 * Lo que la IA puede corregir (entrada inválida, nombre inexistente, dados mal escritos) vuelve como error.
 */
export async function ejecutarHerramienta(
  campaniaId: string,
  uso: Anthropic.ToolUseBlock,
  rng: Rng = rngDelSistema,
): Promise<Anthropic.ToolResultBlockParam> {
  const h = POR_NOMBRE.get(uso.name);
  if (!h) return fallo(uso, `No existe la herramienta "${uso.name}".`);
  const entrada = h.esquema.safeParse(uso.input);
  if (!entrada.success) return fallo(uso, `Entrada inválida:\n${z.prettifyError(entrada.error)}`);
  try {
    const resultado = await db().begin(async (tx) => {
      const [previo] =
        await tx`select datos from evento where campania_id = ${campaniaId} and tool_use_id = ${uso.id}`;
      if (previo) return previo.datos.resultado as Resultado;
      const r = await h.ejecutar({ tx, campaniaId, rng }, entrada.data);
      await tx`insert into evento (campania_id, tipo, actor, tool_use_id, datos)
        values (${campaniaId}, ${uso.name}, 'dm', ${uso.id}, ${tx.json({ entrada: entrada.data, resultado: r } as never)})`;
      return r;
    });
    return { type: "tool_result", tool_use_id: uso.id, content: JSON.stringify(resultado) };
  } catch (e) {
    if (e instanceof ErrorHerramienta || e instanceof ErrorReglas) return fallo(uso, e.message);
    throw e;
  }
}
