// Contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea, como en CI.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { crearSala, guardarPerfil, unirseASala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { crearLlmFalso, respuestaHerramientas, respuestaTexto, type Llm } from "@/modulos/ia";
import { guardarPersonaje, type Borrador } from "@/modulos/personajes";
import { guardarBibliaDePrueba } from "./biblia-prueba";
import {
  enviarMensaje,
  procesarMesa,
  proponerVotacion,
  reintentarTurno,
  verCronica,
  verMesa,
  votar,
} from "./index";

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
  equipo: [],
  ataques: [],
  conjuros: [],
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

  it("un mensaje secreto le llega al DM marcado como secreto", async () => {
    const { llm, peticiones } = crearLlmFalso([respuestaTexto("Seguís adelante.")]);
    await enviarMensaje(jugadores[0]!, codigo, "Me guardo la gema sin decir nada", true);
    await procesarMesa(llm, campania, opciones);
    expect(JSON.stringify((peticiones[0] as { messages: unknown }).messages)).toContain(
      `${NOMBRES[0]} la valiente (en secreto, solo a vos): Me guardo la gema sin decir nada`,
    );
    // Si solo hubo secretos de un jugador, la respuesta queda solo para él.
    const [r] = await db()`select m.destinatario_id = p.id as para_el from mensaje m
      join personaje p on p.perfil_id = ${jugadores[0]!} and p.campania_id = m.campania_id
      where m.campania_id = ${campania} and m.autor_tipo = 'dm'`;
    expect(r).toEqual({ para_el: true });
  });

  it("un secreto y un mensaje público van en turnos separados, y lo que pasa en el privado no se filtra", async () => {
    const ana = `${NOMBRES[0]} la valiente`;
    const { llm, peticiones } = crearLlmFalso([
      respuestaHerramientas(
        {
          id: "toolu_s1",
          nombre: "dar_objeto",
          input: { personaje: ana, objeto: "Gema roja", tipo: "tesoro" },
        },
        {
          id: "toolu_s2",
          nombre: "pedir_tirada",
          input: { personaje: ana, tirada: "juego_de_manos", cd: 12 },
        },
      ),
      respuestaTexto("Nadie te ve guardarla."),
      respuestaTexto("La puerta cruje."),
    ]);
    await enviarMensaje(jugadores[0]!, codigo, "Me guardo la gema", true);
    await enviarMensaje(jugadores[1]!, codigo, "Abro la puerta");
    expect(await procesarMesa(llm, campania, opciones)).toBe(2);

    const pedidos = peticiones.map((p) => JSON.stringify((p as { messages: unknown }).messages));
    expect(pedidos[0]).toContain("(en secreto, solo a vos): Me guardo la gema");
    expect(pedidos[0]).not.toContain("Abro la puerta");
    // El DM recuerda el secreto en su historial, pero el pedido nuevo es solo el público.
    const delPublico = (peticiones[2] as { messages: { content: unknown }[] }).messages
      .map((m) => JSON.stringify(m.content))
      .filter((c) => c.includes("Abro la puerta"));
    expect(delPublico).toHaveLength(1);
    expect(delPublico[0]).not.toContain("Me guardo la gema");
    const respuestas = await db()`select contenido, destinatario_id is not null as secreto from mensaje
      where campania_id = ${campania} and autor_tipo = 'dm' order by created_at`;
    expect(respuestas.map((r) => [r.contenido, r.secreto])).toEqual([
      ["Nadie te ve guardarla.", true],
      ["La puerta cruje.", false],
    ]);

    // Ana ve el objeto y su tirada pendiente; Beto, nada de eso.
    const deAna = (await verMesa(jugadores[0]!, codigo))!;
    const deBeto = (await verMesa(jugadores[1]!, codigo))!;
    expect(deAna.tiradas.map((t) => t.texto)).toContain(`${ana} recibió Gema roja`);
    expect(deAna.pendientes).toHaveLength(1);
    expect(deBeto.tiradas.map((t) => t.texto).join()).not.toContain("Gema");
    expect(deBeto.pendientes).toEqual([]);
    expect(deBeto.mensajes.map((m) => m.contenido)).toEqual(["Abro la puerta", "La puerta cruje."]);
    await db()`update tirada set estado = 'cancelada' where campania_id = ${campania}`;
  });

  it("votación: votan todos, se cierra sola y el DM recibe el resultado; el DM puede cerrarla antes", async () => {
    const abrir = respuestaHerramientas({
      id: "toolu_v1",
      nombre: "abrir_votacion",
      input: { pregunta: "¿Entramos a la cripta?", opciones: ["Sí", "No"] },
    });
    const { llm, peticiones } = crearLlmFalso([
      abrir,
      respuestaTexto("Voten."),
      respuestaTexto("Entran a la cripta."),
      respuestaHerramientas({
        id: "toolu_v2",
        nombre: "abrir_votacion",
        input: { pregunta: "¿Descansamos?", opciones: ["Sí", "No", "Turnos"] },
      }),
      respuestaTexto("Voten otra vez."),
      respuestaHerramientas({ id: "toolu_v3", nombre: "cerrar_votacion", input: {} }),
      respuestaTexto("Descansan por turnos."),
    ]);
    await enviarMensaje(jugadores[0]!, codigo, "¿Entramos?");
    await procesarMesa(llm, campania, opciones);
    await expect(votar(jugadores[0]!, codigo, 5)).rejects.toThrow(/no existe/);

    for (const [i, id] of jugadores.slice(0, 5).entries())
      expect(await votar(id, codigo, i === 4 ? 1 : 0)).toMatchObject({ cerrada: false });
    await votar(jugadores[4]!, codigo, 0); // cambia su voto
    const v = (await verMesa(jugadores[0]!, codigo))!.votacion!;
    expect(v).toMatchObject({
      pregunta: "¿Entramos a la cripta?",
      miVoto: 0,
      faltan: [`${NOMBRES[5]} la valiente`],
    });
    expect(v.opciones.map((o) => o.votos.length)).toEqual([5, 0]);

    expect(await votar(jugadores[5]!, codigo, 1)).toMatchObject({ cerrada: true });
    expect((await verMesa(jugadores[0]!, codigo))!.votacion).toBeNull();
    await expect(votar(jugadores[0]!, codigo, 0)).rejects.toThrow(/ya se cerró/);
    expect(await procesarMesa(llm, campania, opciones)).toBe(1);
    expect(JSON.stringify((peticiones[2] as { messages: unknown }).messages)).toContain(
      "Mesa: Votación «¿Entramos a la cripta?»: ganó «Sí» con 5 de 6 votos",
    );

    // La segunda la cierra el DM con un solo voto: el resultado vuelve como herramienta, sin otro turno.
    await enviarMensaje(jugadores[0]!, codigo, "¿Descansamos?");
    await procesarMesa(llm, campania, opciones);
    await votar(jugadores[1]!, codigo, 2);
    await enviarMensaje(jugadores[0]!, codigo, "Caro no contesta, decidí vos");
    expect(await procesarMesa(llm, campania, opciones)).toBe(1);
    const cierre = JSON.stringify((peticiones[6] as { messages: unknown }).messages);
    expect(cierre).toContain("ganó «Turnos» con 1 de 1 votos");
    expect(cierre).toContain("No votaron: Ana la valiente, Caro la valiente");
    const sueltos =
      await db()`select count(*) from mensaje where campania_id = ${campania} and turno_id is null`;
    expect(Number(sueltos[0]!.count)).toBe(0);

    // También la puede abrir un jugador; mientras hay una abierta, no se abre otra.
    await proponerVotacion(jugadores[2]!, codigo, "¿Quién guarda el mapa?", ["Ana", "Beto"]);
    await expect(proponerVotacion(jugadores[3]!, codigo, "¿Otra?", ["a", "b"])).rejects.toThrow(
      /Ya hay una votación abierta/,
    );
    const mesa = (await verMesa(jugadores[0]!, codigo))!;
    expect(mesa.votacion?.pregunta).toBe("¿Quién guarda el mapa?");
    expect(mesa.tiradas[0]!.texto).toMatch(/propuso una votación: ¿Quién guarda el mapa\?$/);
    await db()`delete from votacion where campania_id = ${campania}`;
  });

  it("al volver después de una pausa larga empieza otra sesión con «Anteriormente en…», y la crónica la cuenta", async () => {
    const { llm, peticiones } = crearLlmFalso([
      respuestaTexto("Llegan al pueblo."),
      { objeto: { resumen: "El grupo llegó al pueblo." } },
      { objeto: { texto: "La última vez, el grupo llegó al pueblo de noche." } },
      respuestaTexto("Amanece en el pueblo."),
      respuestaTexto("Siguen."),
    ]);
    await enviarMensaje(jugadores[0]!, codigo, "Vamos al pueblo");
    await procesarMesa(llm, campania, opciones);
    await db()`update mensaje set created_at = created_at - interval '5 hours' where campania_id = ${campania}`;

    await enviarMensaje(jugadores[0]!, codigo, "Volvimos");
    await procesarMesa(llm, campania, opciones);
    const sesiones = await db()`select numero, resumen, terminada_en is not null as cerrada from sesion
      where campania_id = ${campania} order by numero`;
    expect(sesiones).toEqual([
      { numero: 1, resumen: "La última vez, el grupo llegó al pueblo de noche.", cerrada: true },
      { numero: 2, resumen: null, cerrada: false },
    ]);
    const dm = (await verMesa(jugadores[1]!, codigo))!.mensajes.filter((m) => m.autor === "dm");
    expect(dm.map((m) => m.contenido)).toEqual([
      "Llegan al pueblo.",
      ["Anteriormente en La mesa…", "", "La última vez, el grupo llegó al pueblo de noche."].join("\n"),
      "Amanece en el pueblo.",
    ]);
    // El DM recuerda la sesión cerrada por su resumen.
    expect(JSON.stringify(peticiones[3])).toContain(
      "Sesión 1: La última vez, el grupo llegó al pueblo de noche.",
    );

    // Seguir jugando enseguida no abre otra.
    await enviarMensaje(jugadores[0]!, codigo, "Seguimos");
    await procesarMesa(llm, campania, opciones);
    expect(await db()`select count(*)::int as n from sesion where campania_id = ${campania}`).toEqual([
      { n: 2 },
    ]);

    const cronica = (await verCronica(jugadores[1]!, codigo))!;
    expect(cronica.sesiones.map((s) => [s.numero, s.resumen, s.escenas])).toEqual([
      [
        1,
        "La última vez, el grupo llegó al pueblo de noche.",
        [{ titulo: "El comienzo", resumen: "El grupo llegó al pueblo." }],
      ],
      [2, null, [{ titulo: "El comienzo", resumen: null }]],
    ]);
    expect(await verCronica(crypto.randomUUID(), codigo)).toBeNull();
    await db()`delete from sesion where campania_id = ${campania}`;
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

  it("Reintentar después de que el DM se trabó vuelve a mandar lo mismo, sin escribirlo de nuevo", async () => {
    await enviarMensaje(jugadores[0]!, codigo, "Abro la puerta");
    await procesarMesa(crearLlmFalso([]).llm, campania, opciones);
    expect((await publicados()).map((m) => m.autor_tipo)).toEqual(["sistema"]);

    await expect(reintentarTurno(crypto.randomUUID(), codigo)).rejects.toThrow(/personaje/);
    await reintentarTurno(jugadores[1]!, codigo);
    expect(await publicados()).toEqual([]); // el aviso se fue
    const { llm, peticiones } = crearLlmFalso([respuestaTexto("Se abre.")]);
    await procesarMesa(llm, campania, opciones);
    expect(JSON.stringify(peticiones[0])).toContain("Abro la puerta");
    expect((await publicados()).map((m) => m.contenido)).toEqual(["Se abre."]);
    // Si la mesa ya siguió, no hay nada que reintentar.
    await expect(reintentarTurno(jugadores[0]!, codigo)).rejects.toThrow(/ya siguió/);
  });

  it("sin personaje no se le puede hablar al DM", async () => {
    await expect(enviarMensaje(crypto.randomUUID(), codigo, "Hola")).rejects.toThrow(/personaje/);
    await expect(enviarMensaje(jugadores[0]!, codigo, "   ")).rejects.toThrow(/caracteres/);
    // Una tirada no se puede escribir a mano: el DM solo cree las que vienen de los botones.
    await expect(enviarMensaje(jugadores[0]!, codigo, "Tiré Atletismo: 20 · éxito")).rejects.toThrow(
      /botones/,
    );
    await expect(enviarMensaje(jugadores[0]!, codigo, "tire un 18")).rejects.toThrow(/botones/);
  });
});
