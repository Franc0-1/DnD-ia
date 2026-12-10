// Las voces de la narración: quién dice cada parte (el narrador o un PNJ) y cómo se le pide a Azure que la lea.
// Puro: lo usan la pantalla (voz del navegador) y el servidor (voz de Azure).

export interface Parte {
  /** null: el narrador. Si no, el PNJ que habla. */
  quien: string | null;
  texto: string;
}

/** Una línea de diálogo, como la escribe el DM: `Brenna: «Bienvenidos al faro»`. */
const DIALOGO = /^\s*[-—]?\s*([A-ZÁÉÍÓÚÑ][\p{L}'’ .-]{0,40}?)\s*:\s*[«"“](.+?)[»"”]\s*$/u;

/** Parte la narración en lo que dice el narrador y lo que dice cada PNJ (las líneas de diálogo). */
export function partirEnVoces(texto: string): Parte[] {
  const partes: Parte[] = [];
  // Lo que el DM marca en **negrita** no se lee: se sacan los asteriscos.
  for (const linea of texto.replaceAll("**", "").split("\n")) {
    if (!linea.trim()) continue;
    const d = DIALOGO.exec(linea);
    const parte = d ? { quien: d[1]!.trim(), texto: d[2]!.trim() } : { quien: null, texto: linea.trim() };
    const ultima = partes.at(-1);
    if (ultima && ultima.quien === parte.quien) ultima.texto += ` ${parte.texto}`;
    else partes.push(parte);
  }
  return partes;
}

/** Un número fijo por nombre (sin importar mayúsculas): el mismo PNJ, siempre la misma voz. */
export function hashNombre(s: string) {
  let h = 2166136261;
  for (const c of s.toLowerCase()) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  return h >>> 0;
}

/** El narrador, con acento rioplatense. */
export const VOZ_NARRADOR = "es-AR-TomasNeural";
/** Las de los PNJ: rioplatenses primero y otras latinoamericanas para que se distingan. */
export const VOCES_PNJ = [
  "es-AR-ElenaNeural",
  "es-UY-MateoNeural",
  "es-UY-ValentinaNeural",
  "es-CL-LorenzoNeural",
  "es-CL-CatalinaNeural",
  "es-MX-JorgeNeural",
  "es-MX-DaliaNeural",
] as const;

const escaparXml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!,
  );

/** El SSML de una narración para Azure: el narrador con su voz y cada PNJ con la suya, en un solo pedido. */
export function ssmlDe(texto: string): string {
  const voces = partirEnVoces(texto).map((p) => {
    const voz = p.quien ? VOCES_PNJ[hashNombre(p.quien) % VOCES_PNJ.length]! : VOZ_NARRADOR;
    return `<voice name="${voz}">${escaparXml(p.texto)}</voice>`;
  });
  return `<speak version="1.0" xml:lang="es-AR">${voces.join("")}</speak>`;
}
