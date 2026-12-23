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

  /** Un archimago: con qué conjuro, y sus dos espacios más altos. */
  const archimago = (...conjuros: string[]) =>
    db()`update personaje set nivel = 20, xp = 355000, pv_max = 300, pv_actual = 300, conjuros = ${conjuros}
      where campania_id = ${campania}`;
  const lleno = () =>
    db()`update participante set pv_actual = 400, pv_max = 400 where personaje_id is null
      and combate_id in (select id from combate where campania_id = ${campania})`;

  it("el Globo no deja llegar los conjuros de afuera; los suyos salen igual", async () => {
    await archimago("Globo de invulnerabilidad", "Bola de fuego", "Rayo abrasador");
    await lanzar("Globo de invulnerabilidad");
    expect((await combate()).zonas[0]!.casillas).toHaveLength(20);
    const fuego = (de: string, contra: string) =>
      usar("hacer_salvar", {
        de,
        con: "Bola de fuego",
        contra: [contra],
        salvacion: "des",
        dados: "8d6",
        tipo: "fuego",
        cd: 14,
      });
    expect(await fuego("Zombi", "Ana")).toContain("Globo de invulnerabilidad protege a Ana");
    await usar("pasar_turno");
    await db()`update combate set turno_idx = array_position(orden, (select id from participante
      where combate_id = combate.id and personaje_id is not null)) - 1 where campania_id = ${campania}`;
    expect(await lanzar("Bola de fuego")).toContain("Bola de fuego");
    expect(await fuego("Ana", "Zombi")).toContain("tira el daño");
  });

  it("en un Campo antimagia no se lanza nada", async () => {
    await archimago("Campo antimagia", "Bola de fuego");
    await lanzar("Campo antimagia");
    expect(await lanzar("Bola de fuego")).toContain("ningún conjuro funciona");
  });

  it("el mastín muerde en cada turno del mago al enemigo que tiene pegado", async () => {
    await archimago("Mastín fiel de Mordenkainen");
    await ubicar("zombi", 5, 3);
    await lleno();
    await lanzar("Mastín fiel de Mordenkainen", { donde: "C4" });
    expect(await usar("pasar_turno", {}, d20(19))).toContain("Mordenkainen muerde a Zombi");
  });

  it("la Tormenta de venganza empeora turno a turno", async () => {
    await archimago("Tormenta de venganza");
    await lleno();
    expect(await lanzar("Tormenta de venganza", { donde: "F4" })).toContain("tira el daño");
    // Ana no tira nada: solo se mira lo que hace la tormenta al empezar cada turno suyo.
    const turno = async () => {
      await db()`delete from tirada where campania_id = ${campania}`;
      await db()`update personaje set pv_actual = 300, concentracion = 'Tormenta de venganza' where campania_id = ${campania}`;
      return usar("pasar_turno");
    };
    expect(await turno()).toContain("de daño acido");
    const rayos = await turno();
    expect(rayos).toContain("de daño relampago");
    expect(rayos).not.toContain("Ana tira su salvación");
    expect(await turno()).toContain("de daño contundente");
    expect((await combate()).mapa.filas[3]!.includes("~")).toBe(false);
    expect(await turno()).toContain("de daño frio");
    expect((await combate()).mapa.filas[3]!.includes("~")).toBe(true);
  });

  it("el Muro prismático no se pone encima de nadie, encandila de cerca y castiga al que lo cruza", async () => {
    await archimago("Muro prismático");
    await ubicar("zombi", 5, 3);
    await lleno();
    expect(await lanzar("Muro prismático", { donde: "F1", hacia: "F8" })).toContain("donde hay alguien");
    await lanzar("Muro prismático", { donde: "E1", hacia: "E8" });
    const r = await usar("pasar_turno", {}, d20(1));
    expect(r).toContain("queda cegado");
    expect(Number((await zombi()).pv_actual)).toBeLessThan(400);
  });

  it("Rayo abrasador se potencia en un solo rayo, y a un mediano le queda grande el espadón", async () => {
    await archimago("Rayo abrasador");
    await db()`update personaje set subclase = 'Escuela de Evocación', raza = 'Mediano',
      ataques = array['Espadón: +5, 2d6 cortante'] where campania_id = ${campania}`;
    const pendiente = async () =>
      (await db()`select datos from tirada where campania_id = ${campania} and estado = 'pendiente'`)[0]!
        .datos;
    const potenciar = async () => {
      expect(
        await usar("atacar", {
          atacante: "Ana",
          objetivo: "Zombi",
          con: "Rayo abrasador",
          dados: "2d6",
          tipo: "fuego",
        }),
      ).toContain("pendiente");
      await tirarPedida(ana, codigo, d20(19));
      const p = await pendiente();
      expect(p).toMatchObject({ tipo: "danio", danio: "2d6" });
      return p.extras.map((x: { id: string }) => x.id);
    };
    await lleno();
    await lanzar("Rayo abrasador");
    expect(await potenciar()).toEqual(["conjuro_potenciado"]);
    await tirarPedida(ana, codigo, d20(10), false, ["conjuro_potenciado"]);
    expect(await potenciar()).toEqual([]);
    await tirarPedida(ana, codigo, d20(10));

    await ubicar("zombi", 2, 3);
    await db()`update personaje set efectos = '{}' where campania_id = ${campania}`;
    await db()`delete from tirada where campania_id = ${campania}`;
    await usar("atacar", { atacante: "Ana", objetivo: "Zombi", con: "Espadón" });
    expect((await pendiente()).modo).toBe("desventaja");
  });

  it("en una Zona de verdad el enemigo salva una sola vez", async () => {
    await archimago("Zona de verdad");
    await lleno();
    await lanzar("Zona de verdad", { donde: "H4" });
    await db()`update participante set condiciones = '{restringido}' where personaje_id is null
      and combate_id in (select id from combate where campania_id = ${campania})`;
    expect(await usar("pasar_turno", {}, d20(1))).toContain("no puede mentir");
    expect(await usar("pasar_turno", {}, d20(1))).not.toContain("no puede mentir");
  });
});
