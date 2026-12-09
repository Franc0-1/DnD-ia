import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { costoUsd } from "./index";

const uso = (model: string, u: Partial<Anthropic.Usage>) => ({
  model,
  usage: { input_tokens: 0, output_tokens: 0, ...u } as Anthropic.Usage,
});

describe("costo de una llamada", () => {
  it("Haiku 5.5: entrada, salida, escritura y lectura de caché por millón de tokens", () => {
    expect(costoUsd(uso("claude-haiku-5-5", { input_tokens: 100_000 }))).toBeCloseTo(0.01, 10);
    expect(costoUsd(uso("claude-haiku-5-5", { output_tokens: 1_000_000 }))).toBeCloseTo(0.5, 10);
    expect(costoUsd(uso("claude-haiku-5-5", { cache_creation_input_tokens: 80_000 }))).toBeCloseTo(0.01, 10);
    expect(costoUsd(uso("claude-haiku-5-5", { cache_read_input_tokens: 90_000 }))).toBeCloseTo(0.0009, 10);
  });

  it("Haiku 5.5 cobra 5 veces más con un prompt de más de 100K tokens", () => {
    expect(
      costoUsd(uso("claude-haiku-5-5", { input_tokens: 1_000, cache_read_input_tokens: 100_000 })),
    ).toBeCloseTo(((1_000 * 0.1 + 100_000 * 0.01) * 5) / 1_000_000, 10);
  });

  it("un modelo desconocido se cobra como Sonnet", () => {
    expect(costoUsd(uso("modelo-raro", { input_tokens: 1_000_000 }))).toBeCloseTo(2, 10);
    expect(costoUsd(uso("claude-sonnet-5-5", { cache_read_input_tokens: 1_000_000 }))).toBeCloseTo(0.1, 10);
  });
});
