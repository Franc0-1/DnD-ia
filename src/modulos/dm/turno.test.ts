// Contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea, como en CI.
import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearSala, guardarPerfil } from "@/modulos/campania";
import { db } from "@/modulos/db";
import {
  crearLlmFalso,
  respuestaCortada,
  respuestaHerramientas,
  respuestaTexto,
  type Llm,
} from "@/modulos/ia";
import { guardarPersonaje, type Borrador } from "@/modulos/personajes";
import { crearRng } from "@/modulos/reglas";
import { guardarBibliaDePrueba } from "./biblia-prueba";
import { correrTurno, MAX_RONDAS } from "./index";
import { TurnoPerdido } from "./turno";

const franco: Borrador = {
  nombre: "Franco",
  raza: "Alto Elfo",
  clase: "guerrero",
  nivel: 1,
  xp: 0,
  trasfondo: "Noble",
  alineamiento: "",
  atributos: { fue: 15, des: 15, con: 14, intel: 9, sab: 10, car: 12 },
  pvMax: 12,
  pvActual: 12,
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

const golpe = (id: string) =>
  respuestaHerramientas({
    id,
    nombre: "aplicar_danio",
    input: { personaje: "Franco", dados: "5", tipo: "cortante" },
  });

describe.skipIf(!process.env.DATABASE_URL)("bucle de un turno del DM (base real)", () => {
  const duenio = crypto.randomUUID();
  let campania = "";
  const rng = crearRng(1);

  const nuevoTurno = async () => {
    // Un turno por vez por campaña: se cierran los anteriores para que el índice único no moleste.
    await db()`update turno set estado = 'terminado' where campania_id = ${campania} and estado = 'en_curso'`;
    await db()`update personaje set pv_actual = 12, estado = 'consciente' where campania_id = ${campania}`;
    const inicial = [{ role: "user", content: "Franco abre la puerta de la cripta." }];
    const [t] = await db()`insert into turno (campania_id, mensajes_ia)
      values (${campania}, ${db().json(inicial)}) returning id`;
    return t!.id as string;
  };
  const turno = async (id: string) =>
    (
      await db()<{ estado: string; rondas: number; mensajes_ia: Anthropic.MessageParam[] }[]>`
      select estado, rondas, mensajes_ia from turno where id = ${id}`
    )[0]!;
  const pv = async () =>
    (await db()`select pv_actual from personaje where campania_id = ${campania}`)[0]!.pv_actual;
  const publicados = async (id: string) =>
    (await db()`select autor_tipo, contenido from mensaje where turno_id = ${id}`) as unknown as {
      autor_tipo: string;
      contenido: string;
    }[];

  beforeAll(async () => {
    await guardarPerfil(duenio, "Dueño");
    const codigo = await crearSala({ perfilId: duenio, nombre: "Turnos", modoMuerte: "suave" });
    await guardarPersonaje(duenio, codigo, franco);
    campania = (await db()`select id from campania where codigo_sala = ${codigo}`)[0]!.id;
    await guardarBibliaDePrueba(campania);
  });

  afterAll(async () => {
    await db()`delete from campania where duenio_id = ${duenio}`;
    await db()`delete from perfil where id = ${duenio}`;
    await db().end();
    delete (globalThis as { sqlDndIa?: unknown }).sqlDndIa;
  });

  it("usa una herramienta, narra, publica el mensaje y cierra el turno", async () => {
    const id = await nuevoTurno();
    const { llm, peticiones } = crearLlmFalso([
      golpe("toolu_a1"),
      respuestaTexto("Una trampa te corta el brazo."),
    ]);

    expect(await correrTurno(llm, id, rng)).toBe("Una trampa te corta el brazo.");
    expect(await pv()).toBe(7);
    expect(await publicados(id)).toEqual([{ autor_tipo: "dm", contenido: "Una trampa te corta el brazo." }]);
    const t = await turno(id);
    expect(t).toMatchObject({ estado: "terminado", rondas: 2 });
    // usuario, pedido de herramienta, resultado, narración
    expect(t.mensajes_ia.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant"]);
    // La segunda llamada ya ve el resultado de la herramienta.
    expect(JSON.stringify((peticiones[1] as { messages: unknown }).messages)).toContain("toolu_a1");
  });

  it("si se cae a mitad de turno, retoma sin repetir el daño", async () => {
    const id = await nuevoTurno();
    // La IA pide la herramienta y después el proceso "muere" (el guion se queda sin respuestas).
    await expect(correrTurno(crearLlmFalso([golpe("toolu_b1")]).llm, id, rng)).rejects.toThrow();
    expect(await pv()).toBe(7);

    // Peor caso: se cayó después de aplicar el daño pero antes de guardar el resultado.
    const t = await turno(id);
    await db()`update turno set mensajes_ia = ${db().json(t.mensajes_ia.slice(0, -1) as never)} where id = ${id}`;

    const retoma = crearLlmFalso([respuestaTexto("Sangrás, pero seguís de pie.")]);
    expect(await correrTurno(retoma.llm, id, rng)).toBe("Sangrás, pero seguís de pie.");
    expect(await pv()).toBe(7);
    expect(retoma.quedan()).toBe(0);
    expect((await turno(id)).estado).toBe("terminado");
  });

  it(`corta a las ${MAX_RONDAS} rondas con un aviso del sistema`, async () => {
    const id = await nuevoTurno();
    const anotar = (n: number) =>
      respuestaHerramientas({ id: `toolu_c${n}`, nombre: "registrar_hecho", input: { texto: `Hecho ${n}` } });
    const { llm, quedan } = crearLlmFalso(Array.from({ length: MAX_RONDAS + 1 }, (_, n) => anotar(n)));

    await correrTurno(llm, id, rng);
    expect(quedan()).toBe(1);
    expect(await turno(id)).toMatchObject({ estado: "terminado", rondas: MAX_RONDAS });
    const [aviso] = await publicados(id);
    expect(aviso!.autor_tipo).toBe("sistema");
    const hechos =
      await db()`select count(*) from hecho where campania_id = ${campania} and texto like 'Hecho %'`;
    expect(Number(hechos[0]!.count)).toBe(MAX_RONDAS);
  });

  it("un pedido inválido vuelve como error a la IA y el turno sigue", async () => {
    const id = await nuevoTurno();
    const malo = respuestaHerramientas({
      id: "toolu_d1",
      nombre: "curar",
      input: { personaje: "Gandalf", dados: "1d4" },
    });
    const { llm, peticiones } = crearLlmFalso([malo, respuestaTexto("No hay ningún Gandalf acá.")]);
    expect(await correrTurno(llm, id, rng)).toBe("No hay ningún Gandalf acá.");
    expect(JSON.stringify((peticiones[1] as { messages: unknown }).messages)).toContain('"is_error":true');
  });

  it("un turno terminado no se vuelve a correr", async () => {
    const id = await nuevoTurno();
    await correrTurno(crearLlmFalso([respuestaTexto("Listo.")]).llm, id, rng);
    await expect(correrTurno(crearLlmFalso([]).llm, id, rng)).rejects.toThrow(/terminado/);
  });

  it("si otro proceso lo dio por perdido mientras corría, no escribe ni publica nada", async () => {
    const id = await nuevoTurno();
    const { llm: guion } = crearLlmFalso([respuestaTexto("Tarde.")]);
    const llm: Llm = {
      ...guion,
      async enviar(p) {
        await db()`update turno set estado = 'fallido' where id = ${id}`;
        return guion.enviar(p);
      },
    };
    await expect(correrTurno(llm, id, rng)).rejects.toThrow(TurnoPerdido);
    expect(await publicados(id)).toEqual([]);
    expect((await turno(id)).estado).toBe("fallido");
  });

  it("publica el texto de todas las rondas y lo va mandando a la sala por Realtime", async () => {
    const id = await nuevoTurno();
    const conTexto = golpe("toolu_f1");
    conTexto.content.unshift({ type: "text", text: "Una cuchilla sale de la pared.", citations: null });
    const { llm } = crearLlmFalso([conTexto, respuestaTexto("Sangrás un poco.")]);
    expect(await correrTurno(llm, id, rng)).toBe("Una cuchilla sale de la pared.\n\nSangrás un poco.");
    const parciales = await db()`select payload->>'texto' as texto from realtime.messages
      where topic = ${`sala:${campania}`} and event = 'narracion' and payload->>'turno' = ${id}`;
    expect(parciales[0]!.texto).toBe("Una cuchilla sale de la pared.");
  });

  it("si la IA se niega, avisa y cierra el turno sin guardar la negativa", async () => {
    const id = await nuevoTurno();
    expect(await correrTurno(crearLlmFalso([respuestaCortada("refusal")]).llm, id, rng)).toMatch(/no quiso/);
    expect(await turno(id)).toMatchObject({ estado: "terminado", rondas: 0 });
    expect((await publicados(id))[0]!.autor_tipo).toBe("sistema");
  });

  it("una respuesta cortada por largo no ejecuta herramientas a medias y publica el texto", async () => {
    const id = await nuevoTurno();
    const cortada = golpe("toolu_g1");
    cortada.stop_reason = "max_tokens";
    cortada.content.unshift({ type: "text", text: "El techo empieza a", citations: null });
    expect(await correrTurno(crearLlmFalso([cortada]).llm, id, rng)).toBe("El techo empieza a");
    expect(await pv()).toBe(12);
    expect(await turno(id)).toMatchObject({ estado: "terminado", rondas: 1 });
  });

  it("registra el costo de cada ronda y frena el turno al pasar el tope", async () => {
    const id = await nuevoTurno();
    const caro = respuestaTexto("Listo.");
    caro.model = "claude-haiku-5-5";
    caro.usage = { ...caro.usage, input_tokens: 100_000 };
    await correrTurno(crearLlmFalso([caro]).llm, id, rng);
    const [u] = await db()`select datos from evento
      where campania_id = ${campania} and tipo = 'uso_ia' and (datos->>'entrada')::int = 100000`;
    expect(u!.datos).toMatchObject({ motivo: "turno", modelo: "claude-haiku-5-5" });
    expect(u!.datos.costo_usd).toBeCloseTo(0.01);

    process.env.TOPE_SESION_USD = "0.005";
    try {
      // El guion vacío falla si se llama a la IA: con el tope pasado no se la llama.
      expect(await correrTurno(crearLlmFalso([]).llm, await nuevoTurno(), rng)).toMatch(/presupuesto/);
    } finally {
      delete process.env.TOPE_SESION_USD;
      await db()`delete from evento where campania_id = ${campania} and tipo = 'uso_ia'`;
    }
  });
});
