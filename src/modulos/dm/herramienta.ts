import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { TransactionSql } from "postgres";
import { z } from "zod";
import { validarVida, type Rng, type Vida } from "@/modulos/reglas";

// Piezas comunes de las herramientas del DM (las de siempre y las de combate).

/** Un error que la IA puede corregir: vuelve como tool_result con is_error, no rompe el turno. */
export class ErrorHerramienta extends Error {}

export interface Contexto {
  tx: TransactionSql;
  campaniaId: string;
  rng: Rng;
}
export type Resultado = Record<string, unknown>;

export interface Herramienta {
  definicion: Anthropic.Tool;
  esquema: z.ZodType;
  ejecutar(c: Contexto, entrada: unknown): Promise<Resultado>;
}

export function herramienta<S extends z.ZodType>(
  nombre: string,
  descripcion: string,
  esquema: S,
  ejecutar: (c: Contexto, e: z.output<S>) => Promise<Resultado>,
): Herramienta {
  // io "input": los campos con valor por defecto quedan opcionales para la IA.
  const input_schema = z.toJSONSchema(esquema, { io: "input" });
  delete input_schema.$schema;
  return {
    definicion: {
      name: nombre,
      description: descripcion,
      input_schema: input_schema as Anthropic.Tool.InputSchema,
    },
    esquema,
    ejecutar: (c, e) => ejecutar(c, e as z.output<S>),
  };
}

export const normalizar = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

export const nombrePersonaje = z
  .string()
  .min(1)
  .describe("Nombre del personaje jugador, tal como aparece en la mesa");
export const dados = z.string().min(1).max(60).describe("Notación de dados, por ejemplo '2d6+3'");

/** Bloquea la fila del personaje hasta el final de la herramienta. Con un nombre que no existe, la IA ve los válidos. */
export async function personaje(c: Contexto, nombre: string) {
  const filas = await c.tx`select p.*, c.modo_muerte from personaje p join campania c on c.id = p.campania_id
    where p.campania_id = ${c.campaniaId} and p.estado <> 'muerto' for update of p`;
  const p = filas.find((f) => normalizar(f.nombre) === normalizar(nombre));
  if (!p) {
    const nombres = filas.map((f) => f.nombre).join(", ") || "ninguno";
    throw new ErrorHerramienta(
      `No hay ningún personaje llamado "${nombre}". Personajes en la mesa: ${nombres}.`,
    );
  }
  return p;
}

export const vidaDe = (p: Record<string, number | string>): Vida =>
  validarVida({
    pv: Number(p.pv_actual),
    pvMax: Number(p.pv_max),
    pvTemp: Number(p.pv_temp),
    estado: p.estado as Vida["estado"],
    exitos: Number(p.exitos_muerte),
    fallos: Number(p.fallos_muerte),
  });

export async function guardarVida(c: Contexto, id: string, v: Vida) {
  await c.tx`update personaje set pv_actual = ${v.pv}, pv_temp = ${v.pvTemp}, estado = ${v.estado},
    exitos_muerte = ${v.exitos}, fallos_muerte = ${v.fallos}, version = version + 1, updated_at = now()
    where id = ${id}`;
}
