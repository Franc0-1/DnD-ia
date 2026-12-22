// Contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea, como en CI.
import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearSala, gestionarCampania, guardarPerfil, verSala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import {
  guardarPersonaje,
  prepararConjuros,
  subirDeNivel,
  verHoja,
  verMulticlase,
  type Borrador,
} from "@/modulos/personajes";
import { ejecutarHerramienta, tirarPedida } from "./index";

const ficha: Borrador = {
  nombre: "Ana",
  raza: "Humana",
  clase: "Clérigo",
  nivel: 2,
  xp: 2700,
  trasfondo: "",
  alineamiento: "",
  atributos: { fue: 10, des: 14, con: 14, intel: 14, sab: 16, car: 14 },
  pvMax: 17,
  pvActual: 17,
  pvTemp: 0,
  ca: 12,
  velocidad: 30,
  competencias: [],
  rasgos: [],
  equipo: [],
  ataques: [],
  conjuros: ["Luz (truco)", "Bendecir"],
  monedas: { cobre: 0, plata: 0, electro: 0, oro: 0, platino: 0 },
  historia: "",
  inspiracion: false,
};

describe.skipIf(!process.env.DATABASE_URL)("multiclase (base real)", () => {
  const yo = crypto.randomUUID();
  let codigo = "";
  let campania = "";
  let n = 0;
  const usar = async (name: string, input: unknown) => {
    const r = await ejecutarHerramienta(campania, {
      type: "tool_use",
      id: `toolu_m${n++}`,
      name,
      input,
    } as Anthropic.ToolUseBlock);
    expect(r.is_error, r.content as string).not.toBe(true);
    return JSON.parse(r.content as string);
  };
  const fila = async () => (await db()`select * from personaje where campania_id = ${campania}`)[0]!;

  beforeAll(async () => {
    await guardarPerfil(yo, "Yo");
    codigo = await crearSala({ perfilId: yo, nombre: "Multiclase", modoMuerte: "suave" });
    await guardarPersonaje(yo, codigo, ficha);
    campania = (await db()`select id from campania where codigo_sala = ${codigo}`)[0]!.id;
  });
  afterAll(async () => {
    await gestionarCampania(yo, codigo, "borrar");
  });

  it("dice en qué clases puede subir y qué le falta para las otras", async () => {
    const m = (await verMulticlase(yo, codigo))!;
    expect(m.opciones.map((o) => o.clase)).toContain("mago");
    expect(m.opciones.every((o) => o.nueva)).toBe(true);
    expect(m.faltan).toContainEqual({ clase: "barbaro", falta: ["Fuerza 13 (por bárbaro)"] });
    await expect(subirDeNivel(yo, codigo, { pv: "promedio", clase: "barbaro" })).rejects.toThrow(
      "Para sumar bárbaro te falta: Fuerza 13 (por bárbaro).",
    );
  });

  it("suma mago: sus conjuros quedan marcados y preparar los de clérigo no los toca", async () => {
    const mago = (await verMulticlase(yo, codigo))!.opciones.find((o) => o.clase === "mago")!;
    const trucos = mago.opciones.trucos.slice(0, 3).map((c) => c.nombre);
    const conjuros = mago.opciones.conjuros.slice(0, 6).map((c) => c.nombre);
    const r = await subirDeNivel(yo, codigo, { pv: "promedio", clase: "mago", trucos, conjuros });
    expect(r.texto).toContain("Ana subió a nivel 3 (mago 1): +6 PV");
    let hoja = (await verHoja(yo, codigo))!;
    expect(hoja).toMatchObject({ nivel: 3, clase: "Clérigo", otras_clases: [{ clase: "mago", nivel: 1 }] });
    expect(hoja.conjuros).toContain(`${trucos[0]} (truco, mago)`);
    expect(hoja.conjuros).toContain(`${conjuros[0]} (mago)`);
    // Clérigo 2 + mago 1 = lanzador 3.
    expect(hoja.espacios).toMatchObject({ 1: { max: 4 }, 2: { max: 2 } });
    expect(hoja.prepara).toMatchObject([
      { clase: "clerigo", cuantos: 5, nivelMaximo: 1, preparados: ["Bendecir"] },
      { clase: "mago", sinElegir: true },
    ]);

    await prepararConjuros(yo, codigo, ["Santuario"], "clerigo");
    hoja = (await verHoja(yo, codigo))!;
    expect(hoja.conjuros).toContain("Santuario");
    expect(hoja.conjuros).not.toContain("Bendecir");
    expect(hoja.conjuros.filter((c) => c.endsWith("mago)"))).toHaveLength(9);
    // El DM los reconoce sin la marca.
    expect((await usar("lanzar_conjuro", { personaje: "Ana", conjuro: conjuros[0] })).conjuro).toBe(
      conjuros[0],
    );
    expect((await verSala(yo, codigo))!.miembros[0]!.personaje!.clases).toBe("Clérigo 2 / mago 1");
  });

  it("en el descanso tira el dado más grande que le queda, y el largo devuelve los suyos", async () => {
    await db()`update personaje set pv_actual = 1, dados_golpe_usados = 2 where campania_id = ${campania}`;
    await usar("descanso_corto", {});
    await tirarPedida(yo, codigo);
    // Los dos de clérigo ya estaban gastados: sale el d6 de mago.
    expect(await fila()).toMatchObject({ dados_golpe_usados: 3, otras_clases: [{ dados_usados: 1 }] });
    await usar("descanso_largo", { comida: "del_lugar" });
    expect(await fila()).toMatchObject({ dados_golpe_usados: 2, otras_clases: [{ dados_usados: 1 }] });
  });

  it("reemplazar el personaje borra las clases que sumó el anterior", async () => {
    await guardarPersonaje(yo, codigo, { ...ficha, clase: "Guerrero" });
    expect((await verHoja(yo, codigo))!.otras_clases).toEqual([]);
  });
});
