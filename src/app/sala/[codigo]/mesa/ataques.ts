/** Alcance en pies de las armas a distancia del SRD 5.1 (normal/máximo). */
const DISTANCIA: [string, string][] = [
  ["arco corto", "80/320"],
  ["arco largo", "150/600"],
  ["ballesta de mano", "30/120"],
  ["ballesta ligera", "80/320"],
  ["ballesta pesada", "100/400"],
  ["honda", "30/120"],
  ["dardo", "20/60"],
  ["cerbatana", "25/100"],
  ["red", "5/15"],
];
/** Las armas cuerpo a cuerpo con alcance de 10 pies. */
const LARGAS = ["alabarda", "guja", "pica", "látigo", "lanza de caballería"];

export interface Ataque {
  nombre: string;
  tipo: "Cuerpo a cuerpo" | "Distancia";
  ataque: string;
  danio: string;
  alcance: string;
}

/**
 * Lee una línea de la hoja ("Estoque: +5, 1d8+3 perforante") para mostrarla en partes.
 * Si no tiene esa forma (las hojas importadas traen cualquier texto), null: se muestra tal cual.
 */
export function leerAtaque(linea: string): Ataque | null {
  const m = /^(.+?):\s*([+-]\d+),\s*(.+)$/.exec(linea.trim());
  if (!m) return null;
  const nombre = m[1]!.trim();
  const clave = nombre.toLowerCase();
  const lejos = DISTANCIA.find(([arma]) => clave.includes(arma));
  return {
    nombre,
    tipo: lejos ? "Distancia" : "Cuerpo a cuerpo",
    ataque: m[2]!,
    danio: m[3]!.trim(),
    alcance: lejos ? `${lejos[1]} pies` : LARGAS.some((a) => clave.includes(a)) ? "10 pies" : "5 pies",
  };
}
