import type Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";

/** Un paso de conversación con el modelo. El bucle de herramientas vive en el DM, no acá. */
export interface PeticionLlm {
  system: string | Anthropic.TextBlockParam[];
  messages: Anthropic.MessageParam[];
  tools?: Anthropic.Tool[];
  maxTokens?: number;
  /** Recibe el texto generado hasta ahora mientras llega. Si la llamada se reintenta, vuelve a empezar desde "". */
  alTexto?: (texto: string) => void;
}

export interface PeticionObjeto<T> {
  system: string;
  prompt: string;
  esquema: z.ZodType<T>;
  maxTokens?: number;
}

/** Puerto hacia el modelo de lenguaje: Claude en producción, uno guionado en los tests. */
export interface Llm {
  /** Una llamada. Devuelve la respuesta tal cual: quien llama mira stop_reason (tool_use, refusal, max_tokens). */
  enviar(peticion: PeticionLlm): Promise<Anthropic.Message>;
  /** Salida estructurada, ya validada con el esquema de Zod, y lo que costó en tokens. */
  generarObjeto<T>(peticion: PeticionObjeto<T>): Promise<{ objeto: T; uso: Uso }>;
}

/** Modelo y tokens de una llamada, para registrar el costo. */
export type Uso = Pick<Anthropic.Message, "model" | "usage">;

/** El modelo no pudo dar una respuesta usable (se negó, se cortó o devolvió algo inválido). */
export class ErrorLlm extends Error {
  override name = "ErrorLlm";
}
