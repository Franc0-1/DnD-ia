// Contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea, como en CI.
import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { crearSala, guardarPerfil, unirseASala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { guardarPersonaje, tirarDadoLibre, tirarDesdeHoja, type Borrador } from "@/modulos/personajes";
import { type Rng } from "@/modulos/reglas";
import { enviarMensaje, saltearTurno, tirarPedida, verMesa } from "./index";
import { ejecutarYEmpezar } from "./iniciativa-de-prueba";

const ficha = (nombre: string, cambios: Partial<Borrador> = {}): Borrador => ({
  nombre,
  raza: "Humano",
  clase: "guerrero",
  nivel: 3,
  xp: 0,
  trasfondo: "",
  alineamiento: "",
  atributos: { fue: 16, des: 14, con: 14, intel: 10, sab: 12, car: 10 },
  pvMax: 40,
  pvActual: 40,
  pvTemp: 0,
  ca: 14,
  velocidad: 30,
  competencias: [],
  rasgos: [],
  equipo: [],
  ataques: ["Espada larga: +5, 1d8+3 cortante"],
  conjuros: [],
  monedas: { cobre: 0, plata: 0, electro: 0, oro: 0, platino: 0 },
  historia: "",
  inspiracion: false,
  ...cambios,
});

/** Un dado que siempre saca lo mismo: 0.92 es un 19 en el d20, 0.99 un 20, 0 un 1. */
const fijo =
  (x: number): Rng =>
  () =>
    x;

describe.skipIf(!process.env.DATABASE_URL)("turnos y poderes inventados (base real)", () => {
  const ana = crypto.randomUUID();
  const beto = crypto.randomUUID();
  let codigo = "";
  let campania = "";

  let n = 0;
  const usar = async (name: string, input: unknown, rng: Rng = fijo(0.5)) =>
    (
      await ejecutarYEmpezar(
        campania,
        { type: "tool_use", id: `toolu_t${n++}`, name, input } as Anthropic.ToolUseBlock,
        rng,
      )
    ).content as string;
  const turnoDe = (nombre: string) =>
    db()`update combate co set turno_idx = array_position(co.orden,
      (select pa.id from participante pa where pa.combate_id = co.id and pa.nombre = ${nombre})) - 1
      where co.campania_id = ${campania} and co.estado = 'activo'`;

  // Ana y Beto contra un goblin, con el turno de Ana. Beto conoce Escudo (un conjuro de reacción).
  beforeEach(async () => {
    await guardarPerfil(ana, "Ana");
    await guardarPerfil(beto, "Beto");
    codigo = await crearSala({ perfilId: ana, nombre: "Turnos", modoMuerte: "suave" });
    await unirseASala(beto, codigo);
    await guardarPersonaje(ana, codigo, ficha("Ana"));
    await guardarPersonaje(beto, codigo, ficha("Beto"));
    campania = (await db()`select id from campania where codigo_sala = ${codigo}`)[0]!.id;
    await usar("iniciar_combate", { enemigos: [{ monstruo: "goblin" }] }, fijo(0.99));
    await turnoDe("Ana");
    // Pegados, para que lleguen con la espada.
    await db()`update participante set pos_x = case when nombre = 'Ana' then 1 else 2 end, pos_y = 1
      where nombre in ('Ana', 'Goblin') and combate_id = (select id from combate where campania_id = ${campania})`;
  });
  afterAll(async () => {
    await db()`delete from campania where duenio_id = ${ana}`;
    await db()`delete from perfil where id in ${db()([ana, beto])}`;
    await db().end();
    delete (globalThis as { sqlDndIa?: unknown }).sqlDndIa;
  });

  it("en el turno de otro no se habla (ni en secreto) ni se tira por las dudas", async () => {
    await enviarMensaje(ana, codigo, "Ataco al goblin");
    for (const secreto of [false, true])
      await expect(enviarMensaje(beto, codigo, "Mato a todos", secreto)).rejects.toThrow(
        /Es el turno de Ana/,
      );
    await expect(tirarDadoLibre(beto, codigo, 20)).rejects.toThrow(/Es el turno de Ana/);
    await expect(tirarDesdeHoja(beto, codigo, { tipo: "habilidad", habilidad: "sigilo" })).rejects.toThrow(
      /Es el turno de Ana/,
    );
    expect((await verMesa(beto, codigo))!.combate!.espera).toEqual({ de: "Ana", reaccion: false });
    expect((await verMesa(ana, codigo))!.combate).toMatchObject({ espera: null, miTurno: true });
    // Mientras juega un enemigo se puede hablar: el DM lo ordena.
    await turnoDe("Goblin");
    await enviarMensaje(beto, codigo, "¡Cuidado!");
  });

  it("con una acción preparada (o un conjuro de reacción) se mete una vez, y queda dicho que es su reacción", async () => {
    await expect(enviarMensaje(beto, codigo, "Le tiro", false, true)).rejects.toThrow(
      /No tenés una reacción/,
    );
    await db()`update personaje set conjuros = '{Escudo}' where campania_id = ${campania} and nombre = 'Beto'`;
    expect((await verMesa(beto, codigo))!.combate!.espera).toEqual({ de: "Ana", reaccion: true });
    await enviarMensaje(beto, codigo, "lanzo Escudo", false, true);
    const [m] =
      await db()`select contenido from mensaje where campania_id = ${campania} order by created_at desc limit 1`;
    expect(m!.contenido).toBe("Con mi reacción: lanzo Escudo");
    await db()`update participante set reaccion = true where nombre = 'Beto'
      and combate_id = (select id from combate where campania_id = ${campania})`;
    await expect(enviarMensaje(beto, codigo, "y otra vez", false, true)).rejects.toThrow(
      /No tenés una reacción/,
    );
  });

  it("a quien no contesta se lo saltea, pero recién a los minutos", async () => {
    await expect(saltearTurno(beto, codigo)).rejects.toThrow(/Todavía no: se puede saltear a Ana/);
    // Sin disparadores: si no, updated_at vuelve a ser ahora.
    await db().begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update combate set updated_at = now() - interval '10 minutes' where campania_id = ${campania}`;
    });
    await db()`update evento set created_at = now() - interval '10 minutes' where campania_id = ${campania}`;
    await db()`update mensaje set created_at = now() - interval '10 minutes' where campania_id = ${campania}`;
    expect((await verMesa(beto, codigo))!.combate!.paraSaltear).toBe(0);
    expect(await saltearTurno(beto, codigo)).toBe(campania);
    // El pedido ya está hecho: el segundo espera.
    await expect(saltearTurno(beto, codigo)).rejects.toThrow(/Todavía no/);
    const [m] =
      await db()`select autor_tipo, contenido from mensaje where campania_id = ${campania} order by created_at desc limit 1`;
    expect(m).toMatchObject({ autor_tipo: "sistema", contenido: expect.stringMatching(/^Ana no contesta/) });
  });

  it("no se pelea con lo que no se tiene: ni armas, ni conjuros, ni daño de más", async () => {
    const ataque = { atacante: "Ana", objetivo: "Goblin" };
    expect(await usar("atacar", { ...ataque, con: "Espada láser", bono: 20, dados: "10d10" })).toMatch(
      /Ana no tiene "Espada láser"/,
    );
    expect(await usar("lanzar_conjuro", { personaje: "Ana", conjuro: "Bola de fuego" })).toMatch(
      /Bola de fuego/,
    );
    expect(await usar("lanzar_conjuro", { personaje: "Ana", conjuro: "Rayo destructor" })).toMatch(
      /no existe/,
    );
    expect((await db()`select 1 from tirada where campania_id = ${campania}`).length).toBe(0);
    // Con lo suyo, valen los números de su hoja aunque el DM pase otros.
    await usar("atacar", { ...ataque, con: "espada larga", bono: 20, dados: "10d10" });
    const [t] = await db()`select datos from tirada where campania_id = ${campania}`;
    expect(t!.datos).toMatchObject({ bono: 5, danio: "1d8+3", con: "Espada larga" });
  });

  it("el daño muestra los dados que salieron y cómo se llega al total", async () => {
    await usar("atacar", { atacante: "Ana", objetivo: "Goblin", con: "espada larga" });
    expect((await verMesa(ana, codigo))!.pendientes[0]).toMatchObject({
      boton: "Atacar a Goblin con Espada larga",
      explica: expect.stringMatching(/^Primero se ve si le pegás\. Tirás un dado de 20 y le sumás 5\./),
    });
    await tirarPedida(ana, codigo, fijo(0.7));
    expect((await verMesa(ana, codigo))!.pendientes[0]).toMatchObject({
      boton: "Tirar el daño de Espada larga",
      explica:
        "¡Le diste a Goblin! Ahora se ve cuánto lo lastimás. Tirás un dado de 8 y le sumás 3: entre 4 y 11 de daño cortante.",
    });
    await tirarPedida(ana, codigo, fijo(0.4));
    const [ultima] = (await verMesa(ana, codigo))!.tiradas;
    expect(ultima!.texto).toMatch(/daño a Goblin con Espada larga: 7 cortante \(1d8 → 4, \+3\) · /);
    expect(ultima!.golpe).toMatchObject({
      quien: "Ana",
      total: 7,
      partes: [{ por: null, dados: [{ caras: 8, valor: 4 }], fijo: 3 }],
    });
  });
});
