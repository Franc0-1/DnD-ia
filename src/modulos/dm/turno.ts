import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { db } from "@/modulos/db";
import type { Llm } from "@/modulos/ia";
import { rngDelSistema, type Rng } from "@/modulos/reglas";
import { armarContexto, mensajesParaClaude } from "./contexto";
import { pedirSalvacionesDeMuerte } from "./herramienta";
import { definicionesHerramientas, ejecutarHerramienta } from "./herramientas";
import { registrarUso, usoDeLaSesion } from "./uso";

export const MAX_RONDAS = 8;

/** Otro proceso dio este turno por perdido (sin latido): este deja de escribir y no publica nada. */
export class TurnoPerdido extends Error {
  constructor(turnoId: string) {
    super(`El turno ${turnoId} se dio por perdido mientras corría.`);
  }
}
const MAX_CONTENIDO = 8000;
const AVISO_RONDAS = "El DM pensó demasiado este turno y se cortó acá. Sigan jugando y retoma en el próximo.";

const AVISO_NEGATIVA = "El DM no quiso narrar eso. Prueben con otra acción.";
const AVISO_TOPE =
  "Se usó todo el presupuesto de IA de esta sesión. El DM vuelve en unas horas, o quien creó la sala puede subir el tope.";
// Una narración son pocos párrafos; el tope acota cuánto puede tardar una ronda (y el latido).
const MAX_TOKENS_RONDA = 4000;
const CADA_MS = 400;

/** El texto que el DM fue diciendo en el turno, en todas las rondas. */
const textoDelTurno = (mensajes: Anthropic.MessageParam[]) =>
  mensajes
    .filter((m) => m.role === "assistant")
    .flatMap((m) =>
      typeof m.content === "string"
        ? [m.content]
        : m.content.flatMap((b) => (b.type === "text" ? [b.text] : [])),
    )
    .map((t) => t.trim())
    .filter(Boolean)
    .join("\n\n");

const usosDeHerramienta = (m: Anthropic.MessageParam | undefined) =>
  m?.role === "assistant" && Array.isArray(m.content)
    ? m.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use")
    : [];

/**
 * Corre un turno del DM hasta que narra o llega a MAX_RONDAS llamadas a la IA.
 * Guarda la conversación en `turno.mensajes_ia` después de cada paso: si el proceso se cae,
 * volver a llamar retoma desde ahí, y las herramientas ya aplicadas no se repiten (idempotencia por tool_use_id).
 * Devuelve el texto que se publicó para la mesa.
 */
export async function correrTurno(llm: Llm, turnoId: string, rng: Rng = rngDelSistema): Promise<string> {
  const sql = db();
  const [t] = await sql<
    { campania_id: string; estado: string; rondas: number; mensajes_ia: Anthropic.MessageParam[] }[]
  >`select campania_id, estado, rondas, mensajes_ia from turno where id = ${turnoId}`;
  if (!t) throw new Error(`No existe el turno ${turnoId}.`);
  if (t.estado !== "en_curso") throw new Error(`El turno ${turnoId} ya está ${t.estado}.`);
  const mensajes = t.mensajes_ia;
  let rondas = t.rondas;
  // Un turno toma solo mensajes públicos o solo los secretos de un jugador (procesarMesa). Si son secretos,
  // la respuesta es solo para él: no se transmite en vivo, y el mensaje final y los eventos quedan para él.
  const destinos = await sql<
    { destinatario_id: string | null }[]
  >`select distinct destinatario_id from mensaje
    where turno_id = ${turnoId} and autor_tipo = 'jugador'`;
  const privadoPara = destinos.length === 1 ? destinos[0]!.destinatario_id : null;
  // Se arma una vez por turno: el estado queda fijo entre rondas y la caché cubre también las rondas anteriores.
  const ctx = await armarContexto(llm, t.campania_id);
  // Cada paso guardado también es el latido del turno.
  const guardar = async () => {
    const r = await sql`update turno set mensajes_ia = ${sql.json(mensajes as never)}, rondas = ${rondas},
      updated_at = now() where id = ${turnoId} and estado = 'en_curso'`;
    if (r.count === 0) throw new TurnoPerdido(turnoId);
  };
  // La narración parcial va a la sala por Realtime, como mucho cada CADA_MS; lo que se saltea lo cubre el
  // envío siguiente o el mensaje final. Cada envío también es latido, y no sale si el turno ya no está en curso.
  let ultimoEnvio = 0;
  let envios = Promise.resolve();
  const emitir = (previo: string, texto: string) => {
    if (privadoPara || Date.now() - ultimoEnvio < CADA_MS) return;
    ultimoEnvio = Date.now();
    const payload = { turno: turnoId, texto: previo ? `${previo}\n\n${texto}` : texto };
    envios = envios
      .then(async () => {
        await sql`with vivo as (update turno set updated_at = now()
          where id = ${turnoId} and estado = 'en_curso' returning 1)
          select realtime.send(${sql.json(payload)}, 'narracion', ${`sala:${t.campania_id}`}, true) from vivo`;
      })
      .catch((e) => console.error("No se pudo mandar la narración parcial", e));
  };

  for (;;) {
    const pendientes = usosDeHerramienta(mensajes.at(-1));
    if (pendientes.length > 0) {
      // Se ejecutan en orden y todos los resultados van juntos en un solo mensaje, como pide la API.
      const resultados: Anthropic.ToolResultBlockParam[] = [];
      for (const uso of pendientes)
        resultados.push(await ejecutarHerramienta(t.campania_id, uso, rng, privadoPara));
      mensajes.push({ role: "user", content: resultados });
      await guardar();
    }

    const ultimo = mensajes.at(-1);
    if (ultimo?.role === "assistant") {
      const texto = textoDelTurno(mensajes);
      return texto
        ? terminar(turnoId, t.campania_id, "dm", texto, privadoPara)
        : terminar(turnoId, t.campania_id, "sistema", "El DM se quedó sin palabras. Probá de nuevo.");
    }

    if (rondas >= MAX_RONDAS) return terminar(turnoId, t.campania_id, "sistema", AVISO_RONDAS);
    const sesion = await usoDeLaSesion(t.campania_id);
    if (sesion.costoUsd >= sesion.topeUsd) return terminar(turnoId, t.campania_id, "sistema", AVISO_TOPE);
    const previo = textoDelTurno(mensajes);
    const r = await llm.enviar({
      system: ctx.system,
      messages: mensajesParaClaude(ctx, mensajes),
      tools: definicionesHerramientas,
      maxTokens: MAX_TOKENS_RONDA,
      alTexto: (texto) => emitir(previo, texto),
    });
    await envios;
    // shortcut: los intentos que el adaptador reintentó no se registran; contarlos si el costo real se despega.
    await registrarUso(t.campania_id, "turno", r);
    // No se guarda: el pedido no entra al historial y el próximo turno arranca limpio.
    if (r.stop_reason === "refusal") return terminar(turnoId, t.campania_id, "sistema", AVISO_NEGATIVA);
    // Cortada por largo: una herramienta puede venir con la entrada a medias, así que queda solo el texto.
    const cortada = r.stop_reason === "max_tokens" || r.stop_reason === "model_context_window_exceeded";
    mensajes.push({
      role: "assistant",
      content: cortada ? r.content.filter((b) => b.type === "text") : r.content,
    });
    rondas++;
    await guardar();
  }
}

/** Publica el mensaje para la mesa y cierra el turno, juntos. */
async function terminar(
  turnoId: string,
  campaniaId: string,
  autor: "dm" | "sistema",
  texto: string,
  destinatario: string | null = null,
) {
  // shortcut: corta la narración a 8000 caracteres (límite de la columna); dividirla si alguna vez pasa.
  const contenido = texto.slice(0, MAX_CONTENIDO);
  await db().begin(async (tx) => {
    const r = await tx`update turno set estado = 'terminado', updated_at = now()
      where id = ${turnoId} and estado = 'en_curso'`;
    if (r.count === 0) throw new TurnoPerdido(turnoId);
    // Queda en la escena actual (la nueva, si el DM la cambió en este turno): así entra en su historial y su resumen.
    await tx`insert into mensaje (campania_id, turno_id, autor_tipo, contenido, destinatario_id, escena_id)
      values (${campaniaId}, ${turnoId}, ${autor}, ${contenido}, ${destinatario}, (select e.id from escena e
        join sesion s on s.id = e.sesion_id where s.campania_id = ${campaniaId}
        order by s.numero desc, e.orden desc limit 1))`;
    await pedirSalvacionesDeMuerte({ tx, campaniaId, rng: rngDelSistema });
  });
  return contenido;
}
