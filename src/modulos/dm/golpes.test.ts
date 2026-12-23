// Contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea, como en CI.
import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, describe, expect, it } from "vitest";
import { crearSala, guardarPerfil } from "@/modulos/campania";
import { db } from "@/modulos/db";
import {
  cambiarPuesto,
  decidirRaro,
  guardarPersonaje,
  personajesPorRevisar,
  tirarDadoLibre,
  tirarDesdeHoja,
  type Borrador,
} from "@/modulos/personajes";
import { crearLlmFalso } from "@/modulos/ia";
import type { Rng } from "@/modulos/reglas";
import { verCombate } from "./combate";
import { procesarMesa, tirarPedida, verMesa } from "./index";
import { ejecutarYEmpezar } from "./iniciativa-de-prueba";

const fijo =
  (x: number): Rng =>
  () =>
    x;

describe.skipIf(!process.env.DATABASE_URL)("armadura, ataques por turno, agua y monturas (base real)", () => {
  const yo = crypto.randomUUID();
  let n = 0;
  const armar = async (cambios: Partial<Borrador> = {}, combate: object | null = {}) => {
    await guardarPerfil(yo, "Ana");
    const codigo = await crearSala({ perfilId: yo, nombre: "Golpes", modoMuerte: "suave" });
    await guardarPersonaje(yo, codigo, {
      nombre: "Ana",
      raza: "Humano",
      clase: "guerrero",
      nivel: 5,
      xp: 0,
      trasfondo: "",
      alineamiento: "",
      atributos: { fue: 16, des: 14, con: 14, intel: 10, sab: 12, car: 10 },
      pvMax: 40,
      pvActual: 40,
      pvTemp: 0,
      ca: 16,
      velocidad: 30,
      competencias: [],
      rasgos: [],
      equipo: ["Cota de malla", "Escudo", "Caballo de monta"],
      ataques: ["Espada larga: +6, 1d8+3 cortante", "Daga: +6, 1d4+3 perforante"],
      conjuros: [],
      monedas: { cobre: 0, plata: 0, electro: 0, oro: 0, platino: 0 },
      historia: "",
      inspiracion: false,
      ...cambios,
    });
    const campania = (await db()`select id from campania where codigo_sala = ${codigo}`)[0]!.id as string;
    const usar = async (name: string, input: object, rng: Rng = fijo(0.5)) =>
      (
        await ejecutarYEmpezar(
          campania,
          { type: "tool_use", id: `toolu_g${n++}`, name, input } as Anthropic.ToolUseBlock,
          rng,
        )
      ).content as string;
    const pj = async () => (await db()`select * from personaje where campania_id = ${campania}`)[0]!;
    const turnoDeAna = () => db()`update combate co set turno_idx = array_position(co.orden,
      (select pa.id from participante pa where pa.combate_id = co.id and pa.personaje_id is not null)) - 1
      where co.campania_id = ${campania}`;
    if (combate) {
      await usar("iniciar_combate", { enemigos: [{ monstruo: "goblin" }], ...combate }, fijo(0.99));
      await turnoDeAna();
      // El goblin pudo dispararle de entrada.
      await db()`update personaje set pv_actual = pv_max where campania_id = ${campania}`;
      await db()`update participante set pos_y = 1, movido = 0, pos_x = case when personaje_id is null then 2 else 1 end
        where combate_id = (select id from combate where campania_id = ${campania})`;
      await db()`update participante set pv_actual = 99, pv_max = 99 where personaje_id is null
        and combate_id = (select id from combate where campania_id = ${campania})`;
    }
    const pegar = (mas: object = {}) =>
      usar("atacar", { atacante: "Ana", objetivo: "Goblin", con: "Espada larga", ...mas });
    /** Tira lo pendiente y falla (un 1), así no queda daño por tirar. */
    const fallar = () => tirarPedida(yo, codigo, fijo(0));
    return { codigo, campania, usar, pj, pegar, fallar };
  };
  const modo = async (campania: string) =>
    (
      await db()`select datos->>'modo' as m from tirada where campania_id = ${campania} and estado = 'pendiente'`
    )[0]?.m;

  afterAll(async () => {
    await db()`delete from campania where duenio_id = ${yo}`;
    await db()`delete from perfil where id = ${yo}`;
    await db().end();
    delete (globalThis as { sqlDndIa?: unknown }).sqlDndIa;
  });

  it("la CA cambia sola con lo que se pone, y al perderlo", async () => {
    const { codigo, usar, pj } = await armar({}, null);
    expect((await pj()).puesto).toEqual({ armadura: "Cota de malla", escudo: null });
    expect((await cambiarPuesto(yo, codigo, { armadura: "Cota de malla", escudo: "Escudo" })).ca).toBe(18);
    await expect(
      cambiarPuesto(yo, codigo, { armadura: "Armadura de placas", escudo: null }),
    ).rejects.toThrow();
    await usar("quitar_objeto", { personaje: "Ana", objeto: "Escudo" });
    expect(await pj()).toMatchObject({ ca: 16, puesto: { escudo: null } });
    expect(await usar("ponerse", { personaje: "Ana", armadura: "ninguna" })).toMatch(/"ca":12/);
  });

  it("un personaje viejo sin armadura anotada elige la suya sin perder CA", async () => {
    const { codigo, pj } = await armar({ equipo: ["Cuerda"] }, null);
    expect((await pj()).puesto).toBeNull();
    const h = (await verMesa(yo, codigo))!.hoja!;
    expect(h.puestosPosibles).toContainEqual({ armadura: "Cota de malla", escudo: null });
    await cambiarPuesto(yo, codigo, { armadura: "Cota de malla", escudo: null });
    expect(await pj()).toMatchObject({ ca: 16, equipo: ["Cuerda", "Cota de malla"] });
  });

  it("con una armadura que no sabe usar pega con desventaja y no lanza conjuros; en combate no se cambia", async () => {
    const { codigo, campania, usar, pegar } = await armar({ clase: "mago", conjuros: ["Luz"] });
    await pegar();
    const [t] = await db()`select datos from tirada where campania_id = ${campania}`;
    // Sin competencia con la espada larga: +3 de Fuerza y nada más.
    expect(t!.datos).toMatchObject({ bono: 3, modo: "desventaja" });
    expect(await usar("lanzar_conjuro", { personaje: "Ana", conjuro: "Luz" })).toMatch(/no sabe usar/);
    expect((await verMesa(yo, codigo))!.hoja!.puestoAjeno).toBe("cota de malla");
    await expect(cambiarPuesto(yo, codigo, { armadura: null, escudo: null })).rejects.toThrow();
  });

  it("lo que no sale del Manual lo decide quien creó la sala", async () => {
    const { codigo, campania, pj } = await armar({}, null);
    await db()`update personaje set fue = 30, pv_max = 500, pv_actual = 500, rasgos = '["Inmortal"]',
      conjuros = '{Rayo destructor}', equipo = array_append(equipo, 'Pistola láser'),
      ataques = '{"Espada larga: +20, 10d10 cortante","Daga: +7, 1d4+3 perforante","Rayo láser: +9, 8d8 fuego"}'
      where campania_id = ${campania}`;
    const pendientes = async () =>
      (await personajesPorRevisar(yo, campania))[0]?.raros.map((x) => x.id) ?? [];
    const ids = await pendientes();
    expect(ids).toEqual([
      "atributo:fue:30",
      "pv:500",
      "ataque:Espada larga: +20, 10d10 cortante",
      "ataque:Rayo láser: +9, 8d8 fuego",
      "conjuro:Rayo destructor",
      "rasgo:Inmortal",
      "equipo:Pistola láser",
    ]);
    const { id } = await pj();
    // Otro jugador no decide, ni ve la lista.
    await expect(decidirRaro(crypto.randomUUID(), codigo, id, ids[0]!, false)).rejects.toThrow(
      /Solo quien creó/,
    );
    expect(await personajesPorRevisar(crypto.randomUUID(), campania)).toEqual([]);
    await decidirRaro(yo, codigo, id, "equipo:Pistola láser", true);
    for (const x of ids.slice(0, 2)) await decidirRaro(yo, codigo, id, x, false);
    for (const x of (await pendientes()).slice()) await decidirRaro(yo, codigo, id, x, false);
    expect(await pj()).toMatchObject({ fue: 20, pv_max: 60, rasgos: [], conjuros: [] });
    expect((await pj()).ataques[0]).toBe("Espada larga: +8, 1d8+5 cortante");
    expect((await pj()).ataques).toHaveLength(2);
    expect((await pj()).equipo).toContain("Pistola láser");
    expect(await pendientes()).toEqual([]);
  });

  it("un dado por las suyas lo ve la mesa pero no despierta al DM; si lo pidió, sí", async () => {
    const { codigo, campania } = await armar({}, null);
    const { llm } = crearLlmFalso([]);
    expect((await tirarDadoLibre(yo, codigo, 6)).despertarDm).toBe(false);
    // Aunque algo lo llame, por ese dado solo no hay turno.
    expect(await procesarMesa(llm, campania, { ventanaMs: 0 })).toBe(0);
    expect((await verMesa(yo, codigo))!.tiradas).toHaveLength(1);
    await db()`insert into mensaje (campania_id, autor_tipo, contenido)
      values (${campania}, 'dm', 'La puerta cruje. Tirá Percepción.')`;
    const r = await tirarDesdeHoja(yo, codigo, { tipo: "habilidad", habilidad: "percepcion" });
    expect(r.despertarDm).toBe(true);
  });

  it("dos ataques a nivel 5, no tres; con oleada de acción, cuatro; en el turno siguiente vuelven", async () => {
    const { campania, usar, pegar, fallar } = await armar();
    const conDote = (r: string[]) =>
      db()`update personaje set rasgos = ${db().json(r)} where campania_id = ${campania}`;
    expect(await pegar()).toMatch(/ataque 1 de 2/);
    await fallar();
    expect((await verCombate(campania))!.ataques).toEqual({ hechos: 1, max: 2 });
    expect(await pegar()).toMatch(/ataque 2 de 2/);
    await fallar();
    expect(await pegar()).toMatch(/Ana ya hizo sus 2 ataques de este turno/);
    // La otra mano es la acción adicional: una sola.
    // La espada larga no es ligera: hace falta la dote.
    expect(await pegar({ con: "Daga", segunda_arma: true })).toMatch(/Espada larga no sirve/);
    await conDote(["Dote: Combatiente con dos armas (del manual)"]);
    expect(await pegar({ con: "Daga", segunda_arma: true })).toMatch(/pendiente/);
    await fallar();
    expect(await pegar({ con: "Daga", segunda_arma: true })).toMatch(/adicional/);
    await usar("usar_rasgo", { personaje: "Ana", rasgo: "oleada_de_accion" });
    expect(await pegar()).toMatch(/ataque 3 de 4/);
    await fallar();
    await db()`update combate set ronda = ronda + 1 where campania_id = ${campania}`;
    expect(await pegar()).toMatch(/ataque 1 de 2/);
  });

  it("bajo el agua: la espada con desventaja, la daga no, el fuego a la mitad y a media velocidad", async () => {
    const { campania, usar, pegar } = await armar({}, { bajo_el_agua: true });
    expect(await verCombate(campania)).toMatchObject({ agua: true, restantes: 15 });
    await pegar();
    expect(await modo(campania)).toBe("desventaja");
    await pegar({ con: "Daga" });
    expect(await modo(campania)).toBe("normal");
    const antes = (await verCombate(campania))!.participantes.find((p) => p.nombre === "Ana")!.pv;
    await usar("atacar", {
      ...{ atacante: "Goblin", objetivo: "Ana", dados: "10", tipo: "fuego", impacto_seguro: true },
    });
    const ana = (await verCombate(campania))!.participantes.find((p) => p.nombre === "Ana")!;
    expect(antes - ana.pv).toBe(5);
  });

  it("a caballo: se mueve con él, le pueden pegar a él, y si cae Ana salta o queda en el piso", async () => {
    const { campania, usar, pj } = await armar();
    expect(await usar("montura", { personaje: "Ana", accion: "montar", animal: "dragón" })).toMatch(
      /no tiene/,
    );
    expect(await usar("montura", { personaje: "Ana", accion: "montar" })).toMatch(
      /Caballo de monta: PV 13\/13/,
    );
    expect((await verCombate(campania))!.restantes).toBe(60);
    expect(await usar("montura", { personaje: "Ana", accion: "desmontar" })).toMatch(/ya subió o bajó/);
    // Con un dado bajo el goblin elige al caballo; con 0.4 saca un 9 y la CA del caballo es 10: +4 pega.
    const golpe = await usar("atacar", { atacante: "Goblin", objetivo: "Ana" }, fijo(0.4));
    expect(golpe).toMatch(/Caballo de monta de Ana/);
    expect((await pj()).pv_actual).toBe(40);
    await usar("descanso_largo", {});
    expect(await usar("montura", { personaje: "Ana", accion: "daniar", cantidad: 50 })).toMatch(
      /cae y Ana salta a tiempo/,
    );
    const f = await pj();
    expect(f.efectos.montura).toBeUndefined();
    expect(f.equipo).toEqual(["Cota de malla", "Escudo"]);
  });
});
