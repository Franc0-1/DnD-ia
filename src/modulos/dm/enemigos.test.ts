// Contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea, como en CI.
import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearSala, gestionarCampania, guardarPerfil, unirseASala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { guardarPersonaje, type Borrador } from "@/modulos/personajes";
import { crearRng, type Rng } from "@/modulos/reglas";
import { salvaEnemigo } from "./area";
import { activo, daniar } from "./combate";
import type { ComoPelea } from "./enemigos";
import type { Contexto } from "./herramienta";
import { saltearTurno, tirarPedida } from "./index";
import { ejecutarYEmpezar } from "./iniciativa-de-prueba";

const ficha = (nombre: string, clase = "guerrero", cambios: Partial<Borrador> = {}): Borrador => ({
  nombre,
  raza: "Humano",
  clase,
  nivel: 5,
  xp: 0,
  trasfondo: "",
  alineamiento: "",
  atributos: { fue: 10, des: 10, con: 10, intel: 10, sab: 10, car: 10 },
  pvMax: 200,
  pvActual: 200,
  pvTemp: 0,
  ca: 12,
  velocidad: 30,
  competencias: [],
  rasgos: [],
  equipo: [],
  ataques: ["Espada larga: +5, 1d8+3 cortante"],
  conjuros: [],
  monedas: { cobre: 0, plata: 0, electro: 0, oro: 0, platino: 0 },
  historia: "",
  inspiracion: false,
  ...cambios,
});

/** Un dado que siempre saca lo mismo: 0.7 es un 15 en el d20, 0 es un 1. */
const fijo =
  (x: number): Rng =>
  () =>
    x;

type Accion = Record<string, unknown>;

describe.skipIf(!process.env.DATABASE_URL)("cómo pelean los enemigos (base real)", () => {
  const yo = crypto.randomUUID();
  const otra = crypto.randomUUID();
  const salas: string[] = [];
  let n = 0;
  const usar = async (campania: string, name: string, input: unknown, rng: Rng = crearRng(n)) => {
    const r = await ejecutarYEmpezar(
      campania,
      { type: "tool_use", id: `toolu_e${n++}`, name, input } as Anthropic.ToolUseBlock,
      rng,
    );
    expect(r.is_error, r.content as string).toBeFalsy();
    return JSON.parse(r.content as string);
  };
  /** Ana (y Beto) contra un monstruo, en un llano sin nada, con el turno de Ana. `x`: dónde está cada uno (fila 3). */
  const pelea = async (monstruo: string, x: number[], ana = ficha("Ana"), conBeto = true) => {
    const codigo = await crearSala({ perfilId: yo, nombre: monstruo, modoMuerte: "suave" });
    salas.push(codigo);
    await guardarPersonaje(yo, codigo, ana);
    if (conBeto) {
      await unirseASala(otra, codigo);
      await guardarPersonaje(otra, codigo, ficha("Beto"));
    }
    const [{ id }] = (await db()`select id from campania where codigo_sala = ${codigo}`) as unknown as [
      { id: string },
    ];
    await usar(id, "iniciar_combate", { enemigos: [{ monstruo }], luz: "brillante" }, fijo(0.99));
    await db()`update combate set mapa = jsonb_build_object('tipo', 'llano', 'filas',
        (select jsonb_agg(repeat('.', length(f))) from jsonb_array_elements_text(mapa->'filas') f))
      where campania_id = ${id}`;
    const nombres = conBeto ? ["Ana", "Beto"] : ["Ana"];
    const lugares = conBeto ? x : [x[0], x[2]];
    for (const [i, nombre] of [...nombres, monstruo].entries())
      await db()`update participante set pos_x = ${lugares[i]!}, pos_y = 3, efectos = '{}', reaccion = false
        where nombre = ${nombre} and combate_id = (select id from combate where campania_id = ${id})`;
    // Si al empezar jugó el enemigo, que no quede nada de eso.
    await db()`update participante set pv_actual = pv_max where personaje_id is null
      and combate_id = (select id from combate where campania_id = ${id})`;
    await db()`delete from tirada where campania_id = ${id}`;
    await db()`update personaje set pv_actual = pv_max, estado = 'consciente', condiciones = '{}'
      where campania_id = ${id}`;
    await db()`update combate set expiran = '[]' where campania_id = ${id}`;
    // El enemigo juega último: después de él, otra vez Ana.
    await db()`update combate set orden = (select array_agg(pa.id order by array_position(${[...nombres, monstruo]}::text[], pa.nombre))
        from participante pa where pa.combate_id = combate.id), turno_idx = ${nombres.length - 1}
      where campania_id = ${id}`;
    return { codigo, id };
  };
  const pj = async (id: string, nombre = "Ana") =>
    (await db()`select * from personaje where campania_id = ${id} and nombre = ${nombre}`)[0]!;
  const bicho = async (id: string) =>
    (
      await db()`select pa.* from participante pa join combate co on co.id = pa.combate_id
        where co.campania_id = ${id} and pa.personaje_id is null`
    )[0]!;
  const ponerBicho = (id: string, pv: number, efectos: object = {}) =>
    db()`update participante set pv_actual = ${pv}, efectos = ${db().json(efectos as never)}
      where personaje_id is null and combate_id = (select id from combate where campania_id = ${id})`;
  const pendientes = async (id: string) =>
    (await db()`select tipo, datos from tirada where campania_id = ${id} and estado in ('pendiente', 'espera')
      order by created_at`) as unknown as { tipo: string; datos: Record<string, unknown> }[];
  const con = (r: { acciones_enemigos: Accion[] }) => r.acciones_enemigos.map((a) => a.con).filter(Boolean);

  /** Toca al enemigo directo, sin pasar por el ataque de nadie. */
  const alBicho = <T>(
    id: string,
    hacer: (c: Contexto, co: Awaited<ReturnType<typeof activo>>, o: Parameters<typeof salvaEnemigo>[1]) => T,
  ) =>
    db().begin(async (tx) => {
      const c = { tx, campaniaId: id, rng: fijo(0), privado: null } as unknown as Contexto;
      const co = await activo(c);
      return hacer(
        c,
        co,
        [...co.participantes.values()].find((p) => !p.personajeId)!,
      );
    });

  beforeAll(async () => {
    await guardarPerfil(yo, "Yo");
    await guardarPerfil(otra, "Otra");
  });
  afterAll(async () => {
    for (const codigo of salas) await gestionarCampania(yo, codigo, "borrar");
  });

  it("todo el catálogo se entiende: ataques, poderes, salvaciones y condiciones", async () => {
    const TIPOS =
      /^(acido|contundente|cortante|frio|fuego|fuerza|necrotico|perforante|psiquico|radiante|relampago|trueno|veneno)$/;
    const DADOS = /^\d+(d\d+)?([+-]\d+)?$/;
    const CONDICIONES =
      /^(asustado|aturdido|cegado|derribado|envenenado|incapacitado|inconsciente|paralizado|petrificado|restringido)$/;
    const mal: string[] = [];
    const todos = await db()`select nombre, datos from monstruo`;
    expect(todos.length).toBeGreaterThan(100);
    for (const m of todos) {
      const d = m.datos as ComoPelea;
      const ver = (bien: unknown, que: string) => void (bien || mal.push(`${m.nombre}: ${que}`));
      const salva = (s: Record<string, unknown> | undefined, de: string) => {
        if (!s?.atributo) return;
        ver(/^(fue|des|con|intel|sab|car)$/.test(s.atributo as string) && Number(s.cd) >= 9, `${de}: CD`);
        ver(s.danio || s.condicion, `${de}: no hace nada`);
        ver(!s.condicion || CONDICIONES.test(s.condicion as string), `${de}: condición`);
        // Sin plazo le quedaría para siempre; tirado en el piso se levanta solo.
        ver(!s.condicion || s.condicion === "derribado" || s.dura, `${de}: sin plazo`);
        ver(!s.danio || (DADOS.test(s.danio as string) && TIPOS.test(s.tipo as string)), `${de}: daño`);
      };
      for (const a of d.ataques ?? []) {
        ver(DADOS.test(a.danio) && TIPOS.test(a.tipo) && a.bono >= 0, a.nombre);
        ver(!a.extra || (DADOS.test(a.extra.danio) && TIPOS.test(a.extra.tipo)), `${a.nombre}: extra`);
        salva(a.salva as never, a.nombre);
      }
      for (const p of d.poderes ?? []) {
        ver(p.atributo || p.danio || p.cura, `${p.nombre}: no hace nada`);
        salva(p as never, p.nombre);
      }
      for (const i of d.golpes ?? []) ver(d.ataques?.[i], `golpe ${i}`);
      for (const i of d.tiros ?? []) ver(d.ataques?.[i]?.lejos, `tiro ${i}`);
      if (d.legendario) ver(d.ataques?.[d.legendario.ataque], "legendario");
    }
    expect(mal).toEqual([]);
  });

  it("el oso muerde y da un zarpazo; el goblin tira con el arco de lejos y usa la cimitarra de cerca", async () => {
    const oso = await pelea("Oso pardo", [3, 9, 4]);
    expect(con(await usar(oso.id, "pasar_turno", {}, fijo(0.7)))).toEqual(["Mordisco", "Garras"]);
    const lejos = await pelea("Goblin", [0, 0, 11], undefined, false);
    expect(con(await usar(lejos.id, "pasar_turno", {}, fijo(0.7)))).toEqual(["Arco corto"]);
    const cerca = await pelea("Goblin", [3, 9, 4]);
    expect(con(await usar(cerca.id, "pasar_turno", {}, fijo(0.7)))).toEqual(["Cimitarra"]);
  });

  it("el que no llega ni tiene con qué disparar se acerca", async () => {
    const { id } = await pelea("Zombi", [1, 0, 11], undefined, false);
    expect((await usar(id, "pasar_turno", {}, fijo(0.7))).acciones_enemigos).toEqual([
      { se_acerca: "Zombi", hacia: "Ana", llego_a: "H4", queda_a_pies: 30 },
    ]);
  });

  it("el lobo voltea al que falla su salvación, y eso no frena la pelea", async () => {
    const { codigo, id } = await pelea("Lobo", [3, 9, 4]);
    const r = await usar(id, "pasar_turno", {}, fijo(0.7));
    expect(r.turno_de).toBe("Ana");
    expect((await pendientes(id)).map((t) => t.tipo)).toEqual(["salvacion"]);
    await tirarPedida(yo, codigo, fijo(0));
    expect((await pj(id)).condiciones).toEqual(["derribado"]);
  });

  it("el dragón joven sopla a los dos, y no vuelve a soplar hasta que recarga", async () => {
    const { codigo, id } = await pelea("Dragón rojo joven", [3, 4, 7]);
    const r = await usar(id, "pasar_turno", {}, fijo(0.5));
    expect(r.acciones_enemigos[0]).toMatchObject({
      usa: "Aliento de fuego",
      contra: expect.arrayContaining(["Ana", "Beto"]),
    });
    const [a, b] = await pendientes(id);
    // El daño es uno solo para todos.
    expect(a!.datos.danio).toBe(b!.datos.danio);
    await tirarPedida(yo, codigo, fijo(0.99));
    expect((await pj(id)).pv_actual).toBe(200 - Math.floor(Number(a!.datos.danio) / 2));
    await tirarPedida(otra, codigo, fijo(0));
    expect((await pj(id, "Beto")).pv_actual).toBe(200 - Number(a!.datos.danio));
    await db()`update combate set turno_idx = 1 where campania_id = ${id}`;
    const sin = await usar(id, "pasar_turno", {}, fijo(0.5));
    expect(sin.acciones_enemigos.some((x: Accion) => x.usa)).toBe(false);
    await db()`update combate set turno_idx = 1 where campania_id = ${id}`;
    const otraVez = await usar(id, "pasar_turno", {}, fijo(0.9));
    expect(otraVez.acciones_enemigos[0]).toMatchObject({ recarga: "Aliento de fuego" });
  });

  it("paralizado, su turno es salvar: la pelea lo espera, y si el que lo hizo cae se le pasa", async () => {
    const { codigo, id } = await pelea("Fanático del culto", [3, 9, 6]);
    await db()`update personaje set pv_actual = 150 where campania_id = ${id} and nombre = 'Ana'`;
    await usar(id, "pasar_turno", {}, fijo(0.5));
    expect((await pendientes(id))[0]!.datos).toMatchObject({ condicion: "paralizado", enemigo: true });
    await tirarPedida(yo, codigo, fijo(0));
    expect((await pj(id)).condiciones).toEqual(["paralizado"]);
    // Si cae el que se concentra, se le pasa; y si no, sigue.
    await db()
      .begin(async (tx) => {
        const c = { tx, campaniaId: id, rng: fijo(0), privado: null } as unknown as Contexto;
        const co = await activo(c);
        const fanatico = [...co.participantes.values()].find((p) => !p.personajeId)!;
        await daniar(c, co, fanatico, 500, "fuego", false);
        const [a] = await tx`select condiciones from personaje where campania_id = ${id} and nombre = 'Ana'`;
        expect(a!.condiciones).toEqual([]);
        throw new Error("deshacer");
      })
      .catch((e) => expect((e as Error).message).toBe("deshacer"));
    // El turno de Beto termina, juega el fanático y le vuelve a tocar a Ana, que no puede actuar.
    await db()`update combate set turno_idx = 1 where campania_id = ${id}`;
    const r = await usar(id, "pasar_turno", {}, fijo(0));
    expect(r.pendiente).toMatch(/Ana no puede actuar/);
    expect((await pendientes(id)).at(-1)!.datos).toMatchObject({ quita: "paralizado", traba: true });
    const antes = await ejecutarYEmpezar(
      id,
      { type: "tool_use", id: "toolu_traba", name: "pasar_turno", input: {} } as Anthropic.ToolUseBlock,
      fijo(0),
    );
    expect(antes.content).toMatch(/todavía no tiró su salvación/);
    // Se fue a buscar algo: a los minutos, el grupo la tira por Ana.
    await expect(saltearTurno(otra, codigo)).rejects.toThrow(/Todavía no/);
    await db().begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update combate set updated_at = now() - interval '10 minutes' where campania_id = ${id}`;
    });
    await db()`update evento set created_at = now() - interval '10 minutes' where campania_id = ${id}`;
    await db()`update mensaje set created_at = now() - interval '10 minutes' where campania_id = ${id}`;
    await saltearTurno(otra, codigo, fijo(0.95));
    expect((await pj(id)).condiciones).toEqual([]);
    expect(await pendientes(id)).toEqual([]);
  });

  it("el cobarde malherido huye, y al llegar al borde se va sin morir", async () => {
    const { id } = await pelea("Goblin", [3, 3, 9], undefined, false);
    await ponerBicho(id, 1);
    let r = await usar(id, "pasar_turno", {}, fijo(0));
    expect(r.acciones_enemigos.some((x: Accion) => x.huye_malherido)).toBe(true);
    for (let i = 0; i < 3 && !r.fin; i++) r = await usar(id, "pasar_turno", {}, fijo(0));
    expect(r.acciones_enemigos.at(-1)).toMatchObject({ escapa: "Goblin" });
    expect((await bicho(id)).efectos.huyo).toBe(true);
    expect((await db()`select estado from combate where campania_id = ${id}`)[0]!.estado).not.toBe("activo");
  });

  it("el trol se regenera, salvo que lo hayan quemado", async () => {
    const { id } = await pelea("Trol", [3, 9, 4]);
    await ponerBicho(id, 40);
    await usar(id, "pasar_turno", {}, fijo(0));
    expect((await bicho(id)).pv_actual).toBe(50);
    await ponerBicho(id, 40, { sin_regenerar: true });
    await db()`update combate set turno_idx = 1 where campania_id = ${id}`;
    await usar(id, "pasar_turno", {}, fijo(0));
    expect((await bicho(id)).pv_actual).toBe(40);
  });

  it("el legendario pega después del turno de un personaje, y pasa una salvación que falló", async () => {
    const { id } = await pelea("Vampiro", [3, 9, 4]);
    await db()`update combate set turno_idx = 0 where campania_id = ${id}`;
    const r = await usar(id, "pasar_turno", {}, fijo(0.7));
    expect(r.turno_de).toBe("Beto");
    expect(r.acciones_enemigos).toEqual([
      expect.objectContaining({ accion_legendaria: "Vampiro", con: "Golpe" }),
    ]);
    expect((await bicho(id)).efectos.legendarias.n).toBe(1);
    // Saca siempre 1: las tres primeras las resiste igual, la cuarta no.
    const pasa = await alBicho(id, async (c, _, o) => {
      const r: boolean[] = [];
      for (let i = 0; i < 4; i++) r.push((await salvaEnemigo(c, o, "con", 30)).pasa);
      return r;
    });
    expect(pasa).toEqual([true, true, true, false]);
  });

  it("si Escudo frena el golpe, la salvación que traía se cancela", async () => {
    const { codigo, id } = await pelea(
      "Lobo",
      [3, 9, 4],
      ficha("Ana", "mago", { ca: 12, conjuros: ["Escudo"] }),
    );
    // Saca un 10: con +4, 14 contra CA 12 (con Escudo, 17).
    await usar(id, "pasar_turno", {}, fijo(0.46));
    expect((await pendientes(id)).map((t) => t.tipo).sort()).toEqual(["reaccion", "salvacion"]);
    const opcion = (await pendientes(id)).find((t) => t.tipo === "reaccion")!.datos.opciones as {
      id: string;
    }[];
    await tirarPedida(yo, codigo, fijo(0.5), false, [opcion[0]!.id], "reaccion");
    expect((await pj(id)).pv_actual).toBe(200);
    expect(await pendientes(id)).toEqual([]);
  });
});
