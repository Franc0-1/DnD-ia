// Trampas y acertijos contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea.
import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearSala, guardarPerfil } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { guardarPersonaje, type Borrador } from "@/modulos/personajes";
import { crearRng } from "@/modulos/reglas";
import { ejecutarHerramienta, tirarPedida, verMesa } from "./index";

/** Dados que siempre sacan lo mínimo (0) o lo máximo (1). */
const siempre = (v: 0 | 1) => () => (v ? 0.999 : 0.001);

const lia: Borrador = {
  nombre: "Lía",
  raza: "Humano",
  clase: "guerrero",
  nivel: 1,
  xp: 0,
  trasfondo: "",
  alineamiento: "",
  atributos: { fue: 10, des: 14, con: 12, intel: 10, sab: 10, car: 10 },
  pvMax: 20,
  pvActual: 20,
  pvTemp: 0,
  ca: 14,
  velocidad: 30,
  competencias: [],
  rasgos: [],
  equipo: [],
  ataques: [],
  conjuros: [],
  monedas: { cobre: 0, plata: 0, electro: 0, oro: 0, platino: 0 },
  historia: "",
  inspiracion: false,
};

describe.skipIf(!process.env.DATABASE_URL)("trampas y acertijos (base real)", () => {
  const ana = crypto.randomUUID();
  let codigo = "";
  let campania = "";
  let n = 0;
  const herramienta = async (name: string, input: unknown) => {
    const r = await ejecutarHerramienta(
      campania,
      { type: "tool_use", id: `toolu_a${n++}`, name, input } as Anthropic.ToolUseBlock,
      crearRng(n),
    );
    return { datos: JSON.parse(r.is_error ? "{}" : (r.content as string)), texto: r.content as string };
  };

  beforeAll(async () => {
    await guardarPerfil(ana, "Ana");
    codigo = await crearSala({ perfilId: ana, nombre: "Trampas", modoMuerte: "suave" });
    await guardarPersonaje(ana, codigo, lia);
    campania = (await db()`select id from campania where codigo_sala = ${codigo}`)[0]!.id;
  });

  afterAll(async () => {
    await db()`delete from campania where codigo_sala = ${codigo}`;
    await db()`delete from perfil where id = ${ana}`;
  });

  it("una trampa: oculta para la mesa, cada uno tira su salvación y el servidor aplica el daño", async () => {
    const puesta = await herramienta("poner_trampa", { peligro: "peligrosa", tipo: "Runa de fuego" });
    expect(puesta.datos).toMatchObject({ trampa: "Runa de fuego", salvacion: "des", danio: "2d10 fuego" });
    expect(puesta.datos.cd).toBeGreaterThanOrEqual(12);
    expect(JSON.stringify(await verMesa(ana, codigo))).not.toMatch(/Runa de fuego/);
    expect(
      (await herramienta("marcar_trampa", { trampa: "Foso oculto", estado: "descubierta" })).texto,
    ).toMatch(/Activas: Runa de fuego/);

    expect(
      (await herramienta("disparar_trampa", { trampa: "runa de fuego", personajes: ["Lía"] })).datos,
    ).toEqual({
      trampa: "Runa de fuego",
      pendiente: true,
      tiran: ["Lía"],
    });
    let mesa = (await verMesa(ana, codigo))!;
    expect(mesa.pendientes[0]).toMatchObject({
      mia: true,
      texto: "Salvación de Destreza contra Runa de fuego (d20+2)",
    });
    expect(mesa.tiradas[0]!.texto).toBe("¡Se activó una trampa: Runa de fuego! Tiran su salvación: Lía");

    // Saca 1: falla y recibe todo el daño (2d10 en 1 = 2).
    await tirarPedida(ana, codigo, siempre(0));
    mesa = (await verMesa(ana, codigo))!;
    expect(mesa.tiradas[0]!.texto).toMatch(
      /^Lía tiró Salvación de Destreza contra Runa de fuego: 3 contra \d+ \(dado 1, \+2\) · fallo · 2 de daño fuego, le quedan 18 de 20 PV$/,
    );
    expect(mesa.tiradas[0]).toMatchObject({ dados: [{ caras: 20, valor: 1 }], mia: true }); // el d20 que sacó, para animarlo en la mesa
    expect(
      (await herramienta("disparar_trampa", { trampa: "Runa de fuego", personajes: ["Lía"] })).texto,
    ).toMatch(/No hay ninguna trampa activa/);

    // Una leve que pasa: la mitad de 1d10 en 10 = 5.
    await herramienta("poner_trampa", { peligro: "leve", tipo: "Foso oculto" });
    await herramienta("disparar_trampa", { trampa: "Foso oculto", personajes: ["Lía"] });
    await tirarPedida(ana, codigo, siempre(1));
    expect((await verMesa(ana, codigo))!.tiradas[0]!.texto).toMatch(
      /· la pasa: la mitad del daño · 5 de daño contundente, le quedan 13 de 20 PV$/,
    );
    // Como mucho 3 sin resolver a la vez.
    for (const tipo of ["Hoja oscilante", "Glifo helado", "Dardos envenenados"])
      await herramienta("poner_trampa", { peligro: "leve", tipo });
    expect((await herramienta("poner_trampa", { peligro: "leve" })).texto).toMatch(
      /Ya hay 3 trampas sin resolver/,
    );
    await herramienta("marcar_trampa", { trampa: "Glifo helado", estado: "desarmada" });
    expect((await herramienta("poner_trampa", { peligro: "leve" })).datos.trampa).toBeTruthy();
    const [aviso] = await db()`select contenido from mensaje where campania_id = ${campania}
      order by created_at desc limit 1`;
    expect(aviso!.contenido).toMatch(/^Tiré Salvación de Destreza contra Foso oculto/);
  });

  it("un acertijo: la mesa ve el enunciado y las pistas que dio el DM, nunca la solución", async () => {
    const acertijo = {
      titulo: "La puerta de las tres lunas",
      enunciado: "Tres lunas talladas: llena, menguante y nueva. Debajo: «Muéstrame lo que no se ve».",
      solucion: "Tocar la luna nueva",
      pistas: ["La luna nueva no se ve en el cielo", "Una de las lunas está pulida por el uso"],
    };
    expect((await herramienta("plantear_acertijo", acertijo)).datos).toMatchObject({
      acertijo: acertijo.titulo,
      pistas: 2,
    });
    expect((await herramienta("plantear_acertijo", acertijo)).texto).toMatch(/Ya hay un acertijo abierto/);
    let mesa = (await verMesa(ana, codigo))!;
    expect(mesa.acertijo).toEqual({ titulo: acertijo.titulo, enunciado: acertijo.enunciado, pistas: [] });
    expect(JSON.stringify(mesa)).not.toMatch(/Tocar la luna nueva|pulida/);

    expect((await herramienta("dar_pista", {})).datos).toMatchObject({
      pista: acertijo.pistas[0],
      quedan: 1,
    });
    await herramienta("dar_pista", {});
    expect((await herramienta("dar_pista", {})).texto).toMatch(/Ya diste todas las pistas/);
    mesa = (await verMesa(ana, codigo))!;
    expect(mesa.acertijo!.pistas).toEqual(acertijo.pistas);

    await herramienta("cerrar_acertijo", { resuelto: true });
    mesa = (await verMesa(ana, codigo))!;
    expect(mesa.acertijo).toBeNull();
    expect(mesa.tiradas[0]!.texto).toBe(
      `¡Resolvieron el acertijo ${acertijo.titulo}! Era: ${acertijo.solucion}`,
    );
    expect((await herramienta("dar_pista", {})).texto).toMatch(/No hay ningún acertijo abierto/);
  });
});
