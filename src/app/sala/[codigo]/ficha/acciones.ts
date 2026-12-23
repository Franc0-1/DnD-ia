"use server";

import { after } from "next/server";
import { z } from "zod";
import { codigoSala, ErrorSala } from "@/modulos/campania";
import { llmDelDm, procesarMesa, tomarPocion } from "@/modulos/dm";
import { idJugador } from "@/modulos/db";
import {
  cambiarFoto,
  cambiarPuesto,
  cambiarSintonia,
  completarElecciones,
  ErrorImportacion,
  guardarHistoria,
  MAX_BYTES_FOTO,
  prepararConjuros,
  subirDeNivel,
  tirarDesdeHoja,
  type ResultadoTirada,
} from "@/modulos/personajes";
import { ATRIBUTOS, esHabilidad, NOMBRE_CLASE, type Clase } from "@/modulos/reglas";

const atributo = z.enum(ATRIBUTOS);
const tirable = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("habilidad"), habilidad: z.string().refine(esHabilidad) }),
  z.object({ tipo: z.literal("salvacion"), atributo }),
  z.object({ tipo: z.literal("atributo"), atributo }),
]);

export type RespuestaTirada = { ok: true; resultado: ResultadoTirada } | { ok: false; error: string };

export async function tirarAccion(
  codigo: string,
  que: unknown,
  conInspiracion: unknown = false,
): Promise<RespuestaTirada> {
  const sala = codigoSala.safeParse(codigo);
  const tirada = tirable.safeParse(que);
  if (!sala.success || !tirada.success) return { ok: false, error: "Esa tirada no existe." };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Tu sesión se cerró: volvé a entrar a la sala." };
  try {
    // El refine de esHabilidad no angosta el tipo: el cast es seguro porque ya se validó.
    const resultado = await tirarDesdeHoja(
      id,
      sala.data,
      tirada.data as Parameters<typeof tirarDesdeHoja>[2],
      undefined,
      conInspiracion === true,
    );
    // Si el DM la había pedido, que la responda; si no, la lee cuando vuelva a narrar.
    if (resultado.despertarDm)
      after(() =>
        procesarMesa(llmDelDm(), resultado.campaniaId).catch((e) => console.error("Falló la mesa del DM", e)),
      );
    return { ok: true, resultado };
  } catch (e) {
    if (e instanceof ErrorImportacion) return { ok: false, error: e.message };
    throw e;
  }
}

/** El jugador toma una de sus pociones de curación. */
export async function tomarPocionAccion(
  codigo: string,
  objetoId: unknown,
): Promise<{ ok: true; curado: number } | { ok: false; error: string }> {
  const sala = codigoSala.safeParse(codigo);
  const objeto = z.uuid().safeParse(objetoId);
  if (!sala.success || !objeto.success) return { ok: false, error: "Esa poción no existe." };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Tu sesión se cerró: volvé a entrar a la sala." };
  try {
    return { ok: true, curado: (await tomarPocion(id, sala.data, objeto.data)).curado };
  } catch (e) {
    if (e instanceof ErrorSala) return { ok: false, error: e.message };
    throw e;
  }
}

const clase = z.enum(Object.keys(NOMBRE_CLASE) as Clase[]);
const eleccionNivel = z.object({
  clase: clase.optional(),
  pv: z.enum(["promedio", "tirar"]),
  mejora: z
    .discriminatedUnion("tipo", [
      z.object({ tipo: z.literal("dos_a_uno"), atributo }),
      z.object({ tipo: z.literal("uno_a_dos"), atributos: z.tuple([atributo, atributo]) }),
      z.object({ tipo: z.literal("dote"), dote: z.string().max(60) }),
    ])
    .optional(),
  subclase: z.string().max(60).optional(),
  trucos: z.array(z.string().max(60)).max(4).optional(),
  conjuros: z.array(z.string().max(60)).max(8).optional(),
  arcano: z.string().max(60).optional(),
  cambio: z.object({ deja: z.string().max(60), aprende: z.string().max(60) }).optional(),
  elecciones: z.record(z.string().max(40), z.array(z.string().max(80)).max(8)).optional(),
});

/** El jugador sube su personaje un nivel con lo que eligió. */
export async function subirNivelAccion(
  codigo: string,
  eleccion: unknown,
): Promise<{ ok: true; texto: string } | { ok: false; error: string }> {
  const sala = codigoSala.safeParse(codigo);
  const e = eleccionNivel.safeParse(eleccion);
  if (!sala.success || !e.success) return { ok: false, error: "Falta elegir algo para subir de nivel." };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Tu sesión se cerró: volvé a entrar a la sala." };
  try {
    return { ok: true, texto: (await subirDeNivel(id, sala.data, e.data)).texto };
  } catch (err) {
    if (err instanceof ErrorImportacion) return { ok: false, error: err.message };
    throw err;
  }
}

/** El jugador completa lo que le faltaba elegir a su personaje. */
export async function completarAccion(
  codigo: string,
  elegido: unknown,
): Promise<{ ok: true; texto: string } | { ok: false; error: string }> {
  const sala = codigoSala.safeParse(codigo);
  const e = z.record(z.string().max(40), z.array(z.string().max(80)).max(8)).safeParse(elegido);
  if (!sala.success || !e.success) return { ok: false, error: "Eso no se puede elegir." };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Tu sesión se cerró: volvé a entrar a la sala." };
  try {
    return { ok: true, texto: (await completarElecciones(id, sala.data, e.data)).texto };
  } catch (err) {
    if (err instanceof ErrorImportacion) return { ok: false, error: err.message };
    throw err;
  }
}

/** Se pone o se saca la armadura y el escudo: la CA se calcula sola. */
export async function ponerseAccion(
  codigo: string,
  puesto: unknown,
): Promise<{ ok: true; ca: number } | { ok: false; error: string }> {
  const sala = codigoSala.safeParse(codigo);
  const cosa = z.string().max(300).nullable();
  const que = z.object({ armadura: cosa, escudo: cosa }).safeParse(puesto);
  if (!sala.success || !que.success) return { ok: false, error: "Eso no se puede poner." };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Tu sesión se cerró: volvé a entrar a la sala." };
  try {
    return { ok: true, ca: (await cambiarPuesto(id, sala.data, que.data)).ca };
  } catch (e) {
    if (e instanceof ErrorImportacion) return { ok: false, error: e.message };
    throw e;
  }
}

/** Se sintoniza con un objeto mágico, o deja de estarlo (hasta tres). */
export async function sintonizarAccion(
  codigo: string,
  objeto: unknown,
  si: unknown,
): Promise<{ ok: true; nombre: string; ca: number } | { ok: false; error: string }> {
  const sala = codigoSala.safeParse(codigo);
  const cual = z.uuid().safeParse(objeto);
  if (!sala.success || !cual.success) return { ok: false, error: "Ese objeto no existe." };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Tu sesión se cerró: volvé a entrar a la sala." };
  try {
    return { ok: true, ...(await cambiarSintonia(id, sala.data, cual.data, si === true)) };
  } catch (e) {
    if (e instanceof ErrorImportacion) return { ok: false, error: e.message };
    throw e;
  }
}

/** Clérigo, druida o paladín cambia sus conjuros preparados (con multiclase, los de esa clase). */
export async function prepararAccion(
  codigo: string,
  nombres: unknown,
  deClase: unknown,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const sala = codigoSala.safeParse(codigo);
  const lista = z.array(z.string().max(60)).max(40).safeParse(nombres);
  const cual = clase.safeParse(deClase);
  if (!sala.success || !lista.success || !cual.success)
    return { ok: false, error: "Esos conjuros no existen." };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Tu sesión se cerró: volvé a entrar a la sala." };
  try {
    await prepararConjuros(id, sala.data, lista.data, cual.data);
    return { ok: true };
  } catch (e) {
    if (e instanceof ErrorImportacion) return { ok: false, error: e.message };
    throw e;
  }
}

/** La foto del personaje, ya recortada por el navegador. Sin archivo en `datos`: se saca. */
export async function cambiarFotoAccion(
  codigo: string,
  datos: FormData,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const sala = codigoSala.safeParse(codigo);
  const foto = datos.get("foto");
  if (!sala.success || typeof foto === "string") return { ok: false, error: "No se pudo guardar la foto." };
  if (foto && foto.size > MAX_BYTES_FOTO) return { ok: false, error: "Esa foto pesa demasiado." };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Tu sesión se cerró: volvé a entrar a la sala." };
  try {
    await cambiarFoto(id, sala.data, foto && new Uint8Array(await foto.arrayBuffer()));
    return { ok: true };
  } catch (e) {
    if (e instanceof ErrorImportacion) return { ok: false, error: e.message };
    throw e;
  }
}

/** El jugador escribe o corrige la historia de su personaje. */
export async function guardarHistoriaAccion(
  codigo: string,
  texto: unknown,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const sala = codigoSala.safeParse(codigo);
  const historia = z.string().trim().max(4000).safeParse(texto);
  if (!sala.success || !historia.success)
    return { ok: false, error: "La historia puede tener hasta 4000 letras." };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Tu sesión se cerró: volvé a entrar a la sala." };
  try {
    await guardarHistoria(id, sala.data, historia.data);
    return { ok: true };
  } catch (e) {
    if (e instanceof ErrorImportacion) return { ok: false, error: e.message };
    throw e;
  }
}
