// Los conjuros que se quedan en el mapa. Contra la base local.
import { ejecutarYEmpezar } from "./iniciativa-de-prueba";
import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { crearSala, guardarPerfil } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { guardarPersonaje, type Borrador } from "@/modulos/personajes";
import type { Rng } from "@/modulos/reglas";
import { moverMiFicha, tirarPedida, verMesa } from "./index";

const fijo =
  (n: number): Rng =>
  () =>
    n;
const d20 = (n: number) => fijo((n - 0.5) / 20);

const mago: Borrador = {
  nombre: "Ana",
  raza: "Humano",
  clase: "mago",
  nivel: 9,
  xp: 48000,
  trasfondo: "Sabio",
  alineamiento: "",
  atributos: { fue: 8, des: 18, con: 14, intel: 18, sab: 12, car: 10 },
  pvMax: 60,
  pvActual: 60,
  pvTemp: 0,
  ca: 14,
  velocidad: 30,
  competencias: [],
  rasgos: [],
  equipo: [],
  ataques: ["Daga: +8, 1d4+4 perforante"],
  conjuros: [
    "Telaraña",
    "Nube brumosa",
    "Nube de dagas",
    "Muro de fuego",
    "Muro de piedra",
    "Silencio",
    "Espíritus guardianes",
    "Grasa",
    "Bola de fuego",
  ],
  monedas: { cobre: 0, plata: 0, electro: 0, oro: 0, platino: 0 },
  historia: "",
  inspiracion: false,
};

describe.skipIf(!process.env.DATABASE_URL)("conjuros en el mapa (base real)", () => {
  const ana = crypto.randomUUID();
  let codigo = "";
  let campania = "";
  let n = 0;
  const usar = async (name: string, input: unknown = {}, rng: Rng = d20(10)) =>
    (
      await ejecutarYEmpezar(
        campania,
        { type: "tool_use", id: `toolu_z${n++}`, name, input } as Anthropic.ToolUseBlock,
        rng,
      )
    ).content as string;
  const lanzar = (conjuro: string, x: Record<string, unknown> = {}, rng?: Rng) =>
    usar("lanzar_conjuro", { personaje: "Ana", conjuro, ...x }, rng);
  const pj = async () => (await db()`select * from personaje where campania_id = ${campania}`)[0]!;
  const zombi = async () =>
    (
      await db()`select pa.* from participante pa join combate c on c.id = pa.combate_id
      where c.campania_id = ${campania} and pa.personaje_id is null`
    )[0]!;
  const ubicar = async (quien: "ana" | "zombi", x: number, y: number) => {
    await db()`update participante pa set pos_x = ${x}, pos_y = ${y} from combate c
      where c.id = pa.combate_id and c.campania_id = ${campania} and (pa.personaje_id is not null) = ${quien === "ana"}`;
  };
  const combate = async () => (await verMesa(ana, codigo))!.combate!;

  beforeEach(async () => {
    await guardarPerfil(ana, "Ana");
    codigo = await crearSala({ perfilId: ana, nombre: "Zonas", modoMuerte: "reglas" });
    await guardarPersonaje(ana, codigo, mago);
    campania = (await db()`select id from campania where codigo_sala = ${codigo}`)[0]!.id;
    await usar("iniciar_combate", { enemigos: [{ monstruo: "zombi" }], mapa: "llano" }, d20(15));
    await ubicar("ana", 1, 3);
    await ubicar("zombi", 9, 3);
  });
  afterAll(async () => {
    await db()`delete from campania where duenio_id = ${ana}`;
    await db()`delete from perfil where id = ${ana}`;
    await db().end();
    delete (globalThis as { sqlDndIa?: unknown }).sqlDndIa;
  });

  it("pide dónde, y la telaraña atrapa al que empieza ahí hasta que se zafa o se corta", async () => {
    expect(await lanzar("Telaraña")).toContain("donde");
    expect((await pj()).espacios_conjuro?.["2"]?.usados ?? 0).toBe(0);
    expect(await lanzar("Telaraña", { donde: "J4" })).toContain("ocupa de I3 a L6 (16 casillas)");
    let co = await combate();
    expect(co.zonas[0]).toMatchObject({ conjuro: "Telaraña", de: "Ana" });
    expect(co.mapa.filas[3]!.slice(8, 12)).toBe("~~~~");
    // Saca 1: falla al empezar su turno, queda restringido y no llega a nadie: prueba zafarse y no puede.
    const r = await usar("pasar_turno", {}, d20(1));
    expect(r).toContain("queda restringido");
    expect(r).toContain("zafarse de Telaraña");
    expect((await zombi()).condiciones).toContain("restringido");
    expect((await zombi()).pos_x).toBe(9);
    // Al soltar la concentración se va del mapa, y con el turno, la condición.
    await usar("terminar_concentracion", { personaje: "Ana" });
    co = await combate();
    expect(co.zonas).toEqual([]);
    await usar("pasar_turno", {}, d20(10));
    expect((await zombi()).condiciones).not.toContain("restringido");
  });

  it("la nube de dagas corta al entrar; el muro de piedra no deja pasar", async () => {
    await lanzar("Nube de dagas", { donde: "J4" });
    const r = await usar("pasar_turno", {}, d20(20));
    expect(r).toContain("Nube de dagas: Zombi, 16 de daño cortante");
    await ubicar("zombi", 9, 3);
    expect(await lanzar("Muro de piedra", { donde: "F1", hacia: "F8" })).toContain("Muro de piedra ocupa");
    expect((await combate()).mapa.filas.every((f) => f[5] === "#")).toBe(true);
    await usar("pasar_turno", {}, d20(10));
    expect((await zombi()).pos_x).toBeGreaterThan(5);
  });

  it("la niebla tapa la vista de los dos y el silencio corta los conjuros", async () => {
    await lanzar("Nube brumosa", { donde: "J4" });
    expect((await combate()).participantes.find((p) => p.enemigo)!.pos).toBeNull();
    await usar("pasar_turno", {}, d20(10));
    await ubicar("zombi", 9, 3);
    await lanzar("Silencio", { donde: "B4" });
    await usar("pasar_turno", {}, d20(1));
    expect(await lanzar("Bola de fuego")).toContain("Silencio");
  });

  it("los espíritus van con ella y solo lastiman a los enemigos", async () => {
    await lanzar("Espíritus guardianes");
    await moverMiFicha(ana, codigo, { x: 4, y: 3 });
    await ubicar("zombi", 6, 3);
    const r = await usar("pasar_turno", {}, d20(5));
    expect(r).toMatch(/Espíritus guardianes: Zombi: .*falla, 6 de daño radiante/);
    expect((await pj()).pv_actual).toBeGreaterThan(0);
    expect((await combate()).zonas[0]!.casillas).toHaveLength(49);
  });

  it("el muro de fuego: el daño al lanzarlo lo tira ella; al pisar la grasa no sigue sin tirar", async () => {
    await ubicar("zombi", 9, 3);
    expect(await lanzar("Muro de fuego", { donde: "J1", hacia: "J8" }, d20(5))).toContain("tira el daño");
    await tirarPedida(ana, codigo, d20(10));
    expect((await zombi()).pv_actual).toBeLessThan(22);
    await usar("terminar_combate", { motivo: "prueba" });
    await usar("iniciar_combate", { enemigos: [{ monstruo: "zombi" }], mapa: "llano" }, d20(15));
    await ubicar("ana", 1, 3);
    await ubicar("zombi", 11, 7);
    await usar("zona", { accion: "poner", conjuro: "Grasa", de: "Zombi", donde: "D4", cd: 13 });
    await moverMiFicha(ana, codigo, { x: 4, y: 3 });
    // Pisó la grasa: no sigue sin tirar.
    let co = await combate();
    expect(co.participantes.find((p) => p.mio)!.pos).toEqual({ x: 4, y: 3 });
    await expect(moverMiFicha(ana, codigo, { x: 5, y: 3 })).rejects.toThrow("Primero tirá la salvación");
    await tirarPedida(ana, codigo, d20(1));
    co = await combate();
    expect(co.participantes.find((p) => p.mio)!.condiciones).toContain("derribado");
  });
});
