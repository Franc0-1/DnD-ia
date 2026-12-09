"use server";

import { after } from "next/server";
import { codigoSala, ErrorSala } from "@/modulos/campania";
import { idJugador } from "@/modulos/db";
import { enviarMensaje, llmDelDm, procesarMesa } from "@/modulos/dm";

export type RespuestaHablar = { ok: true } | { ok: false; error: string };

// shortcut: sin límite de mensajes por minuto; el tope de costo por sesión frena el gasto. Sumarlo si alguien satura la mesa.
export async function hablarAccion(codigo: string, texto: unknown): Promise<RespuestaHablar> {
  const sala = codigoSala.safeParse(codigo);
  if (!sala.success || typeof texto !== "string")
    return { ok: false, error: "No se pudo mandar el mensaje." };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Tu sesión se cerró: volvé a entrar a la sala." };
  try {
    const campania = await enviarMensaje(id, sala.data, texto);
    // El DM responde después de contestar: los demás ven el mensaje y la narración por Realtime.
    after(() => procesarMesa(llmDelDm(), campania).catch((e) => console.error("Falló la mesa del DM", e)));
    return { ok: true };
  } catch (e) {
    if (e instanceof ErrorSala) return { ok: false, error: e.message };
    throw e;
  }
}
