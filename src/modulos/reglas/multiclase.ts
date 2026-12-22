import { dadoDeGolpe, reconocerClase, type Clase } from "./clases";
import type { Atributo } from "./ficha";
import { esSubclaseSrd } from "./progresion";
import { NOMBRE_ATRIBUTO, NOMBRE_CLASE } from "./textos";

// Multiclase (SRD 5.1). La clase con la que empezó va en `clase` y `subclase`, `nivel` es el total, y las que sumó
// van en `otras_clases` con su nivel: el de la primera es lo que queda.

export interface OtraClase {
  clase: Clase;
  subclase: string | null;
  nivel: number;
  /** Los dados de golpe gastados de esta clase (`dados_golpe_usados` cuenta los de todas). */
  dados_usados?: number;
}

/** Las clases de un personaje, con los nombres de las columnas: una fila de `personaje` sirve tal cual. */
export interface ConClases {
  clase: string;
  subclase: string | null;
  nivel: number;
  otras_clases?: OtraClase[];
}

/** Cada clase con su nivel, la primera adelante. `id` es null si es una clase que no es del SRD. */
export function clasesDe(p: ConClases) {
  const otras = p.otras_clases ?? [];
  const primera = p.nivel - otras.reduce((n, o) => n + o.nivel, 0);
  return [{ clase: p.clase, subclase: p.subclase, nivel: primera }, ...otras].map((c) => ({
    id: reconocerClase(c.clase),
    clase: c.clase,
    subclase: c.subclase,
    nivel: c.nivel,
  }));
}

/** Su nivel en esa clase (0 si no la tiene), su subclase y si es la del SRD. */
export function enClase(p: ConClases, clase: Clase) {
  const c = clasesDe(p).find((x) => x.id === clase);
  return {
    nivel: c?.nivel ?? 0,
    subclase: c?.subclase ?? null,
    srd: !!c && esSubclaseSrd(clase, c.subclase),
  };
}

/** "guerrero 3", o "guerrero 3 / mago 2" si tiene más de una. */
export const textoClases = (p: Omit<ConClases, "subclase">) =>
  clasesDe({ ...p, subclase: null })
    .map((c, i) => `${i === 0 || !c.id ? c.clase : NOMBRE_CLASE[c.id]} ${c.nivel}`)
    .join(" / ");

/** Lo que pide cada clase para entrar en ella, o para salir a otra: 13 en todos los grupos (en uno del grupo). */
const REQUISITOS: Record<Clase, Atributo[][]> = {
  barbaro: [["fue"]],
  bardo: [["car"]],
  brujo: [["car"]],
  clerigo: [["sab"]],
  druida: [["sab"]],
  explorador: [["des"], ["sab"]],
  guerrero: [["fue", "des"]],
  hechicero: [["car"]],
  mago: [["intel"]],
  monje: [["des"], ["sab"]],
  paladin: [["fue"], ["car"]],
  picaro: [["des"]],
};
const MINIMO = 13;

/**
 * Lo que le falta para sumar esa clase: los atributos en 13 de la nueva y de las que ya tiene
 * ("Fuerza o Destreza 13 (por guerrero)"). Vacío si puede.
 */
export const faltaParaMulticlase = (
  p: ConClases,
  nueva: Clase,
  atributos: Record<Atributo, number>,
): string[] =>
  [...clasesDe(p).flatMap((c) => c.id ?? []), nueva].flatMap((c) =>
    REQUISITOS[c]
      .filter((grupo) => !grupo.some((a) => atributos[a] >= MINIMO))
      .map(
        (grupo) => `${grupo.map((a) => NOMBRE_ATRIBUTO[a]).join(" o ")} ${MINIMO} (por ${NOMBRE_CLASE[c]})`,
      ),
  );

/** Las competencias que da sumar cada clase (menos que empezar en ella; las habilidades se eligen aparte). */
export const COMPETENCIAS_AL_SUMAR: Partial<Record<Clase, string>> = {
  barbaro: "escudos, armas simples y marciales",
  bardo: "armadura ligera y un instrumento musical",
  brujo: "armadura ligera y armas simples",
  clerigo: "armadura ligera y media, y escudos",
  druida: "armadura ligera y media, y escudos (que no sean de metal)",
  explorador: "armadura ligera y media, escudos, armas simples y marciales",
  guerrero: "armadura ligera y media, escudos, armas simples y marciales",
  monje: "armas simples y espadas cortas",
  paladin: "armadura ligera y media, escudos, armas simples y marciales",
  picaro: "armadura ligera y herramientas de ladrón",
};

/** El dado de golpe de su clase; una clase rara (de un PDF importado) usa d8. */
export const carasDe = (clase: string) => (reconocerClase(clase) ? dadoDeGolpe(clase) : 8);

/** Los dados de golpe de cada clase: cuántos tiene y cuántos gastó. En el orden de `clasesDe`. */
export function dadosDe(p: ConClases & { dados_golpe_usados: number }) {
  const otras = p.otras_clases ?? [];
  const deOtras = otras.reduce((n, o) => n + (o.dados_usados ?? 0), 0);
  return clasesDe(p).map((c, i) => ({
    caras: carasDe(c.clase),
    total: c.nivel,
    usados: Math.min(c.nivel, i === 0 ? p.dados_golpe_usados - deOtras : (otras[i - 1]!.dados_usados ?? 0)),
  }));
}
type Dados = ReturnType<typeof dadosDe>;

/** El dado más grande que le queda sin gastar, o null. */
export const mejorDado = (dados: Dados) =>
  dados.filter((d) => d.usados < d.total).sort((a, b) => b.caras - a.caras)[0]?.caras ?? null;

/** Gasta un dado de esas caras. */
export function gastarDado(dados: Dados, caras: number): Dados {
  const i = dados.findIndex((d) => d.caras === caras && d.usados < d.total);
  return dados.map((d, j) => (j === i ? { ...d, usados: d.usados + 1 } : d));
}

/** Vuelven `cuantos` dados, los más grandes primero. */
export function devolverDados(dados: Dados, cuantos: number): Dados {
  const r = dados.map((d) => ({ ...d }));
  for (const d of [...r].sort((a, b) => b.caras - a.caras)) {
    const vuelven = Math.min(cuantos, d.usados);
    d.usados -= vuelven;
    cuantos -= vuelven;
  }
  return r;
}

/** Cómo se guardan: el total en `dados_golpe_usados` y los de cada clase sumada en la suya. */
export const guardarDados = (p: ConClases, dados: Dados) => ({
  dados_golpe_usados: dados.reduce((n, d) => n + d.usados, 0),
  otras_clases: (p.otras_clases ?? []).map((o, i) => ({ ...o, dados_usados: dados[i + 1]!.usados })),
});
