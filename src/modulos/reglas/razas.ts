import { reconocerClase } from "./clases";
import type { TipoDanio } from "./danio";
import { dotesDe, OTRAS_DOTES } from "./manual";
import type { ConClases } from "./multiclase";
import { RASGOS_DE_NIVEL_1 } from "./progresion";
import { rasgosDeSubclases } from "./subclases";

const VISION = "Visión en la oscuridad: ves 60 pies en la oscuridad como si hubiera poca luz";
const FEERICO = "Linaje feérico: ventaja para que no te hechicen, y la magia no te duerme";

/** Lo que trae cada raza, con palabras propias. Las compuestas van antes: "semielfo" también dice "elfo". */
const RASGOS: [RegExp, string[]][] = [
  [/semielf|half-elf/, [VISION, FEERICO, "Versátil con habilidades: sos competente en dos habilidades más"]],
  [
    /semiorc|half-orc/,
    [
      VISION,
      "Amenazador: sos competente en Intimidación",
      "Resistencia implacable: una vez por descanso largo, si caés a 0 PV quedás en 1",
      "Ataques salvajes: en un crítico cuerpo a cuerpo tirás un dado más",
    ],
  ],
  [
    /\belf|drow/,
    [
      VISION,
      "Sentidos agudos: sos competente en Percepción",
      FEERICO,
      "Trance: con 4 horas de meditación descansás como otros con 8 de sueño",
    ],
  ],
  [
    /enan|dwar/,
    [
      VISION,
      "Resistencia enana: ventaja contra el veneno, y te hace la mitad de daño",
      "Entrenamiento enano: sabés usar hachas y martillos",
      "Afinidad con la piedra: para saber de trabajos en piedra, tu competencia vale doble",
    ],
  ],
  [
    /median|halfling/,
    [
      "Afortunado: si sacás un 1 en un d20, volvés a tirar",
      "Valiente: ventaja contra el miedo",
      "Agilidad mediana: podés pasar por donde hay una criatura más grande que vos",
    ],
  ],
  [
    /draconid|dragonborn/,
    [
      "Linaje dracónico: descendés de un tipo de dragón",
      "Aliento: soltás la energía de tu linaje sobre los que están cerca, una vez por descanso",
      "Resistencia al daño de tu linaje: te hace la mitad",
    ],
  ],
  [
    /gnom/,
    [VISION, "Astucia gnómica: ventaja contra la magia en salvaciones de Inteligencia, Sabiduría y Carisma"],
  ],
  [
    /tiflin|tiefling/,
    [
      VISION,
      "Resistencia infernal: el fuego te hace la mitad de daño",
      "Legado infernal: magia de tu sangre, que crece con tu nivel",
    ],
  ],
  [/human/, ["Versátil: +1 a todos tus atributos"]],
];

const llana = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

/** El daño de cada linaje dracónico, por cómo figure en la hoja (el dragón o el tipo de daño). */
const LINAJES: [RegExp, TipoDanio][] = [
  [/\b(negro|cobre)\b|acido/, "acido"],
  [/\b(azul|bronce)\b|relampago|electric/, "relampago"],
  [/\b(verde)\b|veneno/, "veneno"],
  [/\b(plata|blanco)\b|\bfrio\b/, "frio"],
  [/\b(laton|oro|rojo|dorado)\b|fuego/, "fuego"],
];

/** El daño que resiste por su raza: el veneno los enanos, el fuego los tiflin y el de su linaje los dracónidos. */
export function resistenciasDeRaza(p: { raza: string; rasgos?: string[] | null }): TipoDanio[] {
  const raza = llana(p.raza);
  if (/\benan|dwarf/.test(raza)) return ["veneno"];
  if (/tiflin|tiefling/.test(raza)) return ["fuego"];
  if (!/draconid|dragonborn/.test(raza)) return [];
  const linaje = [
    raza,
    ...(p.rasgos ?? []).map(llana).filter((r) => /linaje|ancestr|dragon|aliento/.test(r)),
  ];
  return LINAJES.filter(([patron]) => linaje.some((x) => patron.test(x)))
    .map(([, tipo]) => tipo)
    .slice(0, 1);
}

/** Dureza enana (+1 PV por nivel): el del manual sin decir cuál es de las colinas. */
export const esEnanoDeLasColinas = (raza: string) => {
  const r = llana(raza).trim();
  return /\benan|dwarf/.test(r) && (/colina|hill/.test(r) || /^(enan[oa]|dwarf)$/.test(r));
};

/** Afortunado: el mediano vuelve a tirar un 1 en el d20. */
export const esMediano = (raza: string) => /median|halfling/.test(llana(raza));
export const esSemiorco = (raza: string) => /semiorc|half-orc/.test(llana(raza));

export const rasgosDeRaza = (raza: string) => RASGOS.find(([r]) => r.test(llana(raza)))?.[1] ?? [];

export interface Rasgo {
  nombre: string;
  queHace: string;
  de: "raza" | "clase" | "hoja";
}

/** "Furia: pegás más" en sus partes. Un título suelto ("Idiomas:") se lleva la línea que le sigue. */
export function leerRasgos(lineas: string[]): Pick<Rasgo, "nombre" | "queHace">[] {
  const r: { nombre: string; queHace: string }[] = [];
  for (let i = 0; i < lineas.length; i++) {
    const linea = lineas[i]!.trim();
    const corte = linea.indexOf(":");
    if (corte < 0) r.push({ nombre: linea, queHace: "" });
    else
      r.push({
        nombre: linea.slice(0, corte).trim(),
        queHace: corte === linea.length - 1 ? (lineas[++i]?.trim() ?? "") : linea.slice(corte + 1).trim(),
      });
  }
  return r.filter((x) => x.nombre);
}

/**
 * Todos sus rasgos: los de su raza, los del nivel 1 de su clase y los de sus subclases, que la hoja no siempre anota,
 * y los suyos. Las dotes van con su nombre y lo que hacen.
 */
export function rasgosDe(p: ConClases & { raza: string; rasgos: string[] }): Rasgo[] {
  const suyos = leerRasgos(p.rasgos).map((x) => {
    const [dote] = x.nombre === "Dote" ? dotesDe([`Dote: ${x.queHace}`]) : [];
    return dote && OTRAS_DOTES[dote] ? { nombre: `Dote: ${dote}`, queHace: OTRAS_DOTES[dote].texto } : x;
  });
  const primera = reconocerClase(p.clase);
  const ya = new Set(suyos.map((x) => llana(x.nombre)));
  const faltan = (lineas: string[], de: Rasgo["de"]) =>
    leerRasgos(lineas)
      .filter((x) => !ya.has(llana(x.nombre)))
      .map((x) => ({ ...x, de }));
  return [
    ...faltan(rasgosDeRaza(p.raza), "raza"),
    ...faltan([...(primera ? RASGOS_DE_NIVEL_1[primera] : []), ...rasgosDeSubclases(p)], "clase"),
    ...suyos.map((x) => ({ ...x, de: "hoja" as const })),
  ];
}
