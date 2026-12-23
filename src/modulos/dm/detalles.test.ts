// Detalles del Manual: levantarse, miedo, muerte fuera de combate, luces, kit y componentes. Contra la base local.
import { ejecutarYEmpezar } from "./iniciativa-de-prueba";
import { pedirSalvacionesDeMuerte } from "./herramienta";
import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { crearSala, guardarPerfil, unirseASala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { guardarPersonaje, type Borrador } from "@/modulos/personajes";
import type { Rng } from "@/modulos/reglas";
import { deshacerMovimiento, levantarMiFicha, moverMiFicha, verMesa } from "./index";

const fijo =
  (n: number): Rng =>
  () =>
    n;
/** El rng que saca ese número en un d20. */
const d20 = (n: number) => fijo((n - 0.5) / 20);

const ficha = (nombre: string, des: number): Borrador => ({
  nombre,
  raza: "Humano",
  clase: "guerrero",
  nivel: 1,
  xp: 0,
  trasfondo: "Soldado",
  alineamiento: "",
  atributos: { fue: 16, des, con: 14, intel: 10, sab: 12, car: 8 },
  pvMax: 12,
  pvActual: 12,
  pvTemp: 0,
  ca: 16,
  velocidad: 30,
  competencias: [],
  rasgos: [],
  equipo: [],
  ataques: ["Espada larga: +5, 1d8+3 cortante"],
  conjuros: [],
  monedas: { cobre: 0, plata: 0, electro: 0, oro: 0, platino: 0 },
  historia: "",
  inspiracion: false,
});

describe.skipIf(!process.env.DATABASE_URL)("detalles del Manual (base real)", () => {
  const ana = crypto.randomUUID();
  const beto = crypto.randomUUID();
  let codigo = "";
  let campania = "";
  let n = 0;
  const usar = async (name: string, input: unknown = {}, rng: Rng = d20(10)) =>
    (
      await ejecutarYEmpezar(
        campania,
        { type: "tool_use", id: `toolu_d${n++}`, name, input } as Anthropic.ToolUseBlock,
        rng,
      )
    ).content as string;
  const pj = async (nombre: string) =>
    (await db()`select * from personaje where campania_id = ${campania} and nombre = ${nombre}`)[0]!;
  const poner = (nombre: string, datos: Record<string, unknown>) =>
    db()`update personaje set ${db()(datos as never)} where campania_id = ${campania} and nombre = ${nombre}`;

  beforeEach(async () => {
    await guardarPerfil(ana, "Ana");
    await guardarPerfil(beto, "Beto");
    codigo = await crearSala({ perfilId: ana, nombre: "Detalles", modoMuerte: "reglas" });
    await unirseASala(beto, codigo);
    await guardarPersonaje(ana, codigo, ficha("Ana", 18));
    await guardarPersonaje(beto, codigo, ficha("Beto", 10));
    campania = (await db()`select id from campania where codigo_sala = ${codigo}`)[0]!.id;
  });
  afterAll(async () => {
    await db()`delete from campania where duenio_id = ${ana}`;
    await db()`delete from perfil where id in ${db()([ana, beto])}`;
    await db().end();
    delete (globalThis as { sqlDndIa?: unknown }).sqlDndIa;
  });

  it("se levanta sin moverse, le cuesta la mitad y lo puede deshacer", async () => {
    await usar("iniciar_combate", { enemigos: [{ monstruo: "zombi" }] }, d20(15));
    await usar("condicion", { quien: "Ana", condicion: "derribado" });
    expect((await verMesa(ana, codigo))!.combate).toMatchObject({ turnoDe: "Ana", pararse: 15 });
    await levantarMiFicha(ana, codigo);
    expect((await verMesa(ana, codigo))!.combate).toMatchObject({ pararse: null, movido: 15, restantes: 15 });
    expect((await pj("Ana")).condiciones).toEqual([]);
    await deshacerMovimiento(ana, codigo);
    expect((await pj("Ana")).condiciones).toEqual(["derribado"]);
    // También por el DM, sin gastar la acción.
    expect(await usar("accion_de_combate", { personaje: "Ana", accion: "levantarse" })).toMatch(
      /costó 15 pies/,
    );
    await expect(levantarMiFicha(ana, codigo)).rejects.toThrow(/no está en el piso/);
  });

  it("el asustado solo tiene desventaja mientras ve a quien lo asusta, y no se le acerca", async () => {
    await usar("iniciar_combate", { enemigos: [{ monstruo: "zombi" }] }, d20(15));
    await usar("condicion", { quien: "Ana", condicion: "asustado" });
    const [co] = await db()`select id from combate where campania_id = ${campania}`;
    const [zombi] =
      await db()`select id, pos_x, pos_y from participante where combate_id = ${co!.id} and monstruo_id is not null`;
    const [yo] =
      await db()`select id, pos_x, pos_y from participante where combate_id = ${co!.id} and personaje_id = ${(await pj("Ana")).id}`;
    await db()`update combate set expiran = ${db().json([
      {
        tipo: "salvacion",
        quien: yo!.id,
        condicion: "asustado",
        atributo: "sab",
        cd: 12,
        turnos: 10,
        de: null,
        fuente: zombi!.id,
      },
    ])} where id = ${co!.id}`;
    const cerca = {
      x: yo!.pos_x + Math.sign(zombi!.pos_x - yo!.pos_x),
      y: yo!.pos_y + Math.sign(zombi!.pos_y - yo!.pos_y),
    };
    await expect(moverMiFicha(ana, codigo, cerca)).rejects.toThrow(/asustado de Zombi/);
    expect((await verMesa(ana, codigo))!.combate!.teme).toEqual([{ x: zombi!.pos_x, y: zombi!.pos_y }]);
    const modo = async () => {
      await db()`delete from tirada where campania_id = ${campania}`;
      await usar("pedir_tirada", { personaje: "Ana", tirada: "atletismo", cd: 10, tipo: "habilidad" });
      return (await db()`select datos->>'modo' as modo from tirada where campania_id = ${campania}`)[0]?.modo;
    };
    expect(await modo()).toBe("desventaja");
    await poner("Ana", { condiciones: ["asustado", "cegado"] });
    expect(await modo()).toBe("normal");
  });

  it("fuera de combate, al caído le aparece su salvación de muerte una sola vez", async () => {
    await poner("Beto", { pv_actual: 0, estado: "inconsciente" });
    const pedir = () =>
      db().begin((tx) => pedirSalvacionesDeMuerte({ tx, campaniaId: campania, rng: d20(10) }));
    await pedir();
    await pedir();
    const t = await db()`select tipo from tirada where campania_id = ${campania} and estado = 'pendiente'`;
    expect(t.map((x) => x.tipo)).toEqual(["muerte"]);
  });

  it("las antorchas se gastan y se apagan, y el kit de sanador tiene diez usos", async () => {
    await poner("Ana", { equipo: ["Antorchas (2)", "Útiles de sanador"] });
    expect(await usar("luz", { quien: "Ana", fuente: "antorcha" })).toMatch(/le quedan 1/);
    // Apagarla y volver a prenderla no gasta otra.
    await usar("luz", { quien: "Ana", fuente: "ninguna" });
    await usar("luz", { quien: "Ana", fuente: "antorcha" });
    expect((await pj("Ana")).equipo).toEqual(["Antorchas (1)", "Útiles de sanador"]);
    expect(await usar("descanso_corto")).toMatch(/se apagó/);
    expect((await pj("Ana")).efectos.luz).toBeUndefined();
    await poner("Beto", { pv_actual: 0, estado: "inconsciente" });
    expect(await usar("estabilizar", { caido: "Beto", quien: "Ana", como: "kit" })).toMatch(
      /"usos_que_le_quedan_al_kit":9/,
    );
    expect((await pj("Ana")).equipo).toContain("Útiles de sanador (9 usos)");
  });

  it("un conjuro con material caro lo pide y lo gasta", async () => {
    await poner("Ana", {
      clase: "clerigo",
      nivel: 5,
      conjuros: ["Revivir"],
      equipo: ["2 diamantes (300 po)"],
    });
    expect(await usar("lanzar_conjuro", { personaje: "Ana", conjuro: "Revivir" })).toMatch(
      /gastó 2 diamantes/,
    );
    expect((await pj("Ana")).equipo).toEqual(["1 diamantes (300 po)"]);
    await poner("Ana", { equipo: [] });
    expect(await usar("lanzar_conjuro", { personaje: "Ana", conjuro: "Revivir" })).toMatch(
      /300 po.*no lo lleva/,
    );
    // No gastó el segundo espacio.
    expect((await pj("Ana")).espacios_conjuro["3"].usados).toBe(1);
  });
});
