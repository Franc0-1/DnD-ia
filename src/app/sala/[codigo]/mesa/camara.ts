/** Qué parte del mapa se ve: el punto del centro (en casillas) y cuántos píxeles mide una casilla. */
export interface Camara {
  x: number;
  y: number;
  /** null: el acercamiento de entrada, según el tamaño de la ventana. */
  lado: number | null;
}
interface Medidas {
  ancho: number;
  alto: number;
}

const LADO_DE_ENTRADA = 26;
const LADO_MAXIMO = 80;

const entre = (min: number, v: number, max: number) => Math.min(max, Math.max(min, v));

/** La cámara que se puede mostrar: ni más lejos que el mapa entero ni corrida afuera de sus bordes. */
export function encuadrar(c: Camara, mapa: Medidas, ventana: Medidas) {
  const minimo = Math.min(ventana.ancho / mapa.ancho, ventana.alto / mapa.alto);
  const llena = Math.max(ventana.ancho / mapa.ancho, ventana.alto / mapa.alto);
  const maximo = Math.max(LADO_MAXIMO, minimo);
  const lado = entre(minimo, c.lado ?? Math.max(LADO_DE_ENTRADA, llena), maximo);
  const centro = (v: number, largo: number, ve: number) =>
    ve >= largo ? largo / 2 : entre(ve / 2, v, largo - ve / 2);
  return {
    lado,
    x: centro(c.x, mapa.ancho, ventana.ancho / lado),
    y: centro(c.y, mapa.alto, ventana.alto / lado),
    minimo,
    maximo,
  };
}

/** Acerca (factor > 1) o aleja sin que se mueva lo que está bajo `punto` (en píxeles desde el centro de la ventana). */
export function acercar(
  c: Camara,
  factor: number,
  punto: { x: number; y: number },
  mapa: Medidas,
  ventana: Medidas,
): Camara {
  const a = encuadrar(c, mapa, ventana);
  const lado = entre(a.minimo, a.lado * factor, a.maximo);
  return {
    lado,
    x: a.x + punto.x / a.lado - punto.x / lado,
    y: a.y + punto.y / a.lado - punto.y / lado,
  };
}
