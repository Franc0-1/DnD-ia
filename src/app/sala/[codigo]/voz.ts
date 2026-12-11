/**
 * La voz del DM: la de Azure si el servidor la tiene (un mp3 por narración) y, si no, la del navegador
 * (speechSynthesis, gratis). Lo puro (partir la narración en voces y
 * elegir la voz de cada uno) está separado del parlante, para probarlo sin navegador.
 */

import { hashNombre, partirEnVoces } from "@/modulos/reglas";

export { partirEnVoces };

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

/**
 * La voz de cada uno: el narrador usa la mejor en castellano, tal cual; cada PNJ, siempre la misma para su nombre,
 * con su tono y velocidad, para que se distingan aunque haya pocas voces.
 */
export function vozDe<V extends VozDisponible>(quien: string | null, voces: readonly V[]) {
  if (!quien) return { voz: voces[0] ?? null, tono: 1, velocidad: 1 };
  const h = hashNombre(quien);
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

let sinAzure = false; // el servidor no tiene Azure: no se le vuelve a preguntar en esta página
let cola = Promise.resolve();
let vuelta = 0; // sube al callar: lo que estaba en la cola ya no suena
let cortarAudio: (() => void) | null = null;

/** El mp3 de Azure de un mensaje del DM, o null si no hay (y entonces se lee con la voz del navegador). */
async function audioDe(mensajeId: string): Promise<Blob | null> {
  if (sinAzure) return null;
  const r = await fetch(`/voz/${mensajeId}`).catch(() => null);
  if (r?.status === 204) sinAzure = true;
  return r?.status === 200 ? r.blob() : null;
}

/**
 * Dice una narración del DM: con la voz de Azure si se puede y, si no, con la del navegador. Las narraciones suenan
 * en orden, una atrás de otra; el audio se pide ya, así está listo cuando le toca.
 */
export function decir(mensajeId: string, texto: string, { cortar = false } = {}) {
  if (typeof window === "undefined") return;
  if (cortar) callar();
  const mia = vuelta;
  const audio = audioDe(mensajeId);
  cola = cola.then(async () => {
    const blob = await audio;
    if (mia !== vuelta) return;
    if (!blob) return leer(texto);
    const url = URL.createObjectURL(blob);
    const a = new Audio(url);
    await new Promise<void>((fin) => {
      cortarAudio = () => {
        a.pause();
        fin();
      };
      a.onended = a.onerror = () => fin();
      a.play().catch(() => {
        leer(texto); // el navegador no dejó reproducir: al menos con su voz
        fin();
      });
    });
    cortarAudio = null;
    URL.revokeObjectURL(url);
  });
}

export function callar() {
  if (typeof window === "undefined") return;
  vuelta++;
  cortarAudio?.();
  window.speechSynthesis?.cancel();
}
export const hayVoz = () =>
  typeof window !== "undefined" && ("speechSynthesis" in window || "Audio" in window);

/**
 * Lo dictado, a partir de los resultados del reconocedor. En la compu cada resultado es un pedazo nuevo; en el
 * celu (Chrome de Android, Safari) cada uno repite lo anterior y agrega: si empieza igual que lo juntado, lo
 * reemplaza en vez de sumarlo, para no mandar «hola hola cómo hola cómo estás».
 */
export function unirDictado(pedazos: readonly string[]): string {
  let dicho = "";
  for (const p of pedazos) {
    const t = p.replace(/\s+/g, " ").trim();
    if (!t) continue;
    if (t.toLowerCase().startsWith(dicho.toLowerCase())) dicho = t;
    else if (!dicho.toLowerCase().endsWith(t.toLowerCase())) dicho = `${dicho} ${t}`;
  }
  return dicho;
}
