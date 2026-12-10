import { describe, expect, it } from "vitest";
import { enFrases, guion, partirEnVoces, vocesEnCastellano, vozDe } from "./voz";

const VOCES = [
  { name: "English", lang: "en-US" },
  { name: "Google español", lang: "es-ES" },
  { name: "Microsoft Tomas Online (Natural) - Spanish (Argentina)", lang: "es-AR" },
  { name: "Microsoft Elena Online (Natural) - Spanish (Argentina)", lang: "es-AR" },
  { name: "Google español de Estados Unidos", lang: "es-US" },
];

describe("voz del DM", () => {
  it("separa al narrador de cada PNJ que habla", () => {
    const texto = `La puerta se abre con un crujido.
Brenna: «Bienvenidos al Faro Roto, viajeros.»
— Viejo Tom: "No le crean nada."

El viento sopla. Afuera llueve.`;
    expect(partirEnVoces(texto)).toEqual([
      { quien: null, texto: "La puerta se abre con un crujido." },
      { quien: "Brenna", texto: "Bienvenidos al Faro Roto, viajeros." },
      { quien: "Viejo Tom", texto: "No le crean nada." },
      { quien: null, texto: "El viento sopla. Afuera llueve." },
    ]);
    // Un "Nota: algo" sin comillas no es diálogo.
    expect(partirEnVoces("Anteriormente en Faro: pasó algo.")).toEqual([
      { quien: null, texto: "Anteriormente en Faro: pasó algo." },
    ]);
  });

  it("corta en frases cortas para que Chrome no se trabe", () => {
    expect(enFrases("Hola. ¿Cómo andás? ¡Bien!")).toEqual(["Hola.", "¿Cómo andás?", "¡Bien!"]);
    const larga = `${"palabra ".repeat(20).trim()}, ${"otra ".repeat(40).trim()}`;
    expect(enFrases(larga).every((f) => f.length <= 200)).toBe(true);
    expect(enFrases(larga).join(" ")).toBe(larga);
  });

  it("el narrador usa la mejor voz en castellano y cada PNJ siempre la misma, distinta", () => {
    const es = vocesEnCastellano(VOCES);
    expect(es.map((v) => v.lang)).toEqual(["es-AR", "es-AR", "es-US", "es-ES"]);
    expect(vozDe(null, es)).toEqual({ voz: es[0], tono: 1, velocidad: 1 });
    expect(vozDe("Brenna", es)).toEqual(vozDe("brenna", es));
    expect(vozDe("Brenna", es).voz).not.toBe(es[0]);
    const tonos = new Set(
      ["Brenna", "Tom", "Ulric", "Sara", "Morgana"].map((n) => JSON.stringify(vozDe(n, es))),
    );
    expect(tonos.size).toBeGreaterThan(2);
    // Sin voces en castellano, igual lee (con la del idioma por defecto).
    expect(vozDe("Brenna", [])).toMatchObject({ voz: null });
  });

  it("arma el guion: cada frase con su voz", () => {
    const g = guion("Llueve. Mucho.\nBrenna: «Pasen.»", VOCES);
    expect(g.map((x) => [x.quien, x.frase])).toEqual([
      [null, "Llueve."],
      [null, "Mucho."],
      ["Brenna", "Pasen."],
    ]);
    expect(g[0]!.voz?.lang).toBe("es-AR");
  });
});
