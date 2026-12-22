import "server-only";
import { createHash } from "node:crypto";
import { db } from "@/modulos/db";
import { generarCodigo } from "./codigo";
import { ErrorSala } from "./salas";

// La cuenta de un jugador es su navegador. Con un código secreto puede entrar a la misma desde otros.

const LARGO = 16; // 32^16 combinaciones: no se puede adivinar, así que no hace falta contar los intentos.
const huella = (codigo: string) =>
  createHash("sha256")
    .update(codigo.toUpperCase().replace(/[^A-Z0-9]/g, ""))
    .digest("hex");

export async function tieneCodigoDeCuenta(perfilId: string): Promise<boolean> {
  return (await db()`select 1 from recuperacion where perfil_id = ${perfilId}`).length > 0;
}

/** Un código nuevo para la cuenta; si había otro, deja de servir. Se ve una sola vez: solo se guarda su huella. */
export async function crearCodigoDeCuenta(perfilId: string): Promise<string> {
  const codigo = generarCodigo(LARGO).match(/.{4}/g)!.join("-");
  const [r] = await db()`insert into recuperacion (perfil_id, huella)
    select id, ${huella(codigo)} from perfil where id = ${perfilId}
    on conflict (perfil_id) do update set huella = excluded.huella, created_at = now() returning perfil_id`;
  if (!r) throw new ErrorSala("Primero entrá a una sala.");
  return codigo;
}

/** Este navegador pasa a usar la cuenta del código. La que tenía no se toca: con `salirDeLaCuenta` vuelve a ella. */
export async function entrarALaCuenta(usuarioId: string, codigo: string) {
  const [r] = await db()`select perfil_id from recuperacion where huella = ${huella(codigo)}`;
  if (!r)
    throw new ErrorSala("Ese código no existe. Fijate que esté completo y que sea el último que creaste.");
  if (r.perfil_id === usuarioId) return salirDeLaCuenta(usuarioId);
  await db()`insert into acceso (usuario_id, perfil_id) values (${usuarioId}, ${r.perfil_id})
    on conflict (usuario_id) do update set perfil_id = excluded.perfil_id, created_at = now()`;
}

export async function salirDeLaCuenta(usuarioId: string) {
  await db()`delete from acceso where usuario_id = ${usuarioId}`;
}
