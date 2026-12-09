"use server";

import { z } from "zod";
import { codigoSala } from "@/modulos/campania";
import { idJugador } from "@/modulos/db";
import { ErrorImportacion, tirarDesdeHoja, type ResultadoTirada } from "@/modulos/personajes";
import { ATRIBUTOS, esHabilidad } from "@/modulos/reglas";

const atributo = z.enum(ATRIBUTOS);
const tirable = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("habilidad"), habilidad: z.string().refine(esHabilidad) }),
  z.object({ tipo: z.literal("salvacion"), atributo }),
  z.object({ tipo: z.literal("atributo"), atributo }),
]);

export type RespuestaTirada = { ok: true; resultado: ResultadoTirada } | { ok: false; error: string };

export async function tirarAccion(codigo: string, que: unknown): Promise<RespuestaTirada> {
  const sala = codigoSala.safeParse(codigo);
  const tirada = tirable.safeParse(que);
  if (!sala.success || !tirada.success) return { ok: false, error: "Esa tirada no existe." };
  const id = await idJugador();
  if (!id) return { ok: false, error: "Tu sesión se cerró: volvé a entrar a la sala." };
  try {
    // El refine de esHabilidad no angosta el tipo: el cast es seguro porque ya se validó.
    return {
      ok: true,
      resultado: await tirarDesdeHoja(id, sala.data, tirada.data as Parameters<typeof tirarDesdeHoja>[2]),
    };
  } catch (e) {
    if (e instanceof ErrorImportacion) return { ok: false, error: e.message };
    throw e;
  }
}
