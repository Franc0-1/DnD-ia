import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearSala, guardarPerfil } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { crearLlmFalso, respuestaHerramientas, respuestaTexto, type PeticionLlm } from "@/modulos/ia";
import { guardarPersonaje, type Borrador } from "@/modulos/personajes";
import { bibliaDePrueba } from "./biblia-prueba";
import { armarContexto, enviarMensaje, mensajesParaClaude, procesarMesa, REGLAS_DM } from "./index";

describe("mensajes para Claude", () => {
  it("historial, pedido marcado para la caché, estado como sistema y después el resto del turno", () => {
    const ctx = {
      system: [],
      historial: [
        { role: "user", content: "Ana: hola" },
        { role: "assistant", content: "Hola, Ana." },
      ] satisfies Anthropic.MessageParam[],
      estado: "PV 12/12",
    };
    const turno: Anthropic.MessageParam[] = [
      { role: "user", content: "Ana: abro la puerta" },
      { role: "assistant", content: "Se abre." },
    ];
    expect(mensajesParaClaude(ctx, turno)).toEqual([
      ...ctx.historial,
      {
        role: "user",
        content: [{ type: "text", text: "Ana: abro la puerta", cache_control: { type: "ephemeral" } }],
      },
      { role: "system", content: "PV 12/12" },
      { role: "assistant", content: "Se abre." },
    ]);
  });
});

const ana: Borrador = {
  nombre: "Ana",
  raza: "Humana",
  clase: "guerrero",
  nivel: 1,
  xp: 0,
  trasfondo: "",
  alineamiento: "",
  atributos: { fue: 15, des: 14, con: 14, intel: 10, sab: 10, car: 10 },
  pvMax: 12,
  pvActual: 12,
  pvTemp: 0,
  ca: 16,
  velocidad: 30,
  competencias: [],
  rasgos: [],
  monedas: { cobre: 0, plata: 0, electro: 0, oro: 0, platino: 0 },
  historia: "",
  inspiracion: false,
};

/** El prompt como lo ve la caché: sin marcas y con el texto suelto como bloque, igual que la API. */
const prefijo = (p: PeticionLlm, mensajes: number) =>
  JSON.stringify([
    p.system,
    p.messages.slice(0, mensajes).map((m) => ({
      role: m.role,
      texto:
        typeof m.content === "string"
          ? m.content
          : m.content.map((b) => (b.type === "text" ? b.text : JSON.stringify(b))).join(""),
    })),
  ]).replaceAll(',"cache_control":{"type":"ephemeral"}', "");

describe.skipIf(!process.env.DATABASE_URL)("contexto del DM (base real)", () => {
  const duenio = crypto.randomUUID();
  let codigo = "";
  let campania = "";
  const turno = async (texto: string, guion: Parameters<typeof crearLlmFalso>[0]) => {
    await enviarMensaje(duenio, codigo, texto);
    const falso = crearLlmFalso(guion);
    await procesarMesa(falso.llm, campania, { ventanaMs: 0 });
    expect(falso.quedan()).toBe(0);
    return falso.peticiones;
  };

  beforeAll(async () => {
    await guardarPerfil(duenio, "Dueña");
    codigo = await crearSala({ perfilId: duenio, nombre: "Contexto", modoMuerte: "suave" });
    await guardarPersonaje(duenio, codigo, ana);
    campania = (await db()`select id from campania where codigo_sala = ${codigo}`)[0]!.id;
  });

  afterAll(async () => {
    await db()`delete from campania where duenio_id = ${duenio}`;
    await db()`delete from perfil where id = ${duenio}`;
    await db().end();
    delete (globalThis as { sqlDndIa?: unknown }).sqlDndIa;
  });

  it("si la campaña no tiene mundo, lo genera antes de armar el contexto", async () => {
    const { llm, quedan } = crearLlmFalso([{ objeto: bibliaDePrueba }]);
    const ctx = await armarContexto(llm, campania);
    expect(quedan()).toBe(0);
    expect(ctx.system[0]!.text).toBe(REGLAS_DM);
    expect(ctx.system[1]!.text).toContain("Maese Orvil");
    expect(ctx.estado).toContain("Ana (Humana, guerrero nivel 1): PV 12/12, CA 16, consciente");
    expect(ctx.historial).toEqual([]);
  });

  it("el segundo turno repite byte a byte el prefijo del primero, hasta su pedido", async () => {
    const [p1] = (await turno("Entro a la taberna", [
      respuestaTexto("La taberna huele a sal."),
    ])) as PeticionLlm[];
    const [p2] = (await turno("Le hablo a Tala", [respuestaTexto("Tala te mira.")])) as PeticionLlm[];

    // El primer turno escribe la caché en su pedido; el segundo tiene ese pedido en el historial y la lee.
    expect(prefijo(p2!, 1)).toBe(prefijo(p1!, 1));
    expect(p2!.messages.slice(0, 2)).toEqual([
      { role: "user", content: "Ana: Entro a la taberna" },
      { role: "assistant", content: "La taberna huele a sal." },
    ]);
    expect(p2!.messages[2]).toMatchObject({ role: "user", content: [{ text: "Ana: Le hablo a Tala" }] });
    expect(p2!.messages[3]).toMatchObject({ role: "system" });
  });

  it("al cambiar de escena resume la anterior y la saca del historial", async () => {
    const peticiones = await turno("Vamos al faro", [
      respuestaHerramientas({ id: "toolu_e1", nombre: "cambiar_escena", input: { titulo: "El faro" } }),
      respuestaTexto("Llegan al faro."),
      { objeto: { resumen: "Entraron a la taberna y hablaron con Tala." } },
    ]);
    const pedidoResumen = (peticiones[2] as { prompt: string }).prompt;
    expect(pedidoResumen).toContain("Ana: Le hablo a Tala");
    expect(pedidoResumen).not.toContain("Llegan al faro.");

    const escenas = await db()`select e.orden, e.titulo, e.resumen from escena e
      join sesion s on s.id = e.sesion_id where s.campania_id = ${campania} order by e.orden`;
    expect(escenas).toEqual([
      { orden: 1, titulo: "El comienzo", resumen: "Entraron a la taberna y hablaron con Tala." },
      { orden: 2, titulo: "El faro", resumen: null },
    ]);

    const [p4] = (await turno("Subo la escalera", [respuestaTexto("Cruje.")])) as PeticionLlm[];
    expect((p4!.system as Anthropic.TextBlockParam[])[1]!.text).toContain(
      "1. El comienzo: Entraron a la taberna y hablaron con Tala.",
    );
    const historial = JSON.stringify(p4!.messages);
    expect(historial).toContain("Llegan al faro.");
    expect(historial).not.toContain("La taberna huele a sal.");
    expect(JSON.stringify(p4!.messages.at(-1))).toContain("Escena: El faro");
  });
});
