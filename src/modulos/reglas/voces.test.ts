import { describe, expect, it } from "vitest";
import { ssmlDe, VOCES_PNJ, VOZ_NARRADOR } from "./voces";

describe("ssmlDe", () => {
  it("el narrador con la voz rioplatense y cada PNJ con la suya, siempre la misma", () => {
    const s = ssmlDe("La puerta cruje.\nBrenna: «Bienvenidos.»\nAfuera llueve.\nBRENNA: «Pasen.»");
    const voces = [...s.matchAll(/<voice name="([^"]+)">/g)].map((m) => m[1]);
    expect(voces).toHaveLength(4);
    expect(voces[0]).toBe(VOZ_NARRADOR);
    expect(voces[2]).toBe(VOZ_NARRADOR);
    expect(VOCES_PNJ).toContain(voces[1]);
    expect(voces[3]).toBe(voces[1]); // Brenna suena igual aunque la escriban en mayúsculas
    expect(s.startsWith('<speak version="1.0" xml:lang="es-AR">')).toBe(true);
  });

  it("escapa lo que rompería el XML", () => {
    expect(ssmlDe(`Tom & Jerry <dicen> "hola" y 'chau'`)).toContain(
      "Tom &amp; Jerry &lt;dicen&gt; &quot;hola&quot; y &apos;chau&apos;",
    );
  });
});
