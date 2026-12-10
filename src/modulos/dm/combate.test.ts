// Contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea, como en CI.
import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearSala, guardarPerfil, unirseASala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { guardarPersonaje, type Borrador } from "@/modulos/personajes";
import { crearRng } from "@/modulos/reglas";
import { pvAproximado, verCombate } from "./combate";
import { ejecutarHerramienta, tirarPedida, verMesa } from "./index";

describe("vida aproximada de los enemigos", () => {
  it("ileso, herido, muy herido y caído", () => {
    expect([pvAproximado(7, 7), pvAproximado(4, 7), pvAproximado(3, 7), pvAproximado(0, 7)]).toEqual([
      "ileso",
      "herido",
      "muy herido",
      "caído",
    ]);
  });
});

const ficha = (nombre: string, pv = 12): Borrador => ({
  nombre,
  raza: "Humano",
  clase: "guerrero",
  nivel: 1,
  xp: 0,
  trasfondo: "",
  alineamiento: "",
  atributos: { fue: 16, des: 12, con: 14, intel: 10, sab: 10, car: 10 },
  pvMax: pv,
  pvActual: pv,
  pvTemp: 0,
  ca: 16,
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

const NOMBRES = ["Ana", "Beto", "Caro", "Dani", "Eli", "Fede"];

describe.skipIf(!process.env.DATABASE_URL)("combate (base real)", () => {
  const jugadores = NOMBRES.map(() => crypto.randomUUID());
  const solo = crypto.randomUUID();
  const salas: string[] = [];
  let n = 0;
  const herramienta = async (campania: string, name: string, input: unknown, rng = crearRng(n)) => {
    const r = await ejecutarHerramienta(
      campania,
      { type: "tool_use", id: `toolu_c${n++}`, name, input } as Anthropic.ToolUseBlock,
      rng,
    );
    return {
      error: r.is_error === true,
      datos: JSON.parse(r.is_error ? "{}" : (r.content as string)),
      texto: r.content,
    };
  };
  const campaniaDe = async (codigo: string) =>
    (await db()`select id from campania where codigo_sala = ${codigo}`)[0]!.id as string;

  beforeAll(async () => {
    for (const [i, id] of jugadores.entries()) await guardarPerfil(id, NOMBRES[i]!);
    await guardarPerfil(solo, "Solo");
  });

  afterAll(async () => {
    for (const codigo of salas) await db()`delete from campania where codigo_sala = ${codigo}`;
    await db()`delete from perfil where id = any(${[...jugadores, solo]}::uuid[])`;
    await db().end();
    delete (globalThis as { sqlDndIa?: unknown }).sqlDndIa;
  });

  it("6 personajes contra 4 goblins: se pelea por turnos y termina solo, con XP", async () => {
    const codigo = await crearSala({ perfilId: jugadores[0]!, nombre: "Goblins", modoMuerte: "suave" });
    salas.push(codigo);
    for (const [i, id] of jugadores.entries()) {
      if (i > 0) await unirseASala(id, codigo);
      await guardarPersonaje(id, codigo, ficha(NOMBRES[i]!));
    }
    const campania = await campaniaDe(codigo);
    const rng = crearRng(42);

    const inicio = await herramienta(
      campania,
      "iniciar_combate",
      { enemigos: [{ monstruo: "goblins", cantidad: 4 }] },
      rng,
    );
    expect(inicio.error).toBe(false);
    expect(inicio.datos.orden).toHaveLength(10);
    expect(NOMBRES).toContain(inicio.datos.turno_de);
    expect(
      (await herramienta(campania, "iniciar_combate", { enemigos: [{ monstruo: "lobo" }] })).texto,
    ).toMatch(/Ya hay un combate/);

    // Lo que haría el DM: el que tiene el turno ataca al primer goblin en pie, su jugador tira el ataque
    // (y el daño si pega), y el DM pasa el turno.
    const pendiente = async () =>
      (await db()`select tipo from tirada where campania_id = ${campania} and estado = 'pendiente'`)[0]?.tipo;
    let estado = inicio.datos;
    let ganaron = false;
    for (let vuelta = 0; !estado.fin && vuelta < 100; vuelta++) {
      const combate = (await verCombate(campania))!;
      expect(combate.turnoDe).toBe(estado.turno_de);
      const objetivo = combate.participantes.find((p) => p.enemigo && p.pv > 0)!;
      const golpe = await herramienta(
        campania,
        "atacar",
        { atacante: estado.turno_de, objetivo: objetivo.nombre, bono: 5, dados: "1d8+3", tipo: "cortante" },
        rng,
      );
      expect(golpe.datos).toMatchObject({ pendiente: true, tirada: `ataque a ${objetivo.nombre} (d20+5)` });
      const jugador = jugadores[NOMBRES.indexOf(estado.turno_de)]!;
      expect(await tirarPedida(jugador, codigo, rng)).not.toHaveProperty("aviso");
      if ((await pendiente()) === "danio") await tirarPedida(jugador, codigo, rng);
      expect(await pendiente()).toBeUndefined();
      if (!(await verCombate(campania))) {
        ganaron = true;
        break;
      }
      const paso = await herramienta(campania, "pasar_turno", {}, rng);
      expect(paso.error).toBe(false);
      estado = paso.datos;
    }

    expect(ganaron).toBe(true);
    const [ultimo] = await db()`select datos from evento where campania_id = ${campania} and tipo = 'tiro'
      order by created_at desc limit 1`;
    expect(ultimo!.datos.texto).toMatch(/· cae · ¡Ganaron el combate! 33 XP cada uno$/);
    expect(await verCombate(campania)).toBeNull();
    const xp = await db()`select xp from personaje where campania_id = ${campania} and estado <> 'muerto'`;
    expect(xp.every((p) => p.xp === 33)).toBe(true);
  });

  it("los jugadores ven el orden y si un enemigo está herido, sin sus PV", async () => {
    const codigo = await crearSala({ perfilId: solo, nombre: "Uno contra uno", modoMuerte: "suave" });
    salas.push(codigo);
    await guardarPersonaje(solo, codigo, ficha("Solo"));
    const campania = await campaniaDe(codigo);

    expect(
      (await herramienta(campania, "iniciar_combate", { enemigos: [{ monstruo: "dragón" }] })).texto,
    ).toMatch(/no está en el catálogo.*Ogro/);
    await herramienta(campania, "iniciar_combate", { enemigos: [{ monstruo: "Goblin" }] });
    const mesa = (await verMesa(solo, codigo))!;
    expect(mesa.combate!.participantes.find((p) => p.enemigo)).toMatchObject({
      nombre: "Goblin",
      pv: null,
      estado: "ileso",
    });
    expect(mesa.combate!.participantes.find((p) => !p.enemigo)).toMatchObject({
      nombre: "Solo",
      pv: "12/12",
    });

    // Si el personaje solo pasa, el goblin termina tumbándolo: con todos los personajes caídos es derrota.
    let fin = null;
    for (let vuelta = 0; !fin && vuelta < 50; vuelta++) {
      fin = (await herramienta(campania, "pasar_turno", {})).datos.fin;
    }
    expect(fin).toEqual({ resultado: "derrota" });
    const [p] = await db()`select estado from personaje where campania_id = ${campania}`;
    expect(p!.estado).toBe("inconsciente");
  });
});
