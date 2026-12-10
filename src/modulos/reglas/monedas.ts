import { ErrorReglas } from "./azar";

// Monedas del SRD. Todo se cuenta en piezas de cobre (pc) para no usar decimales.
export interface Monedas {
  cobre: number;
  plata: number;
  electro: number;
  oro: number;
  platino: number;
}

const VALOR_PC: Monedas = { cobre: 1, plata: 10, electro: 50, oro: 100, platino: 1000 };
const SIGLA: Record<keyof Monedas, string> = {
  platino: "ppt",
  oro: "po",
  electro: "pe",
  plata: "pp",
  cobre: "pc",
};

export const enCobre = (m: Monedas) =>
  (Object.keys(VALOR_PC) as (keyof Monedas)[]).reduce((t, k) => t + m[k] * VALOR_PC[k], 0);

/** Piezas de oro (con decimales, como las escribe la IA) a piezas de cobre. */
export const pcDeOro = (po: number) => Math.round(po * 100);

/** Pasa cobre a oro, plata y cobre: lo que se da de cambio. */
const enOro = (pc: number): Monedas => ({
  cobre: pc % 10,
  plata: Math.floor(pc / 10) % 10,
  electro: 0,
  oro: Math.floor(pc / 100),
  platino: 0,
});

/** Suma pc a la bolsa como oro, plata y cobre. */
export function sumarMonedas(m: Monedas, pc: number): Monedas {
  const extra = enOro(pc);
  return { ...m, cobre: m.cobre + extra.cobre, plata: m.plata + extra.plata, oro: m.oro + extra.oro };
}

/**
 * Paga pc con la bolsa y devuelve lo que queda. Las de platino que alcancen se conservan; el resto vuelve
 * como oro, plata y cobre, como si el mercader diera cambio.
 * shortcut: el electro se cambia siempre a oro y plata; respetarlo si alguien junta electro a propósito.
 */
export function pagarMonedas(m: Monedas, pc: number): Monedas {
  const total = enCobre(m);
  if (pc > total) throw new ErrorReglas(`No alcanza: cuesta ${textoPrecio(pc)} y tiene ${textoMonedas(m)}.`);
  const resto = total - pc;
  const platino = Math.min(m.platino, Math.floor(resto / 1000));
  return { ...enOro(resto - platino * 1000), platino };
}

export const textoMonedas = (m: Monedas) =>
  (["platino", "oro", "electro", "plata", "cobre"] as const)
    .filter((k) => m[k] > 0)
    .map((k) => `${m[k]} ${SIGLA[k]}`)
    .join(", ") || "sin monedas";

export const textoPrecio = (pc: number) => textoMonedas(enOro(pc));
