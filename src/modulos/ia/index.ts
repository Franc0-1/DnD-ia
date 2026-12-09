// IA: puerto Llm, adaptador de Claude y uno falso para tests (el DM y la creación guiada lo usan).
export { crearLlmClaude } from "./claude";
export { crearLlmFalso, respuestaCortada, respuestaHerramientas, respuestaTexto } from "./falso";
export { ErrorLlm, type Llm, type PeticionLlm, type PeticionObjeto, type Uso } from "./llm";
