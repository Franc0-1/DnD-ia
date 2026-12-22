// Campañas: crear una sala, unirse con el código, ver quién está y tirar los ingredientes del mundo.
export { codigoSala, generarCodigo, nombreJugador, nuevaSala } from "./codigo";
export { crearCodigoDeCuenta, entrarALaCuenta, salirDeLaCuenta, tieneCodigoDeCuenta } from "./cuenta";
export {
  crearSala,
  ErrorSala,
  gestionarCampania,
  guardarPerfil,
  misCampanias,
  unirseASala,
  verSala,
  type CampaniaGuardada,
  type Sala,
} from "./salas";
export { TABLAS, tirarIngredientes, type Ingredientes } from "./mundo";
