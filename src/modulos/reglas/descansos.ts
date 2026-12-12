import { ErrorReglas, entero, type Rng } from "./azar";
import { curar, validarVida, type Vida } from "./vida";

/** Dados de golpe de un personaje: tiene uno por nivel. */
export interface DadosDeGolpe {
  caras: number;
  total: number;
  usados: number;
}

/** Por nivel de conjuro. `extra`: los que creó un hechicero con puntos de hechicería (se van con el descanso largo). */
export type EspaciosConjuro = Record<string, { max: number; usados: number; extra?: number }>;

function validarDados(d: DadosDeGolpe) {
  const ok =
    [6, 8, 10, 12].includes(d.caras) &&
    Number.isInteger(d.total) &&
    d.total >= 1 &&
    d.total <= 20 &&
    Number.isInteger(d.usados) &&
    d.usados >= 0 &&
    d.usados <= d.total;
  if (!ok) throw new ErrorReglas(`Dados de golpe inválidos: ${JSON.stringify(d)}`);
}

/** Descanso corto: gasta un dado de golpe y cura lo que sale + Constitución. */
export function gastarDadoDeGolpe(v: Vida, d: DadosDeGolpe, modCon: number, rng: Rng) {
  validarVida(v);
  validarDados(d);
  if (v.estado === "muerto") throw new ErrorReglas("Un muerto no descansa");
  if (d.usados >= d.total) throw new ErrorReglas("No quedan dados de golpe");
  const curado = Math.max(0, entero(rng, 1, d.caras) + modCon);
  return { vida: curar(v, curado), dados: { ...d, usados: d.usados + 1 }, curado };
}

/**
 * Descanso largo: recupera todos los PV y la mitad de los dados de golpe (al menos uno).
 * Los PV temporales se pierden. Sin al menos 1 PV al empezar, no sirve.
 */
export function descansoLargo(v: Vida, d: DadosDeGolpe): { vida: Vida; dados: DadosDeGolpe } {
  validarVida(v);
  validarDados(d);
  if (v.pv === 0) return { vida: v, dados: d };
  const recupera = Math.max(1, Math.floor(d.total / 2));
  return {
    vida: { ...v, pv: v.pvMax, pvTemp: 0 },
    dados: { ...d, usados: Math.max(0, d.usados - recupera) },
  };
}

/** Los espacios de conjuro vuelven con el descanso largo (los del brujo, también con el corto). */
export function recuperarEspacios(espacios: EspaciosConjuro): EspaciosConjuro {
  return Object.fromEntries(
    Object.entries(espacios).map(([nivel, e]) => [nivel, { max: e.max - (e.extra ?? 0), usados: 0 }]),
  );
}
