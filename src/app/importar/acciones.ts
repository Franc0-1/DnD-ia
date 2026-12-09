"use server";

import { redirect } from "next/navigation";
import { codigoSala } from "@/modulos/campania";
import { idJugador } from "@/modulos/db";
import {
  ErrorImportacion,
  guardarPersonaje,
  importarPdf,
  MAX_BYTES_PDF,
  type Importacion,
} from "@/modulos/personajes";

export type Resultado = { ok: true; importacion: Importacion } | { ok: false; error: string } | null;

async function importar(form: FormData): Promise<Importacion> {
  const archivo = form.get("pdf");
  if (!(archivo instanceof File) || archivo.size === 0) throw new ErrorImportacion("Elegí un archivo PDF.");
  if (archivo.size > MAX_BYTES_PDF) throw new ErrorImportacion("El PDF pesa más de 4 MB.");
  return importarPdf(new Uint8Array(await archivo.arrayBuffer()));
}

// shortcut: sin límite de pedidos por jugador; agregarlo antes de publicarlo abierto.
export async function importarHojaPdf(_anterior: Resultado, form: FormData): Promise<Resultado> {
  try {
    return { ok: true, importacion: await importar(form) };
  } catch (e) {
    if (e instanceof ErrorImportacion) return { ok: false, error: e.message };
    throw e;
  }
}

/** Vuelve a leer el PDF en el servidor (no confía en lo que mostró el navegador) y lo guarda en la sala. */
export async function guardarHojaPdf(_anterior: Resultado, form: FormData): Promise<Resultado> {
  const codigo = codigoSala.safeParse(String(form.get("sala") ?? ""));
  if (!codigo.success) return { ok: false, error: "Falta la sala donde guardarlo." };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Entrá a la sala antes de guardar tu personaje." };
  try {
    await guardarPersonaje(id, codigo.data, (await importar(form)).borrador);
  } catch (e) {
    if (e instanceof ErrorImportacion) return { ok: false, error: e.message };
    throw e;
  }
  redirect(`/sala/${codigo.data}`);
}
