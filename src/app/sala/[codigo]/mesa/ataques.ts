import { leerLineaDeAtaque, queHaceArma, rangoDeDados, reconocerArma } from "@/modulos/reglas";

export interface Ataque {
  nombre: string;
  tipo: "Cuerpo a cuerpo" | "Distancia";
  ataque: string;
  danio: string;
  alcance: string;
  /** Cómo se usa y cuánto daño hace, para quien no conoce las reglas. */
  queHace: string;
}

/**
 * Lee una línea de la hoja ("Estoque: +5, 1d8+3 perforante") para mostrarla en partes.
 * Si no tiene esa forma (las hojas importadas traen cualquier texto), null: se muestra tal cual.
 */
export function leerAtaque(linea: string): Ataque | null {
  const a = leerLineaDeAtaque(linea);
  if (!a) return null;
  const arma = reconocerArma(a.nombre);
  const [min, max] = rangoDeDados(a.danio);
  return {
    nombre: a.nombre,
    tipo: arma?.largo ? "Distancia" : "Cuerpo a cuerpo",
    ataque: a.bono >= 0 ? `+${a.bono}` : `${a.bono}`,
    danio: `${a.danio} ${a.tipo}`.trim(),
    alcance: arma?.largo ? `${arma.alcance}/${arma.largo} pies` : `${arma?.alcance ?? 5} pies`,
    queHace: `${min === max ? `Hace ${min} de daño.` : `Hace de ${min} a ${max} de daño.`} ${
      arma ? queHaceArma(arma) : "Pega de cerca: tenés que estar al lado del enemigo."
    }`,
  };
}
