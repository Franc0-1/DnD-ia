/**
 * Dónde va la foto dentro de un cuadrado de `lado`: siempre lo tapa entero. `centro` es el punto de la foto (de 0 a
 * 1) que queda en el medio; se corrige si dejaría un borde vacío.
 */
export function encuadrar(
  foto: { ancho: number; alto: number },
  lado: number,
  zoom: number,
  centro: { x: number; y: number },
) {
  const escala = (lado / Math.min(foto.ancho, foto.alto)) * zoom;
  const ancho = foto.ancho * escala;
  const alto = foto.alto * escala;
  const entre = (c: number, largo: number) =>
    Math.min(1 - lado / (2 * largo), Math.max(lado / (2 * largo), c));
  const x = entre(centro.x, ancho);
  const y = entre(centro.y, alto);
  return { ancho, alto, izquierda: lado / 2 - x * ancho, arriba: lado / 2 - y * alto, centro: { x, y } };
}
