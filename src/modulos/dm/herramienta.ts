import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { TransactionSql } from "postgres";
import { z } from "zod";
import { bonoDeTirada, fichaDesdeFila, type Tirable } from "@/modulos/personajes";
import {
  ATRIBUTOS,
  buscarObjetoMagico,
  PRECIO_RAREZA,
  validarVida,
  type Atributo,
  type Modo,
  type Monedas,
  type Rng,
  type Vida,
} from "@/modulos/reglas";

// Piezas comunes de las herramientas del DM (las de siempre y las de combate).

/** Un error que la IA puede corregir: vuelve como tool_result con is_error, no rompe el turno. */
export class ErrorHerramienta extends Error {}

export interface Contexto {
  tx: TransactionSql;
  campaniaId: string;
  rng: Rng;
  /** Turno privado: id del personaje que lo ve. Lo que pase solo lo ve él (eventos y tiradas). */
  privado?: string | null;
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

/** Lo que el DM le pide tirar a un jugador. Queda pendiente hasta que el jugador toca "Tirar" (tiradas.ts). */
export type Pedido =
  | { tipo: "prueba"; nombre: string; bono: number; cd: number; modo: Modo }
  | {
      tipo: "ataque";
      objetivoId: string;
      objetivo: string;
      bono: number;
      danio: string;
      tipoDanio: string;
      modo: Modo;
    }
  | {
      tipo: "danio";
      objetivoId: string;
      objetivo: string;
      danio: string;
      tipoDanio: string;
      critico: boolean;
    }
  // Una salvación contra algo que hace daño (una trampa): la mitad si la pasa.
  | {
      tipo: "salvacion";
      nombre: string;
      bono: number;
      cd: number;
      modo: Modo;
      contra: string;
      danio: string;
      tipoDanio: string;
    }
  // Descanso corto: gasta un dado de golpe y cura lo que sale más la Constitución.
  | { tipo: "dado_golpe"; caras: number; bono: number };

/** El bono de un personaje (una fila de `personaje`) para una tirada, con su magia. */
export async function bonoDe(c: Contexto, p: Record<string, unknown>, t: Tirable) {
  const atributos = Object.fromEntries(ATRIBUTOS.map((a) => [a, p[a]])) as Record<Atributo, number>;
  const [{ m }] = (await c.tx`select magia(${p.id as string}) as m`) as unknown as [{ m: never }];
  return bonoDeTirada(fichaDesdeFila(p.nivel as number, atributos, p.competencias as never, m), t);
}

/** Deja pendiente una tirada del personaje. Si tenía otra sin tirar, la reemplaza. */
export async function pedirTirada(c: Contexto, personajeId: string, p: Pedido) {
  await c.tx`update tirada set estado = 'cancelada', updated_at = now()
    where personaje_id = ${personajeId} and estado = 'pendiente'`;
  await c.tx`insert into tirada (campania_id, personaje_id, tipo, datos)
    values (${c.campaniaId}, ${personajeId}, ${p.tipo}, ${c.tx.json({ ...p, ...(c.privado && { para: c.privado }) } as never)})`;
}

/** Cómo trata una facción al grupo según su reputación (de -100 a 100). */
export const nivelReputacion = (r: number) =>
  r <= -60
    ? "enemiga del grupo"
    : r <= -20
      ? "desconfía del grupo"
      : r < 20
        ? "neutral con el grupo"
        : r < 60
          ? "amiga del grupo"
          : "aliada del grupo";

export const signo = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/** Lo que hay que tirar, como lo ve la mesa antes de tirar (sin la CD): "Atletismo (d20+5)". */
export function textoPedido(p: Pedido): string {
  if (p.tipo === "prueba")
    return `${p.nombre} (d20${signo(p.bono)}${p.modo === "normal" ? "" : `, con ${p.modo}`})`;
  if (p.tipo === "ataque")
    return `ataque a ${p.objetivo} (d20${signo(p.bono)}${p.modo === "normal" ? "" : `, con ${p.modo}`})`;
  if (p.tipo === "salvacion")
    return `${p.nombre} contra ${p.contra} (d20${signo(p.bono)}${p.modo === "normal" ? "" : `, con ${p.modo}`})`;
  if (p.tipo === "dado_golpe") return `dado de golpe (d${p.caras}${signo(p.bono)})`;
  return `daño a ${p.objetivo} (${p.danio}${p.critico ? ", crítico: dados dobles" : ""})`;
}

export async function guardarVida(c: Contexto, id: string, v: Vida) {
  await c.tx`update personaje set pv_actual = ${v.pv}, pv_temp = ${v.pvTemp}, estado = ${v.estado},
    exitos_muerte = ${v.exitos}, fallos_muerte = ${v.fallos}, version = version + 1, updated_at = now()
    where id = ${id}`;
}

export const TIPOS_OBJETO = ["arma", "armadura", "equipo", "consumible", "magico", "tesoro"] as const;

/**
 * El objeto con ese nombre: del catálogo si está, o propio de la campaña (se crea la primera vez).
 * `extra` completa los datos de uno nuevo (el precio). Si es un objeto mágico de la tabla del botín, trae su tipo,
 * rareza, precio y efectos, aunque lo dé el DM a mano: así la capa de protección suma a la CA igual.
 */
export async function objetoDeCampania(
  tx: TransactionSql,
  campaniaId: string,
  nombre: string,
  tipo: (typeof TIPOS_OBJETO)[number],
  extra: { precio_pc?: number; rareza?: string; datos?: Record<string, unknown> } = {},
) {
  const slug = normalizar(nombre)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (!slug) throw new ErrorHerramienta(`Nombre de objeto inválido: "${nombre}"`);
  const magico = buscarObjetoMagico(nombre);
  const datos = magico
    ? { efecto: magico.efecto, bonos: magico.bonos, cura: magico.cura }
    : (extra.datos ?? {});
  // Uno que ya existía sin efectos (una poción dada antes como objeto común) los recibe ahora.
  await tx`insert into objeto (campania_id, slug, nombre, tipo, precio_pc, rareza, datos)
    values (${campaniaId}, ${slug}, ${magico?.nombre ?? nombre}, ${magico?.tipo ?? tipo},
      ${extra.precio_pc ?? (magico ? PRECIO_RAREZA[magico.rareza] * 100 : null)}, ${magico?.rareza ?? extra.rareza ?? null},
      ${tx.json(datos as never)})
    on conflict (coalesce(campania_id, '00000000-0000-0000-0000-000000000000'::uuid), slug)
    do update set datos = excluded.datos, rareza = excluded.rareza
      where objeto.datos = '{}'::jsonb and excluded.datos <> '{}'::jsonb`;
  const [o] = await tx<{ id: string; nombre: string }[]>`select id, nombre from objeto where slug = ${slug}
    and (campania_id = ${campaniaId} or campania_id is null) order by campania_id nulls first limit 1`;
  return o!;
}

/** Saca una unidad del inventario (y la fila, si era la última). */
export async function sacarDeInventario(tx: TransactionSql, personajeId: string, objetoId: string) {
  await tx`delete from inventario where personaje_id = ${personajeId} and objeto_id = ${objetoId} and cantidad <= 1`;
  await tx`update inventario set cantidad = cantidad - 1 where personaje_id = ${personajeId} and objeto_id = ${objetoId}`;
}

/** Suma cantidad de un objeto al inventario del personaje. Devuelve cuántos tiene ahora. */
export async function ponerEnInventario(
  tx: TransactionSql,
  personajeId: string,
  objetoId: string,
  cantidad: number,
) {
  const [inv] = await tx`insert into inventario (personaje_id, objeto_id, cantidad)
    values (${personajeId}, ${objetoId}, ${cantidad})
    on conflict (personaje_id, objeto_id) do update set cantidad = inventario.cantidad + excluded.cantidad
    returning cantidad`;
  return inv!.cantidad as number;
}

export const monedasDe = (p: Record<string, unknown>): Monedas => ({
  cobre: Number(p.mo_cobre),
  plata: Number(p.mo_plata),
  electro: Number(p.mo_electro),
  oro: Number(p.mo_oro),
  platino: Number(p.mo_platino),
});

export async function guardarMonedas(tx: TransactionSql, personajeId: string, m: Monedas) {
  await tx`update personaje set mo_cobre = ${m.cobre}, mo_plata = ${m.plata}, mo_electro = ${m.electro},
    mo_oro = ${m.oro}, mo_platino = ${m.platino}, version = version + 1 where id = ${personajeId}`;
}
