import "server-only";
import { db } from "@/modulos/db";
import type { Uso } from "@/modulos/ia";

/** USD por millón de tokens. La escritura de caché (5 minutos) cuesta 1,25 veces la entrada. */
const PRECIOS: Record<string, { entrada: number; salida: number; lectura: number }> = {
  "claude-haiku-5-5": { entrada: 0.1, salida: 0.5, lectura: 0.01 },
  "claude-sonnet-5-5": { entrada: 2, salida: 10, lectura: 0.1 },
};

/** Lo que costó una llamada. Un modelo que no está en la tabla se cobra como Sonnet, para no quedarse corto. */
export function costoUsd({ model, usage }: Uso): number {
  // shortcut: precios copiados a mano (diciembre 2026); revisarlos si se cambia DM_MODEL o la lista de precios.
  const clave = Object.keys(PRECIOS).find((k) => model.startsWith(k)) ?? "claude-sonnet-5-5";
  const p = PRECIOS[clave]!;
  const escritura = usage.cache_creation_input_tokens ?? 0;
  const lectura = usage.cache_read_input_tokens ?? 0;
  // Haiku 5.5 cobra 5 veces más cuando el prompt pasa los 100K tokens.
  const prompt = usage.input_tokens + escritura + lectura;
  const factor = clave === "claude-haiku-5-5" && prompt > 100_000 ? 5 : 1;
  const usd =
    usage.input_tokens * p.entrada +
    escritura * p.entrada * 1.25 +
    lectura * p.lectura +
    usage.output_tokens * p.salida;
  return (usd * factor) / 1_000_000;
}

/** Guarda el uso de una llamada como evento `uso_ia`, con su costo. */
export async function registrarUso(
  campaniaId: string,
  motivo: "turno" | "resumen" | "mundo" | "personaje",
  uso: Uso,
) {
  const datos = {
    motivo,
    modelo: uso.model,
    entrada: uso.usage.input_tokens,
    salida: uso.usage.output_tokens,
    cache_escritura: uso.usage.cache_creation_input_tokens ?? 0,
    cache_lectura: uso.usage.cache_read_input_tokens ?? 0,
    costo_usd: costoUsd(uso),
  };
  await db()`insert into evento (campania_id, tipo, actor, datos)
    values (${campaniaId}, 'uso_ia', 'sistema', ${db().json(datos)})`;
}

/**
 * Costo de la sesión y tope (TOPE_SESION_USD, por defecto 1 dólar).
 * Cuenta desde que empezó la sesión en curso, y nunca más de 12 horas atrás.
 */
export async function usoDeLaSesion(campaniaId: string): Promise<{ costoUsd: number; topeUsd: number }> {
  const [r] = await db()`select coalesce(sum((datos->>'costo_usd')::numeric), 0)::float8 as total from evento
    where campania_id = ${campaniaId} and tipo = 'uso_ia' and created_at > greatest(now() - interval '12 hours',
      (select max(iniciada_en) from sesion where campania_id = ${campaniaId}))`;
  return { costoUsd: r!.total, topeUsd: Number(process.env.TOPE_SESION_USD ?? 1) };
}
