// La iniciativa y la salvación de muerte las tira cada jugador con su botón. Contra la base local de Supabase.
import { explicarPedido } from "./herramienta";
import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { crearSala, guardarPerfil, unirseASala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { guardarPersonaje, type Borrador } from "@/modulos/personajes";
import type { Rng } from "@/modulos/reglas";
import {
  ejecutarHerramienta,
  enviarMensaje,
  expulsarJugador,
  moverMiFicha,
  saltearTurno,
  tirarPedida,
  verMesa,
} from "./index";

const fijo =
  (n: number): Rng =>
  () =>
    n;
/** El rng que saca ese número en un d20. */
const d20 = (n: number) => fijo((n - 0.5) / 20);

const ficha = (nombre: string, des: number): Borrador => ({
  nombre,
  raza: "Humano",
  clase: "guerrero",
  nivel: 1,
  xp: 0,
  trasfondo: "Soldado",
  alineamiento: "",
  atributos: { fue: 16, des, con: 14, intel: 10, sab: 12, car: 8 },
  pvMax: 12,
  pvActual: 12,
  pvTemp: 0,
  ca: 16,
  velocidad: 30,
  competencias: [],
  rasgos: [],
  equipo: [],
  ataques: ["Espada larga: +5, 1d8+3 cortante"],
  conjuros: [],
  monedas: { cobre: 0, plata: 0, electro: 0, oro: 0, platino: 0 },
  historia: "",
  inspiracion: false,
});

describe.skipIf(!process.env.DATABASE_URL)("iniciativa y salvación de muerte con botón (base real)", () => {
  const ana = crypto.randomUUID();
  const beto = crypto.randomUUID();
  let codigo = "";
  let campania = "";
  let n = 0;
  const usar = async (name: string, input: unknown = {}, rng: Rng = d20(10)) =>
    (
      await ejecutarHerramienta(
        campania,
        { type: "tool_use", id: `toolu_m${n++}`, name, input } as Anthropic.ToolUseBlock,
        rng,
      )
    ).content as string;
  const mesa = async (quien = ana) => (await verMesa(quien, codigo))!;
  const ultimoMensaje = async () =>
    (
      await db()`select contenido from mensaje where campania_id = ${campania} order by created_at desc limit 1`
    )[0]?.contenido as string | undefined;
  /** Hace de cuenta que pasaron 10 minutos sin que nadie haga nada. */
  const pasaElRato = async () => {
    await db().begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update combate set updated_at = now() - interval '10 minutes' where campania_id = ${campania}`;
    });
    await db()`update evento set created_at = now() - interval '10 minutes' where campania_id = ${campania}`;
    await db()`update mensaje set created_at = now() - interval '10 minutes' where campania_id = ${campania}`;
  };

  beforeEach(async () => {
    await guardarPerfil(ana, "Ana");
    await guardarPerfil(beto, "Beto");
    codigo = await crearSala({ perfilId: ana, nombre: "Muerte", modoMuerte: "reglas" });
    await unirseASala(beto, codigo);
    await guardarPersonaje(ana, codigo, ficha("Ana", 14));
    await guardarPersonaje(beto, codigo, ficha("Beto", 10));
    campania = (await db()`select id from campania where codigo_sala = ${codigo}`)[0]!.id;
  });
  afterAll(async () => {
    await db()`delete from campania where duenio_id = ${ana}`;
    await db()`delete from perfil where id in ${db()([ana, beto])}`;
    await db().end();
    delete (globalThis as { sqlDndIa?: unknown }).sqlDndIa;
  });

  it("nadie actúa hasta que tiran todos; con la última queda el orden y se avisa al DM", async () => {
    // El goblin saca 10 + 2.
    expect(await usar("iniciar_combate", { enemigos: [{ monstruo: "goblin" }] })).toMatch(
      /Que tiren iniciativa Ana, Beto/,
    );
    const m = await mesa();
    expect(m.combate).toMatchObject({ faltanIniciativa: ["Ana", "Beto"], miTurno: false, espera: null });
    expect(m.combate!.participantes.some((p) => p.actual)).toBe(false);
    expect(m.pendientes.find((p) => p.mia)).toMatchObject({ boton: "Tirar iniciativa" });
    expect(await usar("pasar_turno")).toMatch(/falta que tiren iniciativa Ana, Beto/);
    expect(await usar("atacar", { atacante: "Ana", objetivo: "Goblin", con: "Espada larga" })).toMatch(
      /falta que tiren iniciativa/,
    );
    // Otra tirada no la pisa.
    expect(
      await usar("pedir_tirada", { personaje: "Ana", tirada: "sigilo", cd: 10, tipo: "habilidad" }),
    ).not.toMatch(/"pendiente":true/);
    await expect(moverMiFicha(ana, codigo, { x: 2, y: 3 })).rejects.toThrow(/tiren iniciativa/);
    await enviarMensaje(ana, codigo, "¡A las armas!");

    // Ana saca 5 + 2; Beto, 18: empieza él.
    expect(await tirarPedida(ana, codigo, d20(5))).toMatchObject({ avisarDm: false });
    expect((await mesa()).combate!.faltanIniciativa).toEqual(["Beto"]);
    expect(await tirarPedida(beto, codigo, d20(18))).toMatchObject({ avisarDm: true });
    expect(await ultimoMensaje()).toBe(
      "Tiré iniciativa: 18 (dado 18, +0) · Orden: Beto, Goblin, Ana · Empieza Beto",
    );
    expect((await mesa(beto)).combate).toMatchObject({
      faltanIniciativa: null,
      miTurno: true,
      turnoDe: "Beto",
    });
  });

  it("la salvación de muerte explica qué pasa con tres fallos según la sala", () => {
    const texto = (suave: boolean) =>
      explicarPedido({ tipo: "muerte", bono: 0, modo: "normal", suave }).explica;
    expect(texto(false)).toMatch(/tres fallos son el final/);
    expect(texto(true)).toMatch(/en esta sala nadie muere/);
  });

  it("si empieza un enemigo, juega recién cuando el DM pasa el turno (no se lo saltea)", async () => {
    await usar("iniciar_combate", { enemigos: [{ monstruo: "goblin" }] }, d20(20));
    await tirarPedida(ana, codigo, d20(5));
    await tirarPedida(beto, codigo, d20(3));
    expect((await mesa()).combate!.turnoDe).toBe("Goblin");
    const r = JSON.parse(await usar("pasar_turno"));
    expect(r).toMatchObject({ ronda: 1, turno_de: "Ana" });
    expect(r.acciones_enemigos).toHaveLength(1);
  });

  it("al que no contesta le tira el sistema, y si lo sacan de la sala la pelea empieza igual", async () => {
    await usar("iniciar_combate", { enemigos: [{ monstruo: "goblin" }] });
    await tirarPedida(ana, codigo, d20(19));
    await expect(saltearTurno(ana, codigo)).rejects.toThrow(/Todavía no: se puede saltear a Beto/);
    await pasaElRato();
    expect(await saltearTurno(ana, codigo, d20(4))).toBe(campania);
    expect((await mesa()).combate).toMatchObject({ faltanIniciativa: null, miTurno: true });

    await usar("terminar_combate", { motivo: "huyeron" });
    await usar("iniciar_combate", { enemigos: [{ monstruo: "goblin" }] });
    await tirarPedida(ana, codigo, d20(19));
    await expulsarJugador(ana, codigo, beto);
    expect((await mesa()).combate).toMatchObject({ faltanIniciativa: null, miTurno: true });
  });

  /** Beto caído, con ese conteo, y el turno que acaba de llegarle. */
  const betoCaido = async (exitos = 0, fallos = 0) => {
    await usar("iniciar_combate", { enemigos: [{ monstruo: "goblin" }] }, d20(1));
    await tirarPedida(ana, codigo, d20(19));
    await tirarPedida(beto, codigo, d20(15));
    await db()`update personaje set pv_actual = 0, estado = 'inconsciente', exitos_muerte = ${exitos},
      fallos_muerte = ${fallos} where campania_id = ${campania} and nombre = 'Beto'`;
    return JSON.parse(await usar("pasar_turno"));
  };
  const vidaDeBeto = async () =>
    (
      await db()`select pv_actual as pv, estado, exitos_muerte as exitos, fallos_muerte as fallos from personaje
        where campania_id = ${campania} and nombre = 'Beto'`
    )[0]!;

  it("el caído tira su salvación de muerte en su turno, y el DM no lo pasa antes", async () => {
    expect(await betoCaido()).toMatchObject({
      turno_de: "Beto",
      pendiente: expect.stringMatching(/salvación de muerte/),
    });
    const m = await mesa(beto);
    expect(m.combate).toMatchObject({ turnoDe: "Beto", miTurno: false });
    expect(m.pendientes[0]).toMatchObject({ mia: true, boton: "Tirar salvación de muerte" });
    expect(await usar("pasar_turno")).toMatch(/Beto todavía no tiró su salvación de muerte/);
    expect(await tirarPedida(beto, codigo, d20(12))).toMatchObject({ avisarDm: true });
    expect(await ultimoMensaje()).toBe(
      "Tiré salvación de muerte: 12 (dado 12) · éxito · lleva 1 de 3 éxitos y 0 de 3 fallos",
    );
    // Pasa el turno, juega el goblin y le toca a Ana: Beto tiró una sola.
    expect(JSON.parse(await usar("pasar_turno", {}, d20(2)))).toMatchObject({ turno_de: "Ana" });
    expect(await vidaDeBeto()).toMatchObject({ exitos: 1, fallos: 0 });
  });

  it("un 20 lo levanta en su turno, un tercer fallo lo mata y, si lo curan antes, ya no tira", async () => {
    await betoCaido(0, 2);
    await tirarPedida(beto, codigo, d20(20));
    expect(await vidaDeBeto()).toEqual({ pv: 1, estado: "consciente", exitos: 0, fallos: 0 });
    expect((await mesa(beto)).combate).toMatchObject({ miTurno: true });

    await usar("terminar_combate", { motivo: "pausa" });
    await betoCaido(0, 2);
    await usar("curar", { personaje: "Beto", dados: "1d4", motivo: "poción" });
    expect((await mesa(beto)).pendientes).toEqual([]);
    expect((await mesa(beto)).combate).toMatchObject({ miTurno: true });

    await usar("terminar_combate", { motivo: "pausa" });
    await betoCaido(0, 2);
    // El que no contesta: la tira el sistema.
    await pasaElRato();
    await saltearTurno(ana, codigo, d20(5));
    expect(await vidaDeBeto()).toMatchObject({ estado: "muerto" });
    expect(JSON.parse(await usar("pasar_turno", {}, d20(2)))).toMatchObject({ turno_de: "Ana" });
  });
});
