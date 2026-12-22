import { ErrorReglas } from "./azar";
import { textoPrecio } from "./monedas";

// Tiempo libre entre aventuras (SRD 5.1): costo de vida, artesanía, oficio, entrenamiento. En piezas de cobre.

/** Lo que cuesta vivir un día, según cómo. Incluye techo, comida y bebida. */
export const COSTO_DE_VIDA = {
  miserable: 0,
  escualido: 10,
  pobre: 20,
  modesto: 100,
  comodo: 200,
  rico: 400,
  aristocratico: 1000,
} as const;
export type Vida_Diaria = keyof typeof COSTO_DE_VIDA;

/** El nivel de vida que paga cada trabajo: el oficio común, el de un gremio y el del que vive del espectáculo. */
export const VIDA_DEL_OFICIO = { comun: 100, gremio: 200, espectaculo: 400 } as const;
export type Oficio = keyof typeof VIDA_DEL_OFICIO;
/** Fabricando se vive modesto gratis (o cómodo a mitad de precio). */
export const VIDA_DEL_ARTESANO = 100;

/** Valor de mercado que avanza por día cada persona que fabrica. */
export const ARTESANIA_POR_DIA = 500;
export const DIAS_DE_ENTRENAMIENTO = 250;
/** Lo que cuesta por día el maestro, o investigar. */
export const COSTO_DE_ESTUDIO = 100;
export const DIAS_PARA_RECUPERARSE = 3;
export const CD_RECUPERARSE = 15;

/** Lo que paga por `dias` de vida quien ya tiene cubierto hasta `cubierto` por día con su trabajo. */
export const costoDeVida = (vida: Vida_Diaria, dias: number, cubierto = 0) =>
  Math.max(0, COSTO_DE_VIDA[vida] - cubierto) * dias;

/** Algo que lleva muchos días. `total` y `hecho`: piezas de cobre si es artesanía, días si se aprende. */
export interface Proyecto {
  tipo: "artesania" | "idioma" | "herramienta";
  que: string;
  /** Artesanía: el tipo de objeto que sale. */
  objeto?: string;
  total: number;
  hecho: number;
}

/** Suma `dias` de trabajo de `personas`: cuánto queda hecho y cuántos de esos días hicieron falta. */
export function avanzar(p: Proyecto, dias: number, personas = 1) {
  if (!Number.isInteger(dias) || dias < 1) throw new ErrorReglas(`Días inválidos: ${dias}`);
  const porDia = p.tipo === "artesania" ? ARTESANIA_POR_DIA * personas : 1;
  const usados = Math.min(dias, Math.ceil((p.total - p.hecho) / porDia));
  const hecho = Math.min(p.total, p.hecho + usados * porDia);
  return { proyecto: { ...p, hecho }, usados, listo: hecho >= p.total };
}

/** "Fabrica Cota de malla: 25 po de 75 po (faltan 10 días)" */
export function textoProyecto(p: Proyecto): string {
  if (p.tipo === "artesania") {
    const faltan = Math.ceil((p.total - p.hecho) / ARTESANIA_POR_DIA);
    return `Fabrica ${p.que}: ${p.hecho ? textoPrecio(p.hecho) : "0"} de ${textoPrecio(p.total)} (${faltan === 1 ? "falta 1 día" : `faltan ${faltan} días`})`;
  }
  return `Aprende ${p.tipo === "idioma" ? "el idioma " : "a usar "}${p.que}: ${p.hecho} de ${p.total} días`;
}
