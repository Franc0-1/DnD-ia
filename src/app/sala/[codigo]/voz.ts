/**
 * La voz del DM, con lo que trae el navegador (speechSynthesis, gratis). Lo puro (partir la narración en voces y
 * elegir la voz de cada uno) está separado del parlante, para probarlo sin navegador.
 */

export interface Parte {
  /** null: el narrador. Si no, el PNJ que habla. */
  quien: string | null;
  texto: string;
}

/** Una línea de diálogo, como la escribe el DM: `Brenna: «Bienvenidos al faro»`. */
const DIALOGO = /^\s*[-—]?\s*([A-ZÁÉÍÓÚÑ][\p{L}'’ .-]{0,40}?)\s*:\s*[«"“](.+?)[»"”]\s*$/u;
const MAX_FRASE = 200; // Chrome corta las lecturas de más de ~15 s: se lee de a frases cortas.

/** Corta un texto en frases que el navegador lea enteras. */
export function enFrases(texto: string): string[] {
  const frases: string[] = [];
  for (const f of texto.split(/(?<=[.!?…»])\s+/u)) {
    let resto = f.trim();
    while (resto.length > MAX_FRASE) {
      const corte =
        resto.lastIndexOf(",", MAX_FRASE) > 40 ? resto.lastIndexOf(",", MAX_FRASE) + 1 : MAX_FRASE;
      frases.push(resto.slice(0, corte).trim());
      resto = resto.slice(corte).trim();
    }
    if (resto) frases.push(resto);
  }
  return frases;
}

/** Parte la narración en lo que dice el narrador y lo que dice cada PNJ (las líneas de diálogo). */
export function partirEnVoces(texto: string): Parte[] {
  const partes: Parte[] = [];
  for (const linea of texto.split("\n")) {
    if (!linea.trim()) continue;
    const d = DIALOGO.exec(linea);
    const parte = d ? { quien: d[1]!.trim(), texto: d[2]!.trim() } : { quien: null, texto: linea.trim() };
    const ultima = partes.at(-1);
    if (ultima && ultima.quien === parte.quien) ultima.texto += ` ${parte.texto}`;
    else partes.push(parte);
  }
  return partes;
}

export interface VozDisponible {
  name: string;
  lang: string;
}

const ORDEN_IDIOMA = ["es-ar", "es-419", "es-us", "es-mx", "es-es"];

/** Las voces en castellano, de la más rioplatense a la más lejana, y las neuronales (Edge) primero. */
export function vocesEnCastellano<V extends VozDisponible>(todas: readonly V[]): V[] {
  const rango = (v: V) => {
    const i = ORDEN_IDIOMA.indexOf(v.lang.toLowerCase().replace("_", "-"));
    return (i === -1 ? ORDEN_IDIOMA.length : i) * 2 + (/natural|online|neural/i.test(v.name) ? 0 : 1);
  };
  return todas.filter((v) => v.lang.toLowerCase().startsWith("es")).sort((a, b) => rango(a) - rango(b));
}

const hash = (s: string) => {
  let h = 2166136261;
  for (const c of s.toLowerCase()) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  return h >>> 0;
};

/**
 * La voz de cada uno: el narrador usa la mejor en castellano, tal cual; cada PNJ, siempre la misma para su nombre,
 * con su tono y velocidad, para que se distingan aunque haya pocas voces.
 */
export function vozDe<V extends VozDisponible>(quien: string | null, voces: readonly V[]) {
  if (!quien) return { voz: voces[0] ?? null, tono: 1, velocidad: 1 };
  const h = hash(quien);
  const otras = voces.length > 1 ? voces.slice(1) : voces;
  return {
    voz: otras[h % Math.max(1, otras.length)] ?? null,
    tono: 0.75 + ((h >>> 4) % 6) * 0.1, // de 0,75 a 1,25
    velocidad: 0.9 + ((h >>> 8) % 4) * 0.05, // de 0,9 a 1,05
  };
}

/** Lo que va a leer, ya armado: cada frase con su voz. */
export function guion<V extends VozDisponible>(texto: string, voces: readonly V[]) {
  const enCastellano = vocesEnCastellano(voces);
  return partirEnVoces(texto).flatMap((p) => {
    const v = vozDe(p.quien, enCastellano);
    return enFrases(p.texto).map((frase) => ({ ...v, quien: p.quien, frase }));
  });
}

/** Lee un texto con las voces del navegador. Corta lo que estaba leyendo si `cortar`. */
export function leer(texto: string, { cortar = false } = {}) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const s = window.speechSynthesis;
  if (cortar) s.cancel();
  for (const g of guion(texto, s.getVoices())) {
    const u = new SpeechSynthesisUtterance(g.frase);
    u.lang = g.voz?.lang ?? "es-AR";
    if (g.voz) u.voice = g.voz;
    u.pitch = g.tono;
    u.rate = g.velocidad;
    s.speak(u); // el navegador las encola en orden
  }
}

export const callar = () => typeof window !== "undefined" && window.speechSynthesis?.cancel();
export const hayVoz = () => typeof window !== "undefined" && "speechSynthesis" in window;
