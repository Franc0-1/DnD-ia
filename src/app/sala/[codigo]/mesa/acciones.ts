"use server";

import { after } from "next/server";
import { codigoSala, ErrorSala } from "@/modulos/campania";
import { idJugador } from "@/modulos/db";
import { ErrorImportacion, tirarDadoLibre } from "@/modulos/personajes";
import { ORDENES } from "@/modulos/reglas";
import { z } from "zod";
import {
  comprar,
  deshacerMovimiento,
  enviarMensaje,
  levantarMiFicha,
  llmDelDm,
  moverMiFicha,
  ordenarMisCriaturas,
  procesarMesa,
  proponerVotacion,
  reintentarTurno,
  saltearTurno,
  tirarPedida,
  vender,
  votar,
} from "@/modulos/dm";

export type RespuestaHablar = { ok: true } | { ok: false; error: string };

// shortcut: sin límite de mensajes por minuto; el tope de costo por sesión frena el gasto. Sumarlo si alguien satura la mesa.
export async function hablarAccion(
  codigo: string,
  texto: unknown,
  secreto: unknown = false,
  reaccion: unknown = false,
): Promise<RespuestaHablar> {
  const sala = codigoSala.safeParse(codigo);
  if (!sala.success || typeof texto !== "string")
    return { ok: false, error: "No se pudo mandar el mensaje." };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Tu sesión se cerró: volvé a entrar a la sala." };
  try {
    const campania = await enviarMensaje(id, sala.data, texto, secreto === true, reaccion === true);
    // El DM responde después de contestar: los demás ven el mensaje y la narración por Realtime.
    after(() => procesarMesa(llmDelDm(), campania).catch((e) => console.error("Falló la mesa del DM", e)));
    return { ok: true };
  } catch (e) {
    if (e instanceof ErrorSala) return { ok: false, error: e.message };
    throw e;
  }
}

/** El jugador tira la tirada que le pidió el DM. El dado lo tira el servidor: nadie puede elegir el resultado. */
export async function tirarPedidaAccion(
  codigo: string,
  conInspiracion: unknown = false,
  elegidos: unknown = [],
): Promise<RespuestaHablar> {
  const sala = codigoSala.safeParse(codigo);
  const extras = z.array(z.string().max(40)).max(10).safeParse(elegidos);
  if (!sala.success || !extras.success) return { ok: false, error: "No se pudo tirar." };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Tu sesión se cerró: volvé a entrar a la sala." };
  try {
    const r = await tirarPedida(id, sala.data, undefined, conInspiracion === true, extras.data);
    if (r.avisarDm)
      after(() =>
        procesarMesa(llmDelDm(), r.campaniaId).catch((e) => console.error("Falló la mesa del DM", e)),
      );
    return r.aviso ? { ok: false, error: r.aviso } : { ok: true };
  } catch (e) {
    if (e instanceof ErrorSala) return { ok: false, error: e.message };
    throw e;
  }
}

/** El jugador vota en la votación abierta. Si fue el último voto, el DM recibe el resultado. */
export async function votarAccion(codigo: string, opcion: unknown): Promise<RespuestaHablar> {
  const sala = codigoSala.safeParse(codigo);
  if (!sala.success || typeof opcion !== "number") return { ok: false, error: "No se pudo votar." };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Tu sesión se cerró: volvé a entrar a la sala." };
  try {
    const r = await votar(id, sala.data, opcion);
    if (r.cerrada)
      after(() =>
        procesarMesa(llmDelDm(), r.campaniaId).catch((e) => console.error("Falló la mesa del DM", e)),
      );
    return { ok: true };
  } catch (e) {
    if (e instanceof ErrorSala) return { ok: false, error: e.message };
    throw e;
  }
}

/** El jugador compra una unidad de lo que vende un mercader con la tienda abierta. No pasa por el DM. */
export async function comprarAccion(
  codigo: string,
  pnjId: unknown,
  objetoId: unknown,
  venta = false,
): Promise<RespuestaHablar> {
  const sala = codigoSala.safeParse(codigo);
  const ids = z.tuple([z.uuid(), z.uuid()]).safeParse([pnjId, objetoId]);
  if (!sala.success || !ids.success) return { ok: false, error: "No se pudo hacer el trato." };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Tu sesión se cerró: volvé a entrar a la sala." };
  try {
    await (venta === true ? vender : comprar)(id, sala.data, ...ids.data);
    return { ok: true };
  } catch (e) {
    if (e instanceof ErrorSala) return { ok: false, error: e.message };
    throw e;
  }
}

const propuesta = z.object({
  pregunta: z.string().trim().min(1, "Escribí la pregunta.").max(200),
  // Una opción por renglón; los renglones vacíos no cuentan.
  opciones: z
    .string()
    .transform((t) => [
      ...new Set(
        t
          .split("\n")
          .map((o) => o.trim())
          .filter(Boolean),
      ),
    ])
    .pipe(
      z
        .array(z.string().max(80, "Cada opción va hasta 80 letras."))
        .min(2, "Poné al menos 2 opciones distintas, una por renglón.")
        .max(6, "Van hasta 6 opciones."),
    ),
});

/** Un jugador abre una votación para el grupo. */
export async function proponerVotacionAccion(
  codigo: string,
  pregunta: unknown,
  opciones: unknown,
): Promise<RespuestaHablar> {
  const sala = codigoSala.safeParse(codigo);
  const p = propuesta.safeParse({ pregunta, opciones });
  if (!sala.success) return { ok: false, error: "No se pudo abrir la votación." };
  if (!p.success) return { ok: false, error: p.error.issues[0]!.message };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Tu sesión se cerró: volvé a entrar a la sala." };
  try {
    await proponerVotacion(id, sala.data, p.data.pregunta, p.data.opciones);
    return { ok: true };
  } catch (e) {
    if (e instanceof ErrorSala) return { ok: false, error: e.message };
    throw e;
  }
}

/** El jugador mueve su ficha en la grilla, en su turno. No pasa por el DM. */
export async function moverAccion(codigo: string, x: unknown, y: unknown): Promise<RespuestaHablar> {
  const sala = codigoSala.safeParse(codigo);
  const casilla = z.object({ x: z.int().min(0).max(99), y: z.int().min(0).max(99) }).safeParse({ x, y });
  if (!sala.success || !casilla.success) return { ok: false, error: "Esa casilla no existe." };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Tu sesión se cerró: volvé a entrar a la sala." };
  try {
    await moverMiFicha(id, sala.data, casilla.data);
    return { ok: true };
  } catch (e) {
    if (e instanceof ErrorSala) return { ok: false, error: e.message };
    throw e;
  }
}

/** Le da una orden a sus criaturas (o a una). `a`: contra qué enemigo; null, el que tengan más cerca. */
export async function ordenarCriaturasAccion(codigo: string, pedido: unknown): Promise<RespuestaHablar> {
  const sala = codigoSala.safeParse(codigo);
  const p = z
    .object({
      cual: z.string().max(120).nullable(),
      que: z.enum(ORDENES),
      a: z.string().max(120).nullable(),
    })
    .safeParse(pedido);
  if (!sala.success || !p.success) return { ok: false, error: "Esa orden no existe." };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Tu sesión se cerró: volvé a entrar a la sala." };
  try {
    await ordenarMisCriaturas(id, sala.data, p.data);
    return { ok: true };
  } catch (e) {
    if (e instanceof ErrorSala) return { ok: false, error: e.message };
    throw e;
  }
}

/** Te levantás del piso sin caminar. */
export async function levantarseAccion(codigo: string): Promise<RespuestaHablar> {
  const sala = codigoSala.safeParse(codigo);
  if (!sala.success) return { ok: false, error: "No te pudiste levantar." };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Tu sesión se cerró: volvé a entrar a la sala." };
  try {
    await levantarMiFicha(id, sala.data);
    return { ok: true };
  } catch (e) {
    if (e instanceof ErrorSala) return { ok: false, error: e.message };
    throw e;
  }
}

/** Tu ficha vuelve adonde empezó tu turno, con todos tus pies. */
export async function deshacerMovimientoAccion(codigo: string): Promise<RespuestaHablar> {
  const sala = codigoSala.safeParse(codigo);
  if (!sala.success) return { ok: false, error: "No se pudo deshacer." };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Tu sesión se cerró: volvé a entrar a la sala." };
  try {
    await deshacerMovimiento(id, sala.data);
    return { ok: true };
  } catch (e) {
    if (e instanceof ErrorSala) return { ok: false, error: e.message };
    throw e;
  }
}

/** «Reintentar» después de que el DM se trabó: vuelve a mandarle lo mismo. */
export async function reintentarAccion(codigo: string): Promise<RespuestaHablar> {
  const sala = codigoSala.safeParse(codigo);
  if (!sala.success) return { ok: false, error: "No se pudo reintentar." };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Tu sesión se cerró: volvé a entrar a la sala." };
  try {
    const campania = await reintentarTurno(id, sala.data);
    after(() => procesarMesa(llmDelDm(), campania).catch((e) => console.error("Falló la mesa del DM", e)));
    return { ok: true };
  } catch (e) {
    if (e instanceof ErrorSala) return { ok: false, error: e.message };
    throw e;
  }
}

/** Quien tiene el turno no contesta: le pide al DM que siga con el próximo. */
export async function saltearAccion(codigo: string): Promise<RespuestaHablar> {
  const sala = codigoSala.safeParse(codigo);
  if (!sala.success) return { ok: false, error: "No se pudo saltear el turno." };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Tu sesión se cerró: volvé a entrar a la sala." };
  try {
    const campania = await saltearTurno(id, sala.data);
    after(() => procesarMesa(llmDelDm(), campania).catch((e) => console.error("Falló la mesa del DM", e)));
    return { ok: true };
  } catch (e) {
    if (e instanceof ErrorSala) return { ok: false, error: e.message };
    throw e;
  }
}

/** Dados sueltos (d4 a d100, varios y con una suma): los tira el servidor y lo ven todos en la mesa. */
export async function tirarDadoAccion(
  codigo: string,
  caras: unknown,
  cantidad: unknown = 1,
  suma: unknown = 0,
): Promise<{ ok: true; total: number } | { ok: false; error: string }> {
  const sala = codigoSala.safeParse(codigo);
  if (!sala.success || typeof caras !== "number" || typeof cantidad !== "number" || typeof suma !== "number")
    return { ok: false, error: "Ese dado no existe." };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Tu sesión se cerró: volvé a entrar a la sala." };
  try {
    const { total, campaniaId, despertarDm } = await tirarDadoLibre(
      id,
      sala.data,
      caras,
      undefined,
      cantidad,
      suma,
    );
    if (despertarDm)
      after(() =>
        procesarMesa(llmDelDm(), campaniaId).catch((e) => console.error("Falló la mesa del DM", e)),
      );
    return { ok: true, total };
  } catch (e) {
    if (e instanceof ErrorImportacion) return { ok: false, error: e.message };
    throw e;
  }
}
