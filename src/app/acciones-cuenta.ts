"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  codigoSala,
  crearCodigoDeCuenta,
  entrarALaCuenta,
  ErrorSala,
  salirDeLaCuenta,
} from "@/modulos/campania";
import { entrarComoJugador, idJugador, identidad } from "@/modulos/db";
import type { EstadoFormulario } from "./acciones-sala";

export async function crearCodigoAccion(): Promise<{ codigo: string } | { error: string }> {
  const id = await idJugador();
  if (!id) return { error: "Tu sesión se cerró: volvé a entrar." };
  try {
    return { codigo: await crearCodigoDeCuenta(id) };
  } catch (e) {
    if (e instanceof ErrorSala) return { error: e.message };
    throw e;
  }
}

/** Entra a la cuenta del código. Si vino del enlace de una sala, sigue en esa sala. */
export async function entrarConCodigoAccion(
  _anterior: EstadoFormulario,
  form: FormData,
): Promise<EstadoFormulario> {
  const codigo = String(form.get("codigoCuenta") ?? "");
  if (codigo.replace(/[^a-z0-9]/gi, "").length !== 16)
    return { error: "El código tiene 16 letras y números." };
  const { usuario } = await entrarComoJugador();
  try {
    await entrarALaCuenta(usuario, codigo);
  } catch (e) {
    if (e instanceof ErrorSala) return { error: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  const sala = codigoSala.safeParse(form.get("sala") ?? "");
  redirect(sala.success ? `/sala/${sala.data}` : "/");
}

/** Este navegador deja la cuenta a la que entró con un código y vuelve a la suya. */
export async function salirDeLaCuentaAccion(): Promise<void> {
  const yo = await identidad();
  if (yo) await salirDeLaCuenta(yo.usuario);
  revalidatePath("/", "layout");
  redirect("/");
}
