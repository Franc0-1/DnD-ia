import "server-only";
import { z } from "zod";
import { crearTrampa, PELIGROS, tirar, TRAMPAS, type Trampa } from "@/modulos/reglas";
import { revisarFinDelCombate } from "./combate";
import {
  bonoDe,
  daniarPersonaje,
  ErrorHerramienta,
  fallaSola,
  herramienta,
  nombrePersonaje,
  modoPorRasgos,
  normalizar,
  pedirTirada,
  personaje,
  type Contexto,
} from "./herramienta";

/** La trampa activa (oculta o descubierta) con ese nombre; si hay dos iguales, la última. */
async function trampaActiva(c: Contexto, nombre: string) {
  const filas = await c.tx`select id, nombre, datos, estado from trampa
    where campania_id = ${c.campaniaId} and estado in ('oculta', 'descubierta')
    order by created_at desc for update`;
  const t = filas.find((f) => normalizar(f.nombre) === normalizar(nombre));
  if (!t) {
    const nombres = filas.map((f) => f.nombre).join(", ") || "ninguna";
    throw new ErrorHerramienta(`No hay ninguna trampa activa llamada "${nombre}". Activas: ${nombres}.`);
  }
  return t as unknown as { id: string; nombre: string; datos: Trampa; estado: string };
}

/** Para que las trampas sean una sorpresa y no un campo minado. */
const MAX_ACTIVAS = 3;

const nombreTrampa = z.string().min(1).max(80).describe("El nombre que devolvió poner_trampa");

/** Herramientas del DM para trampas: el servidor decide los números; los jugadores tiran sus salvaciones. */
export const HERRAMIENTAS_TRAMPAS = [
  herramienta(
    "poner_trampa",
    "Esconde una trampa donde están (un pasillo, una puerta, un cofre). El servidor decide la CD y el daño según el peligro y el nivel del grupo, y te los devuelve. Los jugadores no la ven: si alguien busca, pedí Percepción o Investigación contra la CD; si la encuentra, usá marcar_trampa. Si alguien la activa, usá disparar_trampa.",
    z.object({
      peligro: z
        .enum(PELIGROS)
        .describe(
          "leve: un susto; peligrosa: puede dejar a alguien en el piso; mortal: para el final de una mazmorra",
        ),
      tipo: z
        .enum(TRAMPAS.map((t) => t.nombre) as [string, ...string[]])
        .optional()
        .describe("Cuál, si la escena lo pide; si no, sale una al azar"),
    }),
    async (c, e) => {
      const activas = await c.tx`select nombre from trampa
        where campania_id = ${c.campaniaId} and estado in ('oculta', 'descubierta')`;
      if (activas.length >= MAX_ACTIVAS)
        throw new ErrorHerramienta(
          `Ya hay ${activas.length} trampas sin resolver (${activas.map((t) => t.nombre).join(", ")}). Usá esas antes de poner otra: pocas trampas sorprenden más.`,
        );
      const [{ nivel }] = (await c.tx`select coalesce(max(nivel), 1) as nivel from personaje
        where campania_id = ${c.campaniaId} and estado <> 'muerto'`) as unknown as [{ nivel: number }];
      const t = crearTrampa(e.peligro, nivel, c.rng, e.tipo);
      await c.tx`insert into trampa (campania_id, nombre, datos)
        values (${c.campaniaId}, ${t.nombre}, ${c.tx.json(t as never)})`;
      return {
        trampa: t.nombre,
        salvacion: t.salvacion,
        cd: t.cd,
        danio: `${t.danio} ${t.tipo}`,
        para_encontrarla: `Percepción o Investigación CD ${t.cd}`,
        para_desarmarla: `Destreza CD ${t.cd}`,
      };
    },
  ),
  herramienta(
    "disparar_trampa",
    "Se activa una trampa: a cada personaje que alcanza le pide una salvación. La tira cada jugador desde su panel y el servidor aplica el daño (la mitad si la pasa). Narrá cómo se activa y terminá ahí; los resultados te llegan como mensajes.",
    z.object({
      trampa: nombreTrampa,
      personajes: z.array(nombrePersonaje).min(1).max(8).describe("Los que quedan en el área"),
    }),
    async (c, e) => {
      const t = await trampaActiva(c, e.trampa);
      const tiran: string[] = [];
      const fallanSolos: string[] = [];
      for (const nombre of new Set(e.personajes)) {
        const p = await personaje(c, nombre);
        // El paralizado o aturdido no tira: falla y recibe todo el daño.
        const porque = fallaSola(p, t.datos.salvacion);
        if (porque) {
          const r = await daniarPersonaje(c, p, Math.max(0, tirar(t.datos.danio, c.rng).total), t.datos.tipo);
          const texto = `${p.nombre} no puede esquivar ${t.nombre} (${porque}): falla la salvación · ${r.danio} de daño ${t.datos.tipo}, ${r.vida.estado === "consciente" ? `le quedan ${r.vida.pv} de ${r.vida.pvMax} PV` : `queda ${r.vida.estado}`}`;
          await c.tx`insert into evento (campania_id, tipo, actor, datos) values (${c.campaniaId}, 'tiro', ${p.id},
            ${c.tx.json({ texto, exito: false })})`;
          fallanSolos.push(texto);
          continue;
        }
        const { nombre: tirada, bono } = await bonoDe(c, p, {
          tipo: "salvacion",
          atributo: t.datos.salvacion,
        });
        await pedirTirada(c, p.id, {
          tipo: "salvacion",
          nombre: tirada,
          bono,
          cd: t.datos.cd,
          modo: modoPorRasgos(p, t.datos.salvacion, "normal", true),
          contra: t.nombre,
          danio: t.datos.danio,
          tipoDanio: t.datos.tipo,
        });
        tiran.push(p.nombre);
      }
      await c.tx`update trampa set estado = 'disparada', updated_at = now() where id = ${t.id}`;
      const fin = fallanSolos.length > 0 && (await revisarFinDelCombate(c));
      return {
        trampa: t.nombre,
        pendiente: tiran.length > 0,
        tiran,
        ...(fallanSolos.length && { fallan_solos: fallanSolos }),
        ...(fin && { fin_del_combate: fin }),
      };
    },
  ),
  herramienta(
    "marcar_trampa",
    "Alguien encontró una trampa (pasó la prueba para encontrarla) o la desarmó (pasó la de Destreza).",
    z.object({ trampa: nombreTrampa, estado: z.enum(["descubierta", "desarmada"]) }),
    async (c, e) => {
      const t = await trampaActiva(c, e.trampa);
      await c.tx`update trampa set estado = ${e.estado}, updated_at = now() where id = ${t.id}`;
      return { trampa: t.nombre, estado: e.estado };
    },
  ),
];
