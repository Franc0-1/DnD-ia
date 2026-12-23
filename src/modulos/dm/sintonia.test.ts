// La sintonía con los objetos mágicos. Contra la base local.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearSala, guardarPerfil } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { objetoDeCampania, ponerEnInventario } from "./herramienta";
import { cambiarSintonia, guardarPersonaje, verHoja } from "@/modulos/personajes";

describe.skipIf(!process.env.DATABASE_URL)("sintonía (base real)", () => {
  const ana = crypto.randomUUID();
  let codigo = "";
  let campania = "";
  const ids: Record<string, string> = {};
  const cambiar = (nombre: string, si = true) => cambiarSintonia(ana, codigo, ids[nombre]!, si);

  beforeAll(async () => {
    await guardarPerfil(ana, "Ana");
    codigo = await crearSala({ perfilId: ana, nombre: "Sintonía", modoMuerte: "reglas" });
    await guardarPersonaje(ana, codigo, {
      nombre: "Ana",
      raza: "Humano",
      clase: "guerrero",
      nivel: 5,
      xp: 6500,
      trasfondo: "Soldado",
      alineamiento: "",
      atributos: { fue: 16, des: 14, con: 14, intel: 10, sab: 12, car: 10 },
      pvMax: 40,
      pvActual: 40,
      pvTemp: 0,
      ca: 12,
      velocidad: 30,
      competencias: [],
      rasgos: [],
      equipo: [],
      ataques: [],
      conjuros: [],
      monedas: { cobre: 0, plata: 0, electro: 0, oro: 0, platino: 0 },
      historia: "",
      inspiracion: false,
    });
    campania = (await db()`select id from campania where codigo_sala = ${codigo}`)[0]!.id;
    const [p] = await db()`select id from personaje where campania_id = ${campania}`;
    await db().begin(async (tx) => {
      for (const n of [
        "Capa de protección",
        "Anillo de protección",
        "Piedra de la suerte",
        "Gafas de la noche",
        "Varita de bolas de fuego",
        "Botas élficas",
      ]) {
        ids[n] = (await objetoDeCampania(tx, campania, n, "magico")).id;
        await ponerEnInventario(tx, p!.id, ids[n]!, 1);
      }
    });
  });
  afterAll(async () => {
    await db()`delete from campania where duenio_id = ${ana}`;
    await db()`delete from perfil where id = ${ana}`;
    await db().end();
    delete (globalThis as { sqlDndIa?: unknown }).sqlDndIa;
  });

  it("sin sintonía no hacen nada; con ella suman, y hasta tres", async () => {
    let h = (await verHoja(ana, codigo))!;
    expect(h.ca).toBe(12);
    expect(h.sintonias).toHaveLength(5);
    expect(h.lleva.find((x) => x.startsWith("Capa"))).toContain("sin sintonizar, no hace nada");
    expect((await cambiar("Capa de protección")).ca).toBe(13);
    expect((await cambiar("Anillo de protección")).ca).toBe(14);
    await expect(cambiar("Varita de bolas de fuego")).rejects.toThrow("quien lanza conjuros");
    await expect(cambiar("Botas élficas")).rejects.toThrow("no pide sintonía");
    await cambiar("Piedra de la suerte");
    await expect(cambiar("Gafas de la noche")).rejects.toThrow("Ya hay sintonía con 3");
    expect((await cambiar("Capa de protección", false)).ca).toBe(13);
    await cambiar("Gafas de la noche");
    h = (await verHoja(ana, codigo))!;
    expect(h.sintonias.filter((x) => x.sintonizado)).toHaveLength(3);
    expect(h.lleva.find((x) => x.startsWith("Gafas"))).not.toContain("sin sintonizar");
  });

  it("en plena pelea no", async () => {
    await db()`insert into combate (campania_id, orden) values (${campania}, '{}')`;
    await expect(cambiar("Gafas de la noche", false)).rejects.toThrow("combate");
  });
});
