// Contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea, como en CI.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { crearSala, guardarPerfil, unirseASala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { crearLlmFalso, respuestaTexto, type Llm } from "@/modulos/ia";
import { guardarPersonaje, type Borrador } from "@/modulos/personajes";
import { guardarBibliaDePrueba } from "./biblia-prueba";
import { enviarMensaje, procesarMesa } from "./index";

const ficha = (nombre: string): Borrador => ({
  nombre,
  raza: "Humano",
  clase: "guerrero",
  nivel: 1,
  xp: 0,
  trasfondo: "",
  alineamiento: "",
  atributos: { fue: 12, des: 12, con: 12, intel: 10, sab: 10, car: 10 },
  pvMax: 10,
  pvActual: 10,
  pvTemp: 0,
  ca: 12,
  velocidad: 30,
  competencias: [],
  rasgos: [],
  monedas: { cobre: 0, plata: 0, electro: 0, oro: 0, platino: 0 },
  historia: "",
  inspiracion: false,
});

const NOMBRES = ["Ana", "Beto", "Caro", "Dani", "Eli", "Fede"];
const opciones = { ventanaMs: 200 };

describe.skipIf(!process.env.DATABASE_URL)("mesa: un turno a la vez (base real)", () => {
  const jugadores = NOMBRES.map(() => crypto.randomUUID());
  let codigo = "";
  let campania = "";

  const turnos = async () =>
    (await db()`select estado from turno where campania_id = ${campania} order by created_at`).map(
      (t) => t.estado,
    );
  const publicados = async () =>
    (await db()`select autor_tipo, contenido from mensaje where campania_id = ${campania} and autor_tipo <> 'jugador'
      order by created_at`) as unknown as { autor_tipo: string; contenido: string }[];

  beforeAll(async () => {
    for (const [i, id] of jugadores.entries()) await guardarPerfil(id, NOMBRES[i]!);
    codigo = await crearSala({ perfilId: jugadores[0]!, nombre: "La mesa", modoMuerte: "suave" });
    for (const [i, id] of jugadores.entries()) {
      await unirseASala(id, codigo);
      await guardarPersonaje(id, codigo, ficha(`${NOMBRES[i]} la valiente`));
    }
    campania = (await db()`select id from campania where codigo_sala = ${codigo}`)[0]!.id;
    await guardarBibliaDePrueba(campania);
  });

  beforeEach(async () => {
    await db()`delete from mensaje where campania_id = ${campania}`;
    await db()`delete from turno where campania_id = ${campania}`;
  });

  afterAll(async () => {
    await db()`delete from campania where duenio_id = ${jugadores[0]!}`;
    await db()`delete from perfil where id in ${db()(jugadores)}`;
    await db().end();
    delete (globalThis as { sqlDndIa?: unknown }).sqlDndIa;
  });

  it("6 mensajes a la vez generan una sola respuesta que los ve a todos", async () => {
    // Una sola respuesta guionada: si corrieran dos turnos, el segundo fallaría.
    const { llm, peticiones } = crearLlmFalso([respuestaTexto("Los seis entran a la cripta.")]);
    const corridos = await Promise.all(
      jugadores.map(async (id, i) => {
        await enviarMensaje(id, codigo, `Yo, ${NOMBRES[i]}, entro`);
        return procesarMesa(llm, campania, opciones);
      }),
    );

    expect(corridos.reduce((a, b) => a + b)).toBe(1);
    expect(await turnos()).toEqual(["terminado"]);
    expect(await publicados()).toEqual([{ autor_tipo: "dm", contenido: "Los seis entran a la cripta." }]);
    const pedido = JSON.stringify((peticiones[0] as { messages: unknown }).messages);
    for (const n of NOMBRES) expect(pedido).toContain(`${n} la valiente: Yo, ${n}, entro`);
    const sueltos =
      await db()`select count(*) from mensaje where campania_id = ${campania} and turno_id is null`;
    expect(Number(sueltos[0]!.count)).toBe(0);
  });

  it("un turno colgado sin latido se libera solo y la mesa sigue", async () => {
    await db()`insert into turno (campania_id, updated_at) values (${campania}, now() - interval '3 minutes')`;
    await enviarMensaje(jugadores[1]!, codigo, "¿Hola?");
    const { llm } = crearLlmFalso([respuestaTexto("Acá estoy.")]);

    expect(await procesarMesa(llm, campania, opciones)).toBe(1);
    expect(await turnos()).toEqual(["fallido", "terminado"]);
  });

  it("un turno vivo no se toca: el otro proceso no hace nada", async () => {
    await db()`insert into turno (campania_id) values (${campania})`;
    await enviarMensaje(jugadores[1]!, codigo, "¿Hola?");
    expect(await procesarMesa(crearLlmFalso([]).llm, campania, opciones)).toBe(0);
    expect(await turnos()).toEqual(["en_curso"]);
  });

  it("lo que llega durante un turno se responde en el siguiente", async () => {
    const { llm: guion } = crearLlmFalso([respuestaTexto("Primero."), respuestaTexto("Segundo.")]);
    let primera = true;
    const llm: Llm = {
      ...guion,
      async enviar(p) {
        if (primera) {
          primera = false;
          // Otro jugador escribe mientras el DM piensa; su propio procesarMesa no consigue el turno.
          await enviarMensaje(jugadores[2]!, codigo, "¡Esperen!");
          expect(await procesarMesa(guion, campania, opciones)).toBe(0);
        }
        return guion.enviar(p);
      },
    };
    await enviarMensaje(jugadores[0]!, codigo, "Abro la puerta");

    expect(await procesarMesa(llm, campania, opciones)).toBe(2);
    expect((await publicados()).map((m) => m.contenido)).toEqual(["Primero.", "Segundo."]);
  });

  it("si la IA falla, el turno queda fallido con un aviso y el siguiente mensaje funciona", async () => {
    await enviarMensaje(jugadores[0]!, codigo, "Abro la puerta");
    expect(await procesarMesa(crearLlmFalso([]).llm, campania, opciones)).toBe(1);
    expect(await turnos()).toEqual(["fallido"]);
    expect((await publicados())[0]).toMatchObject({ autor_tipo: "sistema" });

    await enviarMensaje(jugadores[0]!, codigo, "Abro la puerta otra vez");
    await procesarMesa(crearLlmFalso([respuestaTexto("Se abre.")]).llm, campania, opciones);
    expect(await turnos()).toEqual(["fallido", "terminado"]);
  });

  it("sin personaje no se le puede hablar al DM", async () => {
    await expect(enviarMensaje(crypto.randomUUID(), codigo, "Hola")).rejects.toThrow(/personaje/);
    await expect(enviarMensaje(jugadores[0]!, codigo, "   ")).rejects.toThrow(/caracteres/);
  });
});
