"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import {
  codigoSala,
  crearSala,
  ErrorSala,
  guardarPerfil,
  nombreJugador,
  nuevaSala,
  unirseASala,
} from "@/modulos/campania";
import { entrarComoJugador } from "@/modulos/db";
import { llmDelDm, prepararMundo } from "@/modulos/dm";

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
  const id = await entrarComoJugador();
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
  const id = await entrarComoJugador();
  await guardarPerfil(id, datos.data.nombreJugador);
  try {
    await unirseASala(id, datos.data.codigo);
  } catch (e) {
    if (e instanceof ErrorSala) return { error: e.message };
    throw e;
  }
  redirect(`/sala/${datos.data.codigo}`);
}
