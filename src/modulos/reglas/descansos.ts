import { ErrorReglas, entero, type Rng } from "./azar";
import { curar, validarVida, type Vida } from "./vida";

/** Dados de golpe de un personaje: tiene uno por nivel. */
export interface DadosDeGolpe {
  caras: number;
  total: number;
  usados: number;
}

/**
 * Por nivel de conjuro. `extra`: los que creó un hechicero con puntos de hechicería (se van con el descanso largo).
 * `pacto`: cuántos de esos son de la magia de pacto del brujo, y `pacto_usados`, cuántos de los gastados: vuelven
 * con el descanso corto. Se gastan primero.
 */
export type EspaciosConjuro = Record<
  string,
  { max: number; usados: number; extra?: number; pacto?: number; pacto_usados?: number }
>;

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
  const dado = entero(rng, 1, d.caras);
  const curado = Math.max(0, dado + modCon);
  return { vida: curar(v, curado), dados: { ...d, usados: d.usados + 1 }, dado, curado };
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

/** Gasta un espacio (tiene que quedar uno): los de pacto primero, que vuelven antes. */
export function gastarEspacio(e: EspaciosConjuro[string]) {
  e.usados++;
  if (e.pacto && (e.pacto_usados ?? 0) < e.pacto) e.pacto_usados = (e.pacto_usados ?? 0) + 1;
}

/** Recupera un espacio gastado: primero los que no son de pacto. */
export function devolverEspacio(e: EspaciosConjuro[string]) {
  e.usados--;
  if (e.pacto_usados && e.pacto_usados > e.usados) e.pacto_usados = e.usados;
}

/** Descanso corto: vuelven los espacios de la magia de pacto del brujo. */
export const recuperarPacto = (espacios: EspaciosConjuro): EspaciosConjuro =>
  Object.fromEntries(
    Object.entries(espacios).map(([n, e]) => [
      n,
      e.pacto ? { ...e, usados: e.usados - (e.pacto_usados ?? 0), pacto_usados: 0 } : e,
    ]),
  );

/** Los espacios de conjuro vuelven todos con el descanso largo. */
export function recuperarEspacios(espacios: EspaciosConjuro): EspaciosConjuro {
  return Object.fromEntries(
    Object.entries(espacios).map(([nivel, e]) => [nivel, { max: e.max - (e.extra ?? 0), usados: 0 }]),
  );
}
