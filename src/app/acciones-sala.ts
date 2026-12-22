"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import {
  codigoSala,
  crearSala,
  ErrorSala,
  gestionarCampania,
  guardarPerfil,
  nombreJugador,
  nuevaSala,
  unirseASala,
} from "@/modulos/campania";
import { entrarComoJugador, idJugador } from "@/modulos/db";
import { revalidatePath } from "next/cache";
import { expulsarJugador, llmDelDm, prepararMundo, procesarMesa } from "@/modulos/dm";
import { decidirRaro } from "@/modulos/personajes";

export type EstadoFormulario = { error: string } | null;

const texto = (form: FormData, campo: string) => String(form.get(campo) ?? "");
const primerError = (e: z.ZodError) => e.issues[0]?.message ?? "Revisá los datos.";

// shortcut: no hay tope de salas por jugador; agregarlo si alguien abusa al publicarlo.
export async function crearSalaAccion(
  _anterior: EstadoFormulario,
  form: FormData,
): Promise<EstadoFormulario> {
  const datos = nuevaSala.safeParse({
    nombreJugador: texto(form, "nombreJugador"),
    nombreCampania: texto(form, "nombreCampania"),
    modoMuerte: texto(form, "modoMuerte"),
  });
  if (!datos.success) return { error: primerError(datos.error) };
  const { perfil: id } = await entrarComoJugador();
  await guardarPerfil(id, datos.data.nombreJugador);
  const codigo = await crearSala({
    perfilId: id,
    nombre: datos.data.nombreCampania,
    modoMuerte: datos.data.modoMuerte,
  });
  // El mundo se genera de fondo para no hacer esperar a nadie. Si falla, el DM lo vuelve a intentar al arrancar.
  after(() =>
    prepararMundo(llmDelDm(), codigo).catch((e) => console.error("No se pudo generar el mundo", e)),
  );
  redirect(`/sala/${codigo}`);
}

const unirse = z.object({ nombreJugador, codigo: codigoSala });

export async function unirseAccion(_anterior: EstadoFormulario, form: FormData): Promise<EstadoFormulario> {
  const datos = unirse.safeParse({
    nombreJugador: texto(form, "nombreJugador"),
    codigo: texto(form, "codigo"),
  });
  if (!datos.success) return { error: primerError(datos.error) };
  const { perfil: id } = await entrarComoJugador();
  await guardarPerfil(id, datos.data.nombreJugador);
  try {
    await unirseASala(id, datos.data.codigo);
  } catch (e) {
    if (e instanceof ErrorSala) return { error: e.message };
    throw e;
  }
  redirect(`/sala/${datos.data.codigo}`);
}

/** Archivar, reactivar, borrar, cerrar o abrir una campaña (solo quien la creó). */
export async function gestionarCampaniaAccion(codigo: unknown, accion: unknown): Promise<EstadoFormulario> {
  const sala = codigoSala.safeParse(codigo);
  const que = z.enum(["archivar", "reactivar", "borrar", "cerrar", "abrir"]).safeParse(accion);
  if (!sala.success || !que.success) return { error: "No se pudo cambiar la campaña." };
  const id = await idJugador();
  if (!id) return { error: "Tu sesión se cerró: volvé a entrar." };
  try {
    await gestionarCampania(id, sala.data, que.data);
  } catch (e) {
    if (e instanceof ErrorSala) return { error: e.message };
    throw e;
  }
  revalidatePath("/");
  revalidatePath(`/sala/${sala.data}`);
  return null;
}

/** Quien creó la sala decide qué pasa con algo de un personaje que no sale del Manual. */
export async function decidirRaroAccion(
  codigo: unknown,
  personajeId: unknown,
  raro: unknown,
  queda: unknown,
): Promise<EstadoFormulario> {
  const datos = z
    .tuple([codigoSala, z.uuid(), z.string().max(1000), z.boolean()])
    .safeParse([codigo, personajeId, raro, queda]);
  if (!datos.success) return { error: "No se pudo guardar la decisión." };
  const id = await idJugador();
  if (!id) return { error: "Tu sesión se cerró: volvé a entrar." };
  try {
    await decidirRaro(id, ...datos.data);
  } catch (e) {
    if (e instanceof ErrorSala) return { error: e.message };
    throw e;
  }
  revalidatePath(`/sala/${datos.data[0]}`);
  return null;
}

/** Quien creó la sala saca a un jugador (y su personaje). */
export async function expulsarAccion(codigo: unknown, perfilId: unknown): Promise<EstadoFormulario> {
  const sala = codigoSala.safeParse(codigo);
  const quien = z.uuid().safeParse(perfilId);
  if (!sala.success || !quien.success) return { error: "No se pudo sacar a ese jugador." };
  const id = await idJugador();
  if (!id) return { error: "Tu sesión se cerró: volvé a entrar." };
  try {
    const r = await expulsarJugador(id, sala.data, quien.data);
    if (r.despertarDm)
      after(() =>
        procesarMesa(llmDelDm(), r.campaniaId).catch((e) => console.error("Falló la mesa del DM", e)),
      );
  } catch (e) {
    if (e instanceof ErrorSala) return { error: e.message };
    throw e;
  }
  revalidatePath(`/sala/${sala.data}`);
  return null;
}
