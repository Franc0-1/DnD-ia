import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearSala, guardarPerfil } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { guardarPersonaje, type Borrador } from "@/modulos/personajes";
import { crearRng } from "@/modulos/reglas";
import { definicionesHerramientas, ejecutarHerramienta } from "./index";

const uso = (name: string, input: unknown, id = `toolu_${crypto.randomUUID()}`): Anthropic.ToolUseBlock =>
  ({ type: "tool_use", id, name, input }) as Anthropic.ToolUseBlock;
const datos = (r: Anthropic.ToolResultBlockParam) => JSON.parse(r.content as string);

describe("definiciones de herramientas", () => {
  it("tienen nombres que acepta la API y esquemas de objeto", () => {
    expect(definicionesHerramientas.map((d) => d.name)).toEqual([
      "tirar_dados",
      "pedir_tirada",
      "aplicar_danio",
      "curar",
      "dar_objeto",
      "registrar_hecho",
      "fijar_mision",
      "cambiar_escena",
      "iniciar_combate",
      "atacar",
      "pasar_turno",
      "terminar_combate",
    ]);
    for (const d of definicionesHerramientas) {
      expect(d.name).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
      expect(d.input_schema.type).toBe("object");
      expect(d.input_schema).not.toHaveProperty("$schema");
    }
  });

  it("los campos con valor por defecto son opcionales para la IA", () => {
    const danio = definicionesHerramientas.find((d) => d.name === "aplicar_danio")!;
    expect(danio.input_schema.required).toEqual(["personaje", "dados", "tipo"]);
  });
});

describe("entradas inválidas vuelven a la IA como error, sin tocar la base", () => {
  it.each([
    ["herramienta que no existe", uso("lanzar_meteoro", {}), /No existe/],
    ["falta un campo", uso("aplicar_danio", { personaje: "Franco", tipo: "fuego" }), /dados/],
    ["valor fuera de rango", uso("pedir_tirada", { personaje: "Franco", tirada: "sigilo", cd: 99 }), /cd/],
    ["tirada desconocida", uso("pedir_tirada", { personaje: "Franco", tirada: "volar", cd: 10 }), /tirada/],
    ["tipo de daño inventado", uso("aplicar_danio", { personaje: "F", dados: "1d6", tipo: "amor" }), /tipo/],
  ])("%s", async (_, pedido, mensaje) => {
    const r = await ejecutarHerramienta("00000000-0000-0000-0000-000000000000", pedido);
    expect(r).toMatchObject({ tool_use_id: pedido.id, is_error: true });
    expect(r.content).toMatch(mensaje);
  });
});

const franco: Borrador = {
  nombre: "Franco",
  raza: "Alto Elfo",
  clase: "guerrero",
  nivel: 1,
  xp: 0,
  trasfondo: "Noble",
  alineamiento: "",
  atributos: { fue: 15, des: 15, con: 14, intel: 9, sab: 10, car: 12 },
  pvMax: 12,
  pvActual: 12,
  pvTemp: 0,
  ca: 14,
  velocidad: 30,
  competencias: ["salvacion:fue", "habilidad:atletismo"],
  rasgos: [],
  monedas: { cobre: 0, plata: 0, electro: 0, oro: 0, platino: 0 },
  historia: "",
  inspiracion: false,
};

// Contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea, como en CI.
describe.skipIf(!process.env.DATABASE_URL)("herramientas del DM (base real)", () => {
  const duenio = crypto.randomUUID();
  let campania = "";
  const ejecutar = (pedido: Anthropic.ToolUseBlock) => ejecutarHerramienta(campania, pedido, crearRng(3));
  const pv = async () =>
    (await db()`select pv_actual, estado from personaje where campania_id = ${campania}`)[0]!;
  const eventos = async () =>
    Number((await db()`select count(*) from evento where campania_id = ${campania}`)[0]!.count);

  beforeAll(async () => {
    await guardarPerfil(duenio, "Dueño");
    const codigo = await crearSala({ perfilId: duenio, nombre: "Herramientas", modoMuerte: "suave" });
    await guardarPersonaje(duenio, codigo, franco);
    campania = (await db()`select id from campania where codigo_sala = ${codigo}`)[0]!.id;
  });

  afterAll(async () => {
    await db()`delete from campania where duenio_id = ${duenio}`;
    await db()`delete from perfil where id = ${duenio}`;
    await db().end();
    delete (globalThis as { sqlDndIa?: unknown }).sqlDndIa;
  });

  it("aplicar_danio descuenta PV, deja el evento, y un reintento no lo aplica dos veces", async () => {
    const pedido = uso("aplicar_danio", { personaje: "franco", dados: "1d4+1", tipo: "cortante" });
    const r = await ejecutar(pedido);
    expect(r.is_error).toBeUndefined();
    const { danio } = datos(r);
    expect(danio).toBeGreaterThanOrEqual(2);
    expect((await pv()).pv_actual).toBe(12 - danio);

    expect(datos(await ejecutar(pedido))).toEqual(datos(r));
    expect((await pv()).pv_actual).toBe(12 - danio);
    const [ev] = await db()`select tipo, actor, datos from evento where tool_use_id = ${pedido.id}`;
    expect(ev).toMatchObject({ tipo: "aplicar_danio", actor: "dm", datos: { resultado: { danio } } });
  });

  it("a 0 PV queda inconsciente (modo suave) y curar lo despierta", async () => {
    await ejecutar(uso("aplicar_danio", { personaje: "Franco", dados: "50", tipo: "fuego" }));
    expect(await pv()).toEqual({ pv_actual: 0, estado: "inconsciente" });
    const r = datos(await ejecutar(uso("curar", { personaje: "Franco", dados: "2d4+2" })));
    expect(r.curado).toBeGreaterThanOrEqual(4);
    expect(await pv()).toEqual({ pv_actual: r.curado, estado: "consciente" });
  });

  it("pedir_tirada usa el bono de la hoja", async () => {
    const r = datos(
      await ejecutar(uso("pedir_tirada", { personaje: "Franco", tirada: "atletismo", cd: 12 })),
    );
    expect(r).toMatchObject({ tirada: "Atletismo", bono: 4, cd: 12 });
    expect(r.total).toBe(r.d20[0] + 4);
    expect(r.exito).toBe(r.total >= 12);
  });

  it("dar_objeto suma al inventario", async () => {
    await ejecutar(
      uso("dar_objeto", { personaje: "Franco", objeto: "Poción de curación", tipo: "consumible" }),
    );
    const segunda = uso("dar_objeto", {
      personaje: "Franco",
      objeto: "poción de curación",
      tipo: "consumible",
      cantidad: 2,
    });
    expect(datos(await ejecutar(segunda))).toEqual({
      personaje: "Franco",
      objeto: "Poción de curación",
      recibio: 2,
      tiene: 3,
    });
  });

  it("tirar_dados y registrar_hecho", async () => {
    const t = datos(await ejecutar(uso("tirar_dados", { expresion: "2d6", motivo: "ataque del goblin" })));
    expect(t.total).toBe(t.dados[0] + t.dados[1]);
    await ejecutar(uso("registrar_hecho", { texto: "Le prometieron ayuda a Tala", importancia: 2 }));
    const [h] = await db()`select texto, importancia from hecho where campania_id = ${campania}`;
    expect(h).toEqual({ texto: "Le prometieron ayuda a Tala", importancia: 2 });
  });

  it("un nombre inexistente o dados mal escritos vuelven como error y no cambian nada", async () => {
    const antes = await eventos();
    const nadie = await ejecutar(uso("curar", { personaje: "Gandalf", dados: "1d4" }));
    expect(nadie).toMatchObject({ is_error: true });
    expect(nadie.content).toMatch(/Gandalf.*Franco/);
    const malos = await ejecutar(uso("aplicar_danio", { personaje: "Franco", dados: "1d7", tipo: "fuego" }));
    expect(malos).toMatchObject({ is_error: true });
    expect(await eventos()).toBe(antes);
  });
});
