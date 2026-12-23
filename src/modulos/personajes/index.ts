// Personajes: crearlos charlando con la IA o importar hojas en PDF, guardarlos en una sala y tirar desde la hoja.
import { importarHoja } from "./importar";
import { leerCamposPdf } from "./pdf";

export { completarElecciones, conHoja, faltantesDe } from "./faltan";
export { cambiarFoto, guardarHistoria, leerFoto, MAX_BYTES_FOTO } from "./foto";
export { guardarPersonaje } from "./guardar";
export {
  bonoDeTirada,
  competenciasDeHoy,
  modoDeSigilo,
  modoPorRasgos,
  fichaDesdeFila,
  DADOS_LIBRES,
  MAX_DADOS_LIBRES,
  textoDadoLibre,
  tirarDadoLibre,
  tirarDesdeHoja,
  verHoja,
  type ConjuroExplicado,
  type DadoLibre,
  type Hoja,
  type Magia,
  type ResultadoTirada,
  type Tirable,
} from "./hoja";
export { buscarConjuro, type Conjuro } from "./conjuros";
export {
  claseDelConjuro,
  conjurosListos,
  nombreDeConjuro,
  prepararConjuros,
  ritualesDe,
  subirDeNivel,
  verMulticlase,
  type Multiclase,
} from "./nivel";
export { ataqueDelManual, ataquesConLoQueSabe } from "./permitido";
export { decidirRaro, personajesPorRevisar, type PorRevisar } from "./revisar";
export { ajustarCa, anotarPuesto, cambiarPuesto, cambiarSintonia, ponerse, sintonizar } from "./equipo";
export { MINUTOS_SIN_JUGAR, PREFIJO_REACCION, turnoDeOtro, ultimaJugada } from "./turno";
export { ErrorImportacion, MAX_BYTES_PDF } from "./pdf";
export {
  borradorDesdeEleccion,
  charlarCreacion,
  esquemaCharla,
  esquemaEleccion,
  type Charla,
  type Eleccion,
  type RespuestaGuia,
} from "./guiada";
export type { Aviso, Borrador, Importacion } from "./importar";

/** Lee una hoja de personaje en PDF rellenable y devuelve el borrador con sus avisos. */
export async function importarPdf(bytes: Uint8Array) {
  return importarHoja(await leerCamposPdf(bytes));
}
