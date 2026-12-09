"use server";

import { redirect } from "next/navigation";
import { codigoSala, verSala } from "@/modulos/campania";
import { idJugador } from "@/modulos/db";
import { llmDelDm, registrarUso, usoDeLaSesion } from "@/modulos/dm";
import { ErrorLlm } from "@/modulos/ia";
import {
  borradorDesdeEleccion,
  charlarCreacion,
  ErrorImportacion,
  esquemaCharla,
  esquemaEleccion,
  guardarPersonaje,
  type Borrador,
  type Eleccion,
} from "@/modulos/personajes";
import { ErrorReglas } from "@/modulos/reglas";

export type RespuestaCharla =
  | { ok: true; mensaje: string; eleccion: Eleccion | null; borrador: Borrador | null }
  | { ok: false; error: string };

async function jugadorEnSala(codigo: string) {
  const sala = codigoSala.safeParse(codigo);
  const id = await idJugador();
  if (!sala.success || !id) return null;
  const s = await verSala(id, sala.data);
  return s ? { id, sala: s } : null;
}

// shortcut: sin límite de mensajes por minuto; el tope de costo por sesión frena el gasto.
export async function charlarAccion(codigo: string, charla: unknown): Promise<RespuestaCharla> {
  const j = await jugadorEnSala(codigo);
  if (!j) return { ok: false, error: "No sos parte de esa sala: volvé a entrar." };
  const c = esquemaCharla.safeParse(charla);
  if (!c.success)
    return { ok: false, error: "La charla quedó muy larga. Recargá la página y empezá de nuevo." };
  const uso = await usoDeLaSesion(j.sala.id);
  if (uso.costoUsd >= uso.topeUsd)
    return {
      ok: false,
      error: "Se llegó al tope de gasto de IA de esta sesión. Podés importar tu hoja en PDF.",
    };
  try {
    const r = await charlarCreacion(llmDelDm(), c.data);
    for (const u of r.usos) await registrarUso(j.sala.id, "personaje", u);
    return { ok: true, mensaje: r.mensaje, eleccion: r.eleccion, borrador: r.borrador };
  } catch (e) {
    console.error("Falló la creación guiada", e);
    return {
      ok: false,
      error: e instanceof ErrorLlm ? e.message : "La IA no respondió. Probá de nuevo en un rato.",
    };
  }
}

/** Guarda lo que propuso la IA. El servidor vuelve a validar y calcular: no confía en lo que muestra el navegador. */
export async function guardarCreadoAccion(
  codigo: string,
  eleccion: unknown,
): Promise<{ error: string } | void> {
  const j = await jugadorEnSala(codigo);
  if (!j) return { error: "No sos parte de esa sala: volvé a entrar." };
  const e = esquemaEleccion.safeParse(eleccion);
  if (!e.success) return { error: "El personaje vino incompleto. Pedile a la IA que lo arme de nuevo." };
  try {
    await guardarPersonaje(j.id, j.sala.codigo, borradorDesdeEleccion(e.data), "ia");
  } catch (err) {
    if (err instanceof ErrorReglas || err instanceof ErrorImportacion) return { error: err.message };
    throw err;
  }
  redirect(`/sala/${j.sala.codigo}`);
}
