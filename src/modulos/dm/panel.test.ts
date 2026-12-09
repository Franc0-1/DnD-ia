import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearSala, guardarPerfil, unirseASala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { guardarPersonaje, type Borrador } from "@/modulos/personajes";
import { crearRng } from "@/modulos/reglas";
import { guardarBibliaDePrueba } from "./biblia-prueba";
import { describirEvento, ejecutarHerramienta, enviarMensaje, verMesa } from "./index";

const uso = (id: string, name: string, input: unknown) =>
  ({ type: "tool_use", id, name, input }) as Anthropic.ToolUseBlock;

describe("registro de tiradas", () => {
  it("cuenta quién tiró qué, contra cuánto y si le salió", () => {
    expect(
      describirEvento("pedir_tirada", null, {
        resultado: {
          personaje: "Ana",
          tirada: "Atletismo",
          bono: 4,
          d20: 9,
          total: 13,
          cd: 15,
          exito: false,
        },
      }),
    ).toEqual({ texto: "Ana tiró Atletismo: 13 contra 15 (dado 9, +4) · no le salió", exito: false });
    expect(describirEvento("tirada", "Beto", { nombre: "Sigilo", bono: -1, d20: 12, total: 11 })).toEqual({
      texto: "Beto tiró Sigilo: 11 (dado 12, -1)",
      exito: null,
    });
    expect(
      describirEvento("aplicar_danio", null, {
        resultado: {
          personaje: "Ana",
          danio: 12,
          tipo: "cortante",
          pv: 0,
          pvMax: 12,
          estado: "inconsciente",
        },
      })!.texto,
    ).toBe("Ana recibió 12 de daño cortante · le quedan 0 de 12 PV, inconsciente");
    expect(describirEvento("registrar_hecho", null, {})).toBeNull();
  });
});

const ficha = (nombre: string): Borrador => ({
  nombre,
  raza: "Humano",
  clase: "guerrero",
  nivel: 1,
  xp: 0,
  trasfondo: "",
  alineamiento: "",
  atributos: { fue: 15, des: 14, con: 14, intel: 10, sab: 10, car: 10 },
  pvMax: 12,
  pvActual: 12,
  pvTemp: 0,
  ca: 16,
  velocidad: 30,
  competencias: [],
  rasgos: [],
  monedas: { cobre: 0, plata: 0, electro: 0, oro: 0, platino: 0 },
  historia: "",
  inspiracion: false,
});

describe.skipIf(!process.env.DATABASE_URL)("panel de la mesa (base real)", () => {
  const ana = crypto.randomUUID();
  const beto = crypto.randomUUID();
  const extranio = crypto.randomUUID();
  let codigo = "";
  let campania = "";
  const avisos = async () =>
    Number(
      (
        await db()`select count(*) from realtime.messages
          where topic = ${`sala:${campania}`} and event = 'mesa'`
      )[0]!.count,
    );

  beforeAll(async () => {
    for (const [id, nombre] of [
      [ana, "Ana"],
      [beto, "Beto"],
      [extranio, "Extraño"],
    ] as const)
      await guardarPerfil(id, nombre);
    codigo = await crearSala({ perfilId: ana, nombre: "Panel", modoMuerte: "suave" });
    await unirseASala(beto, codigo);
    await guardarPersonaje(ana, codigo, ficha("Ana"));
    campania = (await db()`select id from campania where codigo_sala = ${codigo}`)[0]!.id;
    await guardarBibliaDePrueba(campania);
  });

  afterAll(async () => {
    await db()`delete from campania where codigo_sala = ${codigo}`;
    await db()`delete from perfil where id in (${ana}, ${beto}, ${extranio})`;
    await db().end();
    delete (globalThis as { sqlDndIa?: unknown }).sqlDndIa;
  });

  it("quien no es de la sala no ve nada", async () => {
    expect(await verMesa(extranio, codigo)).toBeNull();
  });

  it("sin misión fijada muestra la premisa; con fijar_mision, la nueva", async () => {
    const antes = (await verMesa(beto, codigo))!;
    expect(antes.mision.descripcion).toContain("Puerto Grisal");
    expect(antes.tienePersonaje).toBe(false);

    await ejecutarHerramienta(
      campania,
      uso("toolu_m1", "fijar_mision", { titulo: "Encontrar al farero" }),
      crearRng(1),
    );
    await ejecutarHerramienta(
      campania,
      uso("toolu_m2", "fijar_mision", { titulo: "Rescatar a la hija", anterior: "fallida" }),
      crearRng(1),
    );
    expect((await verMesa(beto, codigo))!.mision).toEqual({
      titulo: "Rescatar a la hija",
      descripcion: null,
    });
    const misiones =
      await db()`select titulo, estado from mision where campania_id = ${campania} order by created_at`;
    expect(misiones.map((m) => m.estado)).toEqual(["fallida", "activa"]);
  });

  it("los mensajes secretos solo los ve su destinatario, y las tiradas salen en el registro", async () => {
    await enviarMensaje(ana, codigo, "Abro la puerta");
    const [pj] = await db()`select id from personaje where campania_id = ${campania}`;
    await db()`insert into mensaje (campania_id, autor_tipo, destinatario_id, contenido)
      values (${campania}, 'dm', ${pj!.id}, 'Ves una sombra que nadie más vio.')`;
    await ejecutarHerramienta(
      campania,
      uso("toolu_t1", "pedir_tirada", { personaje: "Ana", tirada: "atletismo", cd: 10 }),
      crearRng(3),
    );

    const deAna = (await verMesa(ana, codigo))!;
    expect(deAna.mensajes.map((m) => [m.autor, m.nombre, m.secreto])).toEqual([
      ["jugador", "Ana", false],
      ["dm", null, true],
    ]);
    expect(deAna.tiradas[0]!.texto).toMatch(/^Ana tiró Atletismo: \d+ contra 10/);
    expect((await verMesa(beto, codigo))!.mensajes).toHaveLength(1);
  });

  it("cada mensaje, evento o turno avisa a la sala, salvo el uso de la IA", async () => {
    const antes = await avisos();
    await db()`insert into evento (campania_id, tipo, actor, datos) values (${campania}, 'uso_ia', 'sistema', '{}')`;
    expect(await avisos()).toBe(antes);
    await enviarMensaje(ana, codigo, "Grito hola");
    await db()`insert into turno (campania_id) values (${campania})`;
    expect(await avisos()).toBe(antes + 2);
  });
});
