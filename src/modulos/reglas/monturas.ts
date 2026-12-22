/** Un animal para montar (SRD 5.1), con lo que cuenta en una pelea. */
export interface Montura {
  nombre: string;
  ca: number;
  pv: number;
  velocidad: number;
  tamanio: "mediano" | "grande";
}

const TABLA: [RegExp, Montura][] = [
  [
    /(caballo|corcel|yegua) de (guerra|batalla)|warhorse/,
    { nombre: "Caballo de guerra", ca: 11, pv: 19, velocidad: 60, tamanio: "grande" },
  ],
  [
    /caballo de tiro|draft horse/,
    { nombre: "Caballo de tiro", ca: 10, pv: 19, velocidad: 40, tamanio: "grande" },
  ],
  [/\bponis?\b|pony/, { nombre: "Poni", ca: 10, pv: 11, velocidad: 40, tamanio: "mediano" }],
  [/\bmulas?\b|\bburros?\b|mule/, { nombre: "Mula", ca: 10, pv: 11, velocidad: 40, tamanio: "mediano" }],
  [/camello|camel/, { nombre: "Camello", ca: 9, pv: 15, velocidad: 50, tamanio: "grande" }],
  [/mastin|mastiff/, { nombre: "Mastín", ca: 12, pv: 5, velocidad: 40, tamanio: "mediano" }],
  [/\balces?\b|\belk\b/, { nombre: "Alce", ca: 10, pv: 13, velocidad: 50, tamanio: "grande" }],
  [
    /\bcaballos?\b|\byeguas?\b|corcel|riding horse/,
    { nombre: "Caballo de monta", ca: 10, pv: 13, velocidad: 60, tamanio: "grande" },
  ],
];

/** La montura que nombra ese texto ("Mi caballo Trueno"), o null. No confunde la silla con el caballo. */
export function reconocerMontura(texto: string): Montura | null {
  const t = texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  if (/silla|alforja|herradura|bocado|brida|barda|figur|amuleto|cola de|pelo de|lanza de/.test(t))
    return null;
  return TABLA.find(([clave]) => clave.test(t))?.[1] ?? null;
}

/** Armas que pegan bien bajo el agua: de cerca, y a distancia (hasta su alcance normal). */
const DE_CERCA_EN_EL_AGUA = ["Daga", "Jabalina", "Espada corta", "Lanza", "Tridente"];
const DE_LEJOS_EN_EL_AGUA = [
  ...["Ballesta de mano", "Ballesta ligera", "Ballesta pesada", "Jabalina", "Lanza", "Tridente", "Dardo"],
];
export const pegaBienEnElAgua = (arma: string | null, aDistancia: boolean) =>
  !!arma && (aDistancia ? DE_LEJOS_EN_EL_AGUA : DE_CERCA_EN_EL_AGUA).includes(arma);
