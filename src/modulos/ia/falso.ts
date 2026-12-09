import type Anthropic from "@anthropic-ai/sdk";
import { ErrorLlm, type Llm, type PeticionLlm, type PeticionObjeto } from "./llm";

/** Llm para tests: devuelve en orden lo que le guionaste y anota lo que le pidieron. Sin red. */
export function crearLlmFalso(guion: (Anthropic.Message | { objeto: unknown })[]) {
  const pendientes = [...guion];
  const peticiones: (PeticionLlm | PeticionObjeto<unknown>)[] = [];
  const siguiente = () => {
    const paso = pendientes.shift();
    if (!paso) throw new Error("El Llm falso se quedó sin respuestas guionadas.");
    return paso;
  };

  const llm: Llm = {
    async enviar(p) {
      peticiones.push(p);
      const paso = siguiente();
      if ("objeto" in paso) throw new Error("El guion esperaba generarObjeto, no enviar.");
      const texto = paso.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
      if (texto) p.alTexto?.(texto);
      return paso;
    },
    async generarObjeto(p) {
      peticiones.push(p);
      const paso = siguiente();
      if (!("objeto" in paso)) throw new Error("El guion esperaba enviar, no generarObjeto.");
      // Pasa por el mismo esquema que en producción: un objeto inválido falla igual que con Claude.
      const r = p.esquema.safeParse(paso.objeto);
      if (!r.success) throw new ErrorLlm("La respuesta no cumple el formato pedido.");
      return {
        objeto: r.data,
        uso: { model: "falso", usage: { input_tokens: 0, output_tokens: 0 } as Anthropic.Usage },
      };
    },
  };
  return { llm, peticiones, quedan: () => pendientes.length };
}

const base = (content: Anthropic.ContentBlock[], stop_reason: Anthropic.StopReason): Anthropic.Message =>
  ({
    id: `msg_falso_${Math.random().toString(36).slice(2)}`,
    type: "message",
    role: "assistant",
    model: "falso",
    content,
    stop_reason,
    stop_sequence: null,
    usage: { input_tokens: 0, output_tokens: 0 },
  }) as Anthropic.Message;

/** Respuesta de texto que termina el turno. */
export const respuestaTexto = (texto: string) =>
  base([{ type: "text", text: texto, citations: null } as Anthropic.TextBlock], "end_turn");

/** Respuesta que pide usar herramientas (una o varias en paralelo). */
export const respuestaHerramientas = (...usos: { id: string; nombre: string; input: unknown }[]) =>
  base(
    usos.map(
      (u) => ({ type: "tool_use", id: u.id, name: u.nombre, input: u.input }) as Anthropic.ToolUseBlock,
    ),
    "tool_use",
  );

/** Respuesta cortada o rechazada, para probar cómo se maneja. */
export const respuestaCortada = (motivo: "max_tokens" | "refusal") => base([], motivo);
