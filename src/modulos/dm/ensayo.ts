import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { crearLlmClaude, ErrorLlm, respuestaTexto, type Llm } from "@/modulos/ia";
import { bibliaDePrueba } from "./biblia-prueba";

const NARRACION_ENSAYO = "El DM de ensayo te escucha. La niebla se espesa sobre el muelle de Puerto Grisal.";

// La propuesta de la creación guiada: una ficha legal fija.
const PERSONAJE_ENSAYO = {
  mensaje:
    "Te propongo a Nera, una exploradora elfa que creció cuidando el bosque. ¿Te gusta o cambiamos algo?",
  personaje: {
    nombre: "Nera",
    raza: "elfo",
    clase: "explorador",
    trasfondo: "Forastera",
    alineamiento: "Neutral buena",
    asignacion: { fue: 12, des: 15, con: 13, intel: 10, sab: 14, car: 8 },
    habilidades_clase: ["sigilo", "supervivencia", "naturaleza"],
    habilidades_trasfondo: ["atletismo", "perspicacia"],
    trasfondo_manual: "forastero",
    elige_trasfondo: null,
    pericias: [],
    // Cota de escamas, dos espadas cortas y paquete de explorador.
    equipo_clase: [
      { opcion: "a", elegido: [] },
      { opcion: "a", elegido: [] },
      { opcion: "b", elegido: [] },
    ],
    // El explorador no tiene conjuros en el nivel 1.
    trucos: [],
    conjuros: [],
    equipo_trasfondo: ["Un trozo de corteza del bosque quemado"],
    historia: "Nera creció en un bosque que ya no existe. Busca a quienes lo quemaron.",
  },
};

// Sin red ni credenciales: siempre la misma narración, y la biblia de prueba como mundo.
const llmDeEnsayo: Llm = {
  async enviar(p) {
    p.alTexto?.(NARRACION_ENSAYO);
    return respuestaTexto(NARRACION_ENSAYO);
  },
  async generarObjeto(p) {
    for (const candidato of [bibliaDePrueba, { resumen: "Pasó una escena de ensayo." }, PERSONAJE_ENSAYO]) {
      const r = p.esquema.safeParse(candidato);
      if (r.success)
        return {
          objeto: r.data,
          uso: { model: "ensayo", usage: { input_tokens: 0, output_tokens: 0 } as Anthropic.Usage },
        };
    }
    throw new ErrorLlm("El DM de ensayo no sabe responder ese formato.");
  },
};

/** El Llm del DM. Con DM_ENSAYO=1 (los e2e) usa uno de ensayo que no gasta ni necesita credenciales. */
export function llmDelDm(): Llm {
  return process.env.DM_ENSAYO === "1" ? llmDeEnsayo : crearLlmClaude();
}
