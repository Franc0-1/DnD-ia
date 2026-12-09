import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  crearLlmClaude,
  crearLlmFalso,
  ErrorLlm,
  respuestaCortada,
  respuestaHerramientas,
  respuestaTexto,
} from "./index";

const esquema = z.object({ villano: z.string(), actos: z.number().int().min(1) });

describe("adaptador de Claude (con cliente de mentira, sin red)", () => {
  function conCliente(respuesta: unknown = respuestaTexto("hola")) {
    const create = vi.fn(async () => (respuesta instanceof Error ? Promise.reject(respuesta) : respuesta));
    const llm = crearLlmClaude({ modelo: "claude-haiku-5-5", cliente: { messages: { create } } as never });
    return { llm, create };
  }
  const pedir = (llm: ReturnType<typeof conCliente>["llm"]) =>
    llm.generarObjeto({ system: "s", prompt: "p", esquema });

  /** Un stream de mentira: emite los pedazos de texto y termina con el mensaje, con un error o (null) en silencio. */
  function streamDe(pedazos: string[], fin: Anthropic.Message | Error | null) {
    const oyentes: ((evento: unknown, foto: unknown) => void)[] = [];
    let resolver: (m: unknown) => void = () => {};
    let rechazar: (e: unknown) => void = () => {};
    const final = new Promise((ok, mal) => {
      resolver = ok;
      rechazar = mal;
    });
    final.catch(() => {});
    // Emite recién cuando piden el mensaje final, como un stream real que ya tiene oyentes.
    const emitir = () =>
      setTimeout(() => {
        let acumulado = "";
        for (const text of pedazos) {
          acumulado += text;
          const evento = { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } };
          for (const o of oyentes) o(evento, { content: [{ type: "text", text: acumulado }] });
        }
        if (fin instanceof Error) rechazar(fin);
        else if (fin) resolver(fin);
      }, 0);
    return {
      on(evento: string, oyente: (evento: unknown, foto: unknown) => void) {
        if (evento === "streamEvent") oyentes.push(oyente);
        return this;
      },
      abort: () => rechazar(new Anthropic.APIUserAbortError()),
      finalMessage: () => {
        emitir();
        return final;
      },
    };
  }
  function conStreams(...streams: ReturnType<typeof streamDe>[]) {
    const stream = vi.fn<(...args: unknown[]) => unknown>(() => streams.shift());
    const llm = crearLlmClaude({
      modelo: "claude-haiku-5-5",
      cliente: { messages: { stream } } as never,
      silencioMs: 20,
      esperaMs: 1,
    });
    return { llm, stream };
  }

  it("enviar manda el modelo, la caché y las herramientas, por stream y sin los reintentos del SDK", async () => {
    const { llm, stream } = conStreams(streamDe([], respuestaTexto("hola")));
    const tools = [
      { name: "tirar_dados", description: "Tira dados", input_schema: { type: "object" as const } },
    ];
    await llm.enviar({ system: "Sos el DM", messages: [{ role: "user", content: "Abro la puerta" }], tools });
    expect(stream).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "claude-haiku-5-5",
        max_tokens: 16_000,
        system: "Sos el DM",
        tools,
        cache_control: { type: "ephemeral" },
      }),
      { maxRetries: 0 },
    );
  });

  it("sin herramientas no manda el campo tools", async () => {
    const { llm, stream } = conStreams(streamDe([], respuestaTexto("hola")));
    await llm.enviar({ system: "x", messages: [{ role: "user", content: "y" }] });
    expect(stream.mock.calls[0]).not.toHaveProperty("0.tools");
  });

  it("alTexto recibe el texto acumulado mientras llega", async () => {
    const { llm } = conStreams(streamDe(["La puer", "ta cede."], respuestaTexto("La puerta cede.")));
    const vistos: string[] = [];
    await llm.enviar({ system: "s", messages: [], alTexto: (t) => vistos.push(t) });
    expect(vistos).toEqual(["La puer", "La puerta cede."]);
  });

  it("si la red se corta a mitad del stream, reintenta y el texto vuelve a empezar", async () => {
    const corte = new Anthropic.APIConnectionError({ message: "socket hang up" });
    const { llm, stream } = conStreams(
      streamDe(["Abrís"], corte),
      streamDe(["Abrís la", " puerta."], respuestaTexto("Abrís la puerta.")),
    );
    const vistos: string[] = [];
    const r = await llm.enviar({ system: "s", messages: [], alTexto: (t) => vistos.push(t) });
    expect(r.content[0]).toMatchObject({ text: "Abrís la puerta." });
    expect(stream).toHaveBeenCalledTimes(2);
    expect(vistos).toEqual(["Abrís", "Abrís la", "Abrís la puerta."]);
  });

  it("si el stream se queda callado, lo corta y reintenta", async () => {
    const { llm, stream } = conStreams(streamDe(["Hol"], null), streamDe([], respuestaTexto("Hola")));
    expect((await llm.enviar({ system: "s", messages: [] })).content[0]).toMatchObject({ text: "Hola" });
    expect(stream).toHaveBeenCalledTimes(2);
  });

  it("después de 3 intentos se rinde, y un error de credenciales no se reintenta", async () => {
    const caido = () => new Anthropic.InternalServerError(529, undefined, "overloaded", new Headers());
    const tres = conStreams(streamDe([], caido()), streamDe([], caido()), streamDe([], caido()));
    await expect(tres.llm.enviar({ system: "s", messages: [] })).rejects.toThrow(/overloaded/);
    expect(tres.stream).toHaveBeenCalledTimes(3);

    const sinCredenciales = new Anthropic.AnthropicError("Could not resolve authentication method");
    const una = conStreams(streamDe([], sinCredenciales));
    await expect(una.llm.enviar({ system: "s", messages: [] })).rejects.toBe(sinCredenciales);
    expect(una.stream).toHaveBeenCalledTimes(1);
  });

  it("generarObjeto pide salida estructurada y devuelve el JSON validado", async () => {
    const { llm, create } = conCliente(respuestaTexto('{"villano":"Morgra","actos":3}'));
    expect(await pedir(llm)).toEqual({
      objeto: { villano: "Morgra", actos: 3 },
      uso: { model: "falso", usage: { input_tokens: 0, output_tokens: 0 } },
    });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        output_config: {
          format: { type: "json_schema", schema: expect.objectContaining({ type: "object" }) },
        },
        messages: [{ role: "user", content: "p" }],
      }),
    );
  });

  it.each([
    [respuestaCortada("refusal"), /se negó/],
    [respuestaCortada("max_tokens"), /se cortó/],
    [respuestaTexto("no es json"), /formato/],
    [respuestaTexto('{"villano":"Morgra","actos":0}'), /formato/],
  ])("generarObjeto con una respuesta inválida da un error claro (%#)", async (respuesta, mensaje) => {
    await expect(pedir(conCliente(respuesta).llm)).rejects.toThrow(mensaje);
  });

  it("un error de credenciales o de la API sigue de largo, no se disfraza de formato", async () => {
    const limite = new Anthropic.RateLimitError(429, undefined, "rate limited", new Headers());
    await expect(pedir(conCliente(limite).llm)).rejects.toBe(limite);
    const sinCredenciales = new Anthropic.AnthropicError("Could not resolve authentication method");
    await expect(pedir(conCliente(sinCredenciales).llm)).rejects.toBe(sinCredenciales);
  });
});

describe("Llm falso", () => {
  it("devuelve el guion en orden y anota las peticiones", async () => {
    const { llm, peticiones, quedan } = crearLlmFalso([
      respuestaHerramientas({ id: "t1", nombre: "tirar_dados", input: { expresion: "1d20" } }),
      respuestaTexto("La puerta cede."),
      { objeto: { villano: "Morgra", actos: 3 } },
    ]);
    const primera = await llm.enviar({ system: "s", messages: [{ role: "user", content: "Empujo" }] });
    expect(primera.stop_reason).toBe("tool_use");
    expect(primera.content[0]).toMatchObject({ type: "tool_use", id: "t1", name: "tirar_dados" });
    expect((await llm.enviar({ system: "s", messages: [] })).content[0]).toMatchObject({
      text: "La puerta cede.",
    });
    expect((await llm.generarObjeto({ system: "s", prompt: "p", esquema })).objeto).toEqual({
      villano: "Morgra",
      actos: 3,
    });
    expect(peticiones).toHaveLength(3);
    expect(quedan()).toBe(0);
  });

  it("un objeto que no cumple el esquema falla como con Claude", async () => {
    const { llm } = crearLlmFalso([{ objeto: { villano: "Morgra", actos: 0 } }]);
    await expect(llm.generarObjeto({ system: "s", prompt: "p", esquema })).rejects.toThrow(ErrorLlm);
  });

  it("avisa si el guion se termina o no coincide con lo que se pide", async () => {
    const { llm } = crearLlmFalso([respuestaCortada("refusal")]);
    await expect(llm.generarObjeto({ system: "s", prompt: "p", esquema })).rejects.toThrow(/esperaba enviar/);
    await expect(llm.enviar({ system: "s", messages: [] })).rejects.toThrow(/sin respuestas/);
  });
});
