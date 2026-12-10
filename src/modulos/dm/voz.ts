import "server-only";
import { z } from "zod";
import { db } from "@/modulos/db";
import { ssmlDe } from "@/modulos/reglas";

/** Convierte el SSML de una narración en audio (mp3). */
export type Sintetizar = (ssml: string) => Promise<Uint8Array>;

/** Hay voz de Azure si están la clave y la región (en .env.local y en Vercel). */
export const hayAzure = () => !!process.env.AZURE_SPEECH_KEY && !!process.env.AZURE_SPEECH_REGION;

/** La voz de Azure Speech por REST: un pedido por narración, todas las voces juntas en el SSML. */
export const sintetizarAzure: Sintetizar = async (ssml) => {
  const r = await fetch(
    `https://${process.env.AZURE_SPEECH_REGION}.tts.speech.microsoft.com/cognitiveservices/v1`,
    {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": process.env.AZURE_SPEECH_KEY!,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
        "User-Agent": "dnd-ia",
      },
      body: ssml,
      signal: AbortSignal.timeout(30_000),
    },
  );
  if (!r.ok) throw new Error(`Azure Speech respondió ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return new Uint8Array(await r.arrayBuffer());
};

const ESPERA_MS = 25_000; // lo que espera una pantalla a que otra termine de armar el mismo audio
const GUARDAR = "3 days"; // después se borra: si alguien lo vuelve a pedir, se arma de nuevo

/**
 * El audio de una narración del DM, si este jugador puede oírla (es de su sala y no es un secreto de otro).
 * Se arma una sola vez por mensaje: la primera pantalla que lo pide le pide a Azure y las demás esperan ese audio.
 * null si no puede oírla o si la voz falló (la pantalla usa entonces la voz del navegador).
 */
export async function audioDeMensaje(
  perfilId: string,
  mensajeId: string,
  sintetizar: Sintetizar = sintetizarAzure,
): Promise<Uint8Array | null> {
  if (!z.uuid().safeParse(mensajeId).success) return null;
  const sql = db();
  const [m] = await sql`select m.campania_id, m.contenido from mensaje m
    join campania c on c.id = m.campania_id and c.deleted_at is null
    join miembro mi on mi.campania_id = c.id and mi.perfil_id = ${perfilId}
    where m.id = ${mensajeId} and m.autor_tipo = 'dm'
      and (m.destinatario_id is null or m.destinatario_id in
        (select pj.id from personaje pj where pj.campania_id = c.id and pj.perfil_id = ${perfilId}))`;
  if (!m) return null;

  // Lo toma esta pantalla si nadie lo armó, o si quien lo estaba armando se colgó hace más de un minuto.
  const [mio] =
    await sql`insert into voz_audio (mensaje_id, campania_id) values (${mensajeId}, ${m.campania_id})
    on conflict (mensaje_id) do update set created_at = now()
      where voz_audio.audio is null and voz_audio.created_at < now() - interval '1 minute'
    returning mensaje_id`;
  if (mio) {
    try {
      const audio = await sintetizar(ssmlDe(m.contenido));
      await sql`update voz_audio set audio = ${Buffer.from(audio)} where mensaje_id = ${mensajeId}`;
      await sql`delete from voz_audio where campania_id = ${m.campania_id}
        and created_at < now() - ${GUARDAR}::interval`;
      return audio;
    } catch (e) {
      console.error("Voz del DM:", e);
      await sql`delete from voz_audio where mensaje_id = ${mensajeId} and audio is null`;
      return null;
    }
  }

  // Otra pantalla ya lo pidió: se espera su audio (si falla, borra la fila y esta deja de esperar).
  for (const fin = Date.now() + ESPERA_MS; Date.now() < fin;) {
    const [fila] = await sql`select audio from voz_audio where mensaje_id = ${mensajeId}`;
    if (!fila) return null;
    if (fila.audio) return new Uint8Array(fila.audio);
    await new Promise((r) => setTimeout(r, 400));
  }
  return null;
}
