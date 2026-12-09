import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { ErrorLlm, type Llm, type PeticionLlm } from "./llm";

type ClienteMensajes = Pick<Anthropic, "messages">;

const INTENTOS = 3;

/** Cortes que vale la pena reintentar: red, silencio, sobrecarga o error del servidor. Credenciales y pedidos inválidos no. */
const esReintentable = (e: unknown) =>
  e instanceof Anthropic.APIError &&
  (e.status === undefined || e.status === 408 || e.status === 409 || e.status === 429 || e.status >= 500);

/**
 * Adaptador de Claude. El modelo sale de DM_MODEL (por defecto Haiku 5.5).
 * Credenciales: ANTHROPIC_API_KEY o el perfil de `ant auth login`, como resuelve el SDK.
 */
export function crearLlmClaude(
  opciones: {
    modelo?: string;
    cliente?: ClienteMensajes;
    /** Sin ningún evento del stream durante este tiempo, se corta y se reintenta. */
    silencioMs?: number;
    esperaMs?: number;
  } = {},
): Llm {
  const modelo = opciones.modelo ?? process.env.DM_MODEL ?? "claude-haiku-5-5";
  // generarObjeto usa los 2 reintentos propios del SDK; el timeout cubre hasta que empieza la respuesta.
  const cliente = opciones.cliente ?? new Anthropic({ timeout: 60_000 });
  const silencioMs = opciones.silencioMs ?? 30_000;

  async function enviarUnaVez(p: PeticionLlm): Promise<Anthropic.Message> {
    // Los reintentos los hace enviar: el SDK no reintenta un stream cortado a la mitad.
    const stream = cliente.messages.stream(
      {
        model: modelo,
        max_tokens: p.maxTokens ?? 16_000,
        system: p.system,
        messages: p.messages,
        ...(p.tools && { tools: p.tools }),
        // Caché automática hasta el último bloque (rondas del mismo turno); los cortes entre capas los marca quien arma el pedido.
        cache_control: { type: "ephemeral" },
      },
      { maxRetries: 0 },
    );
    let silencio = setTimeout(() => stream.abort(), silencioMs);
    stream.on("streamEvent", (evento, foto) => {
      clearTimeout(silencio);
      silencio = setTimeout(() => stream.abort(), silencioMs);
      if (p.alTexto && evento.type === "content_block_delta" && evento.delta.type === "text_delta") {
        p.alTexto(foto.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(""));
      }
    });
    try {
      return await stream.finalMessage();
    } finally {
      clearTimeout(silencio);
    }
  }

  return {
    async enviar(p) {
      // Reintentar es seguro: no se guardó ni aplicó nada de esta llamada todavía.
      for (let intento = 1; ; intento++) {
        try {
          return await enviarUnaVez(p);
        } catch (e) {
          if (intento >= INTENTOS || !esReintentable(e)) throw e;
          await new Promise((r) => setTimeout(r, (opciones.esperaMs ?? 1000) * intento));
        }
      }
    },

    async generarObjeto(p) {
      // El helper del SDK adapta el esquema a lo que la API acepta; la validación completa la hace Zod al leer,
      // así un error de credenciales o de red no se confunde con una respuesta mal formada.
      const r = await cliente.messages.create({
        model: modelo,
        max_tokens: p.maxTokens ?? 16_000,
        system: p.system,
        messages: [{ role: "user", content: p.prompt }],
        output_config: { format: { type: "json_schema", schema: zodOutputFormat(p.esquema).schema } },
      });
      if (r.stop_reason === "refusal") throw new ErrorLlm("El modelo se negó a generar esto.");
      if (r.stop_reason === "max_tokens") throw new ErrorLlm("La respuesta se cortó por largo.");
      const texto = r.content.find((b) => b.type === "text")?.text ?? "";
      let json: unknown;
      try {
        json = JSON.parse(texto);
      } catch {
        throw new ErrorLlm("La respuesta no cumple el formato pedido.");
      }
      const v = p.esquema.safeParse(json);
      if (!v.success) throw new ErrorLlm("La respuesta no cumple el formato pedido.");
      return { objeto: v.data, uso: { model: r.model, usage: r.usage } };
    },
  };
}
