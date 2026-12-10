// El mapa del mundo contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea.
import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearSala, guardarPerfil } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { crearLlmFalso } from "@/modulos/ia";
import { crearRng } from "@/modulos/reglas";
import { guardarBibliaDePrueba } from "./biblia-prueba";
import { ejecutarHerramienta, prepararLugares, verMesa, verMundo } from "./index";
import { textoMundo } from "./mundo";

const lugares = {
  lugares: [
    {
      nombre: "Puerto Grisal",
      tipo: "puerto",
      bioma: "costa",
      descripcion: "Casas de pescadores.",
      x: 4,
      y: 12,
    },
    { nombre: "Faro Roto", tipo: "torre", bioma: "rocoso", descripcion: "Una torre sin luz.", x: 2, y: 3 },
    { nombre: "Bosque Gris", tipo: "claro", bioma: "bosque", descripcion: "Árboles altos.", x: 14, y: 9 },
    { nombre: "Cueva del Eco", tipo: "cueva", bioma: "rocoso", descripcion: "Una boca oscura.", x: 26, y: 4 },
    // Repetido: se ignora.
    { nombre: "faro roto", tipo: "torre", bioma: "rocoso", descripcion: "Otra.", x: 9, y: 9 },
  ],
  // Falta el camino a la cueva: lo agrega solo.
  caminos: [
    { desde: "Puerto Grisal", hasta: "Faro Roto" },
    { desde: "Puerto Grisal", hasta: "Bosque Gris" },
    { desde: "Bosque Gris", hasta: "No existe" },
  ],
};

describe.skipIf(!process.env.DATABASE_URL)("mapa del mundo (base real)", () => {
  const ana = crypto.randomUUID();
  let codigo = "";
  let campania = "";
  let n = 0;
  const herramienta = async (name: string, input: unknown) => {
    const r = await ejecutarHerramienta(
      campania,
      { type: "tool_use", id: `toolu_m${n++}`, name, input } as Anthropic.ToolUseBlock,
      crearRng(n),
    );
    return { datos: JSON.parse(r.is_error ? "{}" : (r.content as string)), texto: r.content as string };
  };

  beforeAll(async () => {
    await guardarPerfil(ana, "Ana");
    codigo = await crearSala({ perfilId: ana, nombre: "Mapa", modoMuerte: "suave" });
    campania = (await db()`select id from campania where codigo_sala = ${codigo}`)[0]!.id;
  });

  afterAll(async () => {
    await db()`delete from campania where codigo_sala = ${codigo}`;
    await db()`delete from perfil where id = ${ana}`;
  });

  it("sin biblia no gasta; si la IA falla, espera antes de volver a intentar", async () => {
    const sinBiblia = crearLlmFalso([]);
    await prepararLugares(sinBiblia.llm, campania);
    expect(sinBiblia.peticiones).toHaveLength(0);

    await guardarBibliaDePrueba(campania);
    const mala = crearLlmFalso([{ objeto: { lugares: [] } }, { objeto: lugares }]);
    await prepararLugares(mala.llm, campania);
    await prepararLugares(mala.llm, campania);
    expect(mala.quedan()).toBe(1);
    expect(await verMundo(campania)).toBeNull();
    await db()`delete from evento where campania_id = ${campania} and tipo = 'mapa_error'`;
  });

  it("arma los lugares desde la biblia una sola vez; el grupo ve solo lo que conoce", async () => {
    const ia = crearLlmFalso([{ objeto: lugares }]);
    await Promise.all([prepararLugares(ia.llm, campania), prepararLugares(ia.llm, campania)]);
    await prepararLugares(ia.llm, campania);
    expect(ia.peticiones).toHaveLength(1);

    const [{ n: cuantos }] =
      (await db()`select count(*)::int as n from ubicacion where campania_id = ${campania}`) as unknown as [
        { n: number },
      ];
    expect(cuantos).toBe(4);
    const mundo = (await verMundo(campania))!;
    // Están en el primero; sus vecinos aparecen como «?», sin nombre; la cueva ni asoma.
    expect(mundo.lugares).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ nombre: "Puerto Grisal", aca: true, descripcion: "Casas de pescadores." }),
        expect.objectContaining({ nombre: null, tipo: null, aca: false }),
      ]),
    );
    expect(mundo.lugares).toHaveLength(3);
    const texto = JSON.stringify(await verMesa(ana, codigo));
    expect(texto).not.toMatch(/Faro Roto|Bosque Gris|Cueva del Eco|Una torre sin luz/);
    expect(mundo.suelo.filter((s) => s === -1).length).toBeGreaterThan(mundo.suelo.length / 2);
    // El DM sí lo ve entero.
    expect(await textoMundo(db(), campania)).toMatch(
      /está en Puerto Grisal \(puerto\)\. Caminos desde acá a: Faro Roto \(sin visitar\), Bosque Gris \(sin visitar\)/,
    );
  });

  it("viajar destapa el lugar; anotar_lugar agrega uno nuevo con su camino", async () => {
    expect((await herramienta("viajar", { lugar: "Atlántida" })).texto).toMatch(
      /No hay ningún lugar "Atlántida"/,
    );
    const viaje = await herramienta("viajar", { lugar: "bosque gris" });
    expect(viaje.datos).toMatchObject({ llegaron: "Bosque Gris", descripcion: "Árboles altos." });
    expect(viaje.datos.caminos_a).toEqual(expect.arrayContaining(["Puerto Grisal", "Cueva del Eco"]));
    const mundo = (await verMundo(campania))!;
    expect(mundo.lugares.find((l) => l.aca)).toMatchObject({ nombre: "Bosque Gris" });
    expect(mundo.lugares.filter((l) => l.nombre)).toHaveLength(2);
    // El camino del puerto al bosque, para que los muñecos caminen por ahí.
    expect(mundo.caminos.some((c) => c.at(-1)!.x === mundo.lugares.find((l) => l.aca)!.x)).toBe(true);

    expect(
      (
        await herramienta("anotar_lugar", {
          nombre: "Puerto Grisal",
          tipo: "pueblo",
          bioma: "llanura",
          descripcion: "x",
          cerca_de: "Bosque Gris",
        })
      ).texto,
    ).toMatch(/ya está en el mapa/);
    const nuevo = await herramienta("anotar_lugar", {
      nombre: "Molino Viejo",
      tipo: "pueblo",
      bioma: "llanura",
      descripcion: "Un molino que cruje.",
      cerca_de: "Bosque Gris",
      direccion: "sur",
    });
    expect(nuevo.datos).toEqual({ lugar: "Molino Viejo", camino_desde: "Bosque Gris" });
    expect((await verMundo(campania))!.lugares.filter((l) => !l.nombre)).toHaveLength(3);
  });
});
