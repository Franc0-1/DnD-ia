// Contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea, como en CI.
import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearSala, gestionarCampania, guardarPerfil, unirseASala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { guardarPersonaje, type Borrador } from "@/modulos/personajes";
import { type Rng } from "@/modulos/reglas";
import { deshacerMovimiento, moverMiFicha, verCombate } from "./combate";
import { tirarPedida, verMesa } from "./index";
import { ejecutarYEmpezar } from "./iniciativa-de-prueba";

const ficha = (nombre: string, cambios: Partial<Borrador> = {}): Borrador => ({
  nombre,
  raza: "Humano",
  clase: "guerrero",
  nivel: 3,
  xp: 0,
  trasfondo: "",
  alineamiento: "",
  atributos: { fue: 16, des: 14, con: 14, intel: 10, sab: 12, car: 10 },
  pvMax: 40,
  pvActual: 40,
  pvTemp: 0,
  ca: 14,
  velocidad: 30,
  competencias: [],
  rasgos: [],
  equipo: [],
  ataques: [
    "Espada larga: +5, 1d8+3 cortante",
    "Daga: +5, 1d4+3 perforante",
    "Espada corta: +5, 1d6+3 perforante",
  ],
  conjuros: [],
  monedas: { cobre: 0, plata: 0, electro: 0, oro: 0, platino: 0 },
  historia: "",
  inspiracion: false,
  ...cambios,
});

/** Un dado que siempre saca lo mismo: 0.92 es un 19 en el d20, 0.99 un 20, 0 un 1. */
const fijo =
  (x: number): Rng =>
  () =>
    x;

/** Un mapa de 12 por 8 de piso, con paredes ("#") o maleza ("~") donde se diga. */
const mapa = (tipo: string, marcas: [number, number, string][] = []) => ({
  tipo,
  filas: Array.from({ length: 8 }, (_, y) =>
    Array.from({ length: 12 }, (_, x) => marcas.find(([mx, my]) => mx === x && my === y)?.[2] ?? ".").join(
      "",
    ),
  ),
});

describe.skipIf(!process.env.DATABASE_URL)("acciones de combate (base real)", () => {
  const yo = crypto.randomUUID();
  const otra = crypto.randomUUID();
  const salas: string[] = [];
  let n = 0;
  const usar = async (campania: string, name: string, input: unknown, rng: Rng = fijo(0.5)) => {
    const r = await ejecutarYEmpezar(
      campania,
      { type: "tool_use", id: `toolu_a${n++}`, name, input } as Anthropic.ToolUseBlock,
      rng,
    );
    return {
      error: r.is_error === true,
      datos: JSON.parse(r.is_error ? "{}" : (r.content as string)),
      texto: r.content as string,
    };
  };
  /**
   * Una pelea de Ana (y Beto, si se pide) contra esos monstruos, en el mapa dado y con las fichas donde se diga
   * (x, y desde 0). Le da el turno a Ana.
   */
  const pelea = async (
    monstruos: string[],
    lugares: Record<string, [number, number]>,
    opciones: { beto?: boolean; ana?: Partial<Borrador>; mapa?: ReturnType<typeof mapa> } = {},
  ) => {
    const codigo = await crearSala({ perfilId: yo, nombre: "Acciones", modoMuerte: "suave" });
    salas.push(codigo);
    await guardarPersonaje(yo, codigo, ficha("Ana", opciones.ana));
    if (opciones.beto) {
      await unirseASala(otra, codigo);
      await guardarPersonaje(otra, codigo, ficha("Beto"));
    }
    const [c] = await db()`select id from campania where codigo_sala = ${codigo}`;
    const campania = c!.id as string;
    await usar(
      campania,
      "iniciar_combate",
      { enemigos: monstruos.map((monstruo) => ({ monstruo })) },
      fijo(0.99),
    );
    const [co] = await db()`select id from combate where campania_id = ${campania} and estado = 'activo'`;
    if (opciones.mapa) await db()`update combate set mapa = ${db().json(opciones.mapa)} where id = ${co!.id}`;
    for (const [nombre, [x, y]] of Object.entries(lugares))
      await db()`update participante set pos_x = ${x}, pos_y = ${y} where combate_id = ${co!.id} and nombre = ${nombre}`;
    await turnoDe(campania, "Ana");
    return { codigo, campania, combate: co!.id as string };
  };
  /** Le da el turno a ese, con todo su movimiento. */
  const turnoDe = async (campania: string, nombre: string) => {
    await db()`update combate co set turno_idx = array_position(co.orden,
        (select pa.id from participante pa where pa.combate_id = co.id and pa.nombre = ${nombre})) - 1
      where co.campania_id = ${campania} and co.estado = 'activo'`;
    // Un turno nuevo: vuelve a tener su acción.
    await db()`update personaje set efectos = efectos - 'este_turno' where campania_id = ${campania}`;
    await db()`update participante set movido = 0 where nombre = ${nombre}
      and combate_id = (select id from combate where campania_id = ${campania} and estado = 'activo')`;
  };
  const quien = async (campania: string, nombre: string) =>
    (await verCombate(campania))!.participantes.find((p) => p.nombre === nombre)!;
  const pendiente = async (campania: string) =>
    (
      await db()`select tipo, datos from tirada where campania_id = ${campania} and estado = 'pendiente'
        order by created_at desc limit 1`
    )[0];
  const ultimoTiro = async (campania: string) =>
    (
      await db()`select datos->>'texto' as t from evento where campania_id = ${campania} and tipo = 'tiro'
        order by created_at desc limit 1`
    )[0]!.t as string;
  const accion = (campania: string, input: object, rng?: Rng) =>
    usar(campania, "accion_de_combate", { personaje: "Ana", ...input }, rng);

  beforeAll(async () => {
    await guardarPerfil(yo, "Yo");
    await guardarPerfil(otra, "Otra");
  });
  afterAll(async () => {
    for (const codigo of salas) await gestionarCampania(yo, codigo, "borrar");
  });

  it("ataque de oportunidad: al irse del lado de un goblin, le pega una vez por ronda; destrabarse lo evita", async () => {
    const { campania } = await pelea(["Goblin"], { Ana: [1, 1], Goblin: [2, 1] });
    // Se va de B2 a A2: el goblin le pega (un 19).
    const ida = await usar(campania, "mover", { quien: "Ana", a: "A2" }, fijo(0.92));
    expect(ida.datos.ataques_de_oportunidad).toEqual([
      expect.objectContaining({ ataque_de_oportunidad: true, atacante: "Goblin", impacta: true }),
    ]);
    expect((await quien(campania, "Goblin")).reacciona).toBe(false);
    // Vuelve al lado y se va de nuevo: el goblin ya usó su reacción.
    await usar(campania, "mover", { quien: "Ana", a: "B2" });
    expect((await usar(campania, "mover", { quien: "Ana", a: "A3" })).datos).not.toHaveProperty(
      "ataques_de_oportunidad",
    );

    const otraPelea = await pelea(["Goblin"], { Ana: [1, 1], Goblin: [2, 1] });
    await accion(otraPelea.campania, { accion: "destrabarse" });
    expect((await verCombate(otraPelea.campania))!.libreDeOportunidad).toBe(true);
    const libre = await usar(otraPelea.campania, "mover", { quien: "Ana", a: "A1" }, fijo(0.92));
    expect(libre.datos).not.toHaveProperty("ataques_de_oportunidad");
  });

  it("desde el panel: el golpe al irse queda en la mesa, le avisa al DM y no se deshace", async () => {
    const { codigo, campania } = await pelea(["Goblin"], { Ana: [1, 1], Goblin: [2, 1] });
    await moverMiFicha(yo, codigo, { x: 0, y: 1 });
    const [ev] = await db()`select datos from evento where campania_id = ${campania} and tipo = 'mover'
      order by created_at desc limit 1`;
    expect(ev!.datos.texto).toMatch(/Goblin le pega al irse|Goblin le pega al irse, pero falla/);
    expect(ev!.datos.sinDeshacer).toBe(true);
    const [m] =
      await db()`select contenido from mensaje where campania_id = ${campania} and autor_tipo = 'jugador'
      order by created_at desc limit 1`;
    expect(m!.contenido).toMatch(/^Me muevo a A2: Goblin/);
    expect((await verMesa(yo, codigo))!.combate!.deshacible).toBe(false);
    await expect(deshacerMovimiento(yo, codigo)).rejects.toThrow(/ya no se puede deshacer/);
  });

  it("el monstruo que se va del lado de un personaje le deja un ataque de oportunidad para tirar", async () => {
    const { codigo, campania } = await pelea(["Goblin"], { Ana: [1, 1], Goblin: [2, 1] });
    await turnoDe(campania, "Goblin");
    const r = await usar(campania, "mover", { quien: "Goblin", a: "H2" });
    expect(r.datos.ataques_de_oportunidad).toEqual([
      expect.objectContaining({ ataque_de_oportunidad: "Ana", contra: "Goblin" }),
    ]);
    // El de Ana sale de su hoja: espada larga +5, 1d8+3.
    expect(await pendiente(campania)).toMatchObject({
      tipo: "ataque",
      datos: { objetivo: "Goblin", bono: 5, danio: "1d8+3", cuerpoACuerpo: true },
    });
    expect((await quien(campania, "Ana")).reacciona).toBe(false);
    await tirarPedida(yo, codigo, fijo(0.92));
    expect(await ultimoTiro(campania)).toMatch(/ataque a Goblin con Espada larga: 24/);
  });

  it("cobertura del mapa, distancia larga y disparar con un enemigo al lado", async () => {
    // Una columna en C3 tapa a medias al Goblin 1 (en E2) de Ana (en A3); el Goblin 2 está al lado de Ana.
    const { codigo, campania } = await pelea(
      ["Goblin", "Goblin"],
      { Ana: [0, 2], "Goblin 1": [4, 1], "Goblin 2": [0, 3] },
      { mapa: mapa("mazmorra", [[2, 2, "#"]]) },
    );
    const tiro = await usar(campania, "atacar", {
      atacante: "Ana",
      objetivo: "Goblin 1",
      con: "Daga",
    });
    expect(tiro.datos.notas).toEqual([
      "ataca a distancia con Goblin 2 al lado: desventaja",
      "Goblin 1 tiene cobertura: +2 a su CA",
    ]);
    expect((await pendiente(campania))!.datos).toMatchObject({ modo: "desventaja", cobertura: 2 });
    await tirarPedida(yo, codigo, fijo(0.5));
    expect(await ultimoTiro(campania)).toMatch(/contra CA 17/);
    // Más allá del alcance largo, no llega; con cobertura total, no se lo puede atacar.
    expect(
      (
        await usar(campania, "atacar", {
          atacante: "Ana",
          objetivo: "Goblin 1",
          con: "espada larga",
        })
      ).texto,
    ).toMatch(/está a 20 pies/);
    expect(
      (
        await usar(campania, "atacar", {
          atacante: "Ana",
          objetivo: "Goblin 2",
          con: "espada larga",
          cobertura: "total",
        })
      ).texto,
    ).toMatch(/cobertura total/);
  });

  it("esconderse: fuera de la vista tira Sigilo; los goblins no lo encuentran, y al atacar se le pasa", async () => {
    // Una pared en la columna D entera: Ana en B2 no ve al goblin en H2.
    const muro = mapa(
      "mazmorra",
      Array.from({ length: 8 }, (_, y) => [3, y, "#"] as [number, number, string]),
    );
    const { codigo, campania } = await pelea(["Goblin"], { Ana: [1, 1], Goblin: [7, 1] }, { mapa: muro });
    const r = await accion(campania, { accion: "esconderse" });
    expect(r.datos.tirada).toBe("Sigilo para esconderse (d20+2)");
    await tirarPedida(yo, codigo, fijo(0.99));
    expect(await ultimoTiro(campania)).toMatch(
      /22 .* contra la Percepción pasiva de los enemigos \(9\) · queda escondido/,
    );
    expect((await quien(campania, "Ana")).efectos).toEqual(["escondido (Sigilo 22)"]);
    // El goblin no ve a nadie: busca y no la encuentra.
    const turno = await usar(campania, "pasar_turno", {}, fijo(0));
    expect(turno.datos.acciones_enemigos).toContainEqual(
      expect.objectContaining({ busca: "Goblin", no_encuentra_a_nadie: true }),
    );
    // Escondida ataca con ventaja, y deja de estarlo.
    await db()`update participante set pos_x = 2 where nombre = 'Goblin' and combate_id = (select id from combate where campania_id = ${campania} and estado = 'activo')`;
    await db()`update combate set mapa = ${db().json(mapa("mazmorra"))} where campania_id = ${campania}`;
    await turnoDe(campania, "Ana");
    await usar(campania, "atacar", { atacante: "Ana", objetivo: "Goblin", bono: 5, dados: "1d8+3" });
    expect((await pendiente(campania))!.datos.modo).toBe("ventaja");
    expect((await quien(campania, "Ana")).efectos).toEqual([]);
    // A la vista no se puede esconder.
    expect((await accion(campania, { accion: "esconderse" })).texto).toMatch(/Lo ven Goblin/);
  });

  it("agarrar: el goblin queda quieto, Ana lo arrastra a media velocidad; empujar lo derriba o lo aleja", async () => {
    const { codigo, campania } = await pelea(["Goblin"], { Ana: [1, 1], Goblin: [2, 1] });
    const r = await accion(campania, { accion: "agarrar", objetivo: "Goblin" }, fijo(0));
    expect(r.datos.tirada).toBe("Atletismo para agarrar a Goblin (d20+3)");
    await tirarPedida(yo, codigo, fijo(0.99));
    expect(await ultimoTiro(campania)).toMatch(
      /23 .* contra Goblin sacó 3 en Acrobacias \(dado 1, \+2\) · Goblin queda agarrado/,
    );
    const co = (await verCombate(campania))!;
    expect(co.estados).toEqual(["Ana tiene agarrado a Goblin"]);
    expect(co.restantes).toBe(15);
    // Ana se aleja una casilla y lo arrastra (sin ataque de oportunidad: el agarrado no tiene velocidad, pero sí reacción).
    await usar(campania, "mover", { quien: "Ana", a: "A2" }, fijo(0));
    expect((await quien(campania, "Goblin")).pos).toEqual({ x: 1, y: 1 });
    await turnoDe(campania, "Goblin");
    expect((await usar(campania, "mover", { quien: "Goblin", a: "D4" })).texto).toMatch(
      /no se puede mover: está agarrado/,
    );
    await turnoDe(campania, "Ana");
    await accion(campania, { accion: "soltar" });
    expect((await quien(campania, "Goblin")).condiciones).toEqual([]);

    // Agarrar ya fue su ataque de este turno: empuja en el siguiente.
    expect((await accion(campania, { accion: "empujar", objetivo: "Goblin" })).texto).toMatch(
      /Ana ya hizo su ataque de este turno/,
    );
    await db()`update combate set ronda = ronda + 1 where campania_id = ${campania}`;
    // Empujar: alejarlo una casilla (de B2 a C2) y después derribarlo.
    await accion(campania, { accion: "empujar", objetivo: "Goblin", empujon: "alejar" }, fijo(0));
    await tirarPedida(yo, codigo, fijo(0.99));
    expect((await quien(campania, "Goblin")).pos).toEqual({ x: 2, y: 1 });
    expect((await accion(campania, { accion: "empujar", objetivo: "Goblin" })).texto).toMatch(
      /no está al lado/,
    );
  });

  it("tamaño y escape: no se agarra a alguien dos tamaños más grande; Ana se suelta del que la agarró", async () => {
    const { codigo, campania } = await pelea(
      ["Ogro"],
      { Ana: [1, 1], Ogro: [2, 1] },
      { ana: { raza: "Mediano" } },
    );
    expect((await accion(campania, { accion: "agarrar", objetivo: "Ogro" })).texto).toMatch(
      /demasiado grande/,
    );
    await usar(campania, "condicion", { quien: "Ana", condicion: "agarrado" });
    expect((await verCombate(campania))!.restantes).toBe(0);
    const r = await accion(campania, { accion: "escapar", objetivo: "Ogro" }, fijo(0));
    expect(r.datos.tirada).toBe("Atletismo para escapar de Ogro (d20+3)");
    await tirarPedida(yo, codigo, fijo(0.99));
    expect(await ultimoTiro(campania)).toMatch(/se suelta de Ogro/);
    expect((await quien(campania, "Ana")).condiciones).toEqual([]);
  });

  it("ayudar, esquivar, correr, preparar con reacción y la segunda arma", async () => {
    const { codigo, campania } = await pelea(
      ["Goblin"],
      { Ana: [1, 1], Beto: [1, 2], Goblin: [2, 1] },
      { beto: true },
    );
    await accion(campania, { accion: "ayudar", aliado: "Beto", objetivo: "Goblin" });
    expect((await verCombate(campania))!.estados).toEqual([
      "Ana ayuda a Beto: ventaja en su próximo ataque a Goblin",
    ]);
    // Cada uno ataca en su turno.
    const deBeto = { atacante: "Beto", objetivo: "Goblin", con: "espada larga" };
    expect((await usar(campania, "atacar", deBeto)).texto).toMatch(
      /Es el turno de Ana: Beto no puede atacar/,
    );
    await turnoDe(campania, "Beto");
    const atacaBeto = () =>
      usar(campania, "atacar", { atacante: "Beto", objetivo: "Goblin", bono: 5, dados: "1d8+3" });
    expect((await atacaBeto()).datos.notas).toEqual(["lo ayudaron: ventaja"]);
    expect((await pendiente(campania))!.datos.modo).toBe("ventaja");
    expect((await atacaBeto()).datos).not.toHaveProperty("notas");
    await turnoDe(campania, "Ana");

    // Esquivar: ventaja en las salvaciones de Destreza.
    await accion(campania, { accion: "esquivar" });
    const salva = await usar(campania, "pedir_tirada", { personaje: "Ana", tirada: "salvacion_des", cd: 12 });
    expect(salva.error).toBe(false);
    expect((await pendiente(campania))!.datos.modo).toBe("ventaja");

    // Una sola acción por turno.
    expect((await accion(campania, { accion: "correr" })).texto).toMatch(/ya usó su acción de este turno/);
    await turnoDe(campania, "Ana");
    // Correr: una velocidad más; como acción adicional solo con la acción astuta del pícaro.
    await accion(campania, { accion: "correr" });
    expect((await verCombate(campania))!.restantes).toBe(60);
    expect((await accion(campania, { accion: "correr", adicional: true })).texto).toMatch(/acción astuta/);

    // Sin nada preparado no hay ataque fuera de turno. Preparar y atacar con la reacción, una vez por ronda.
    await turnoDe(campania, "Beto");
    expect(
      (await usar(campania, "atacar", { atacante: "Ana", objetivo: "Goblin", con: "Daga", reaccion: true }))
        .texto,
    ).toMatch(/no preparó ninguna acción/);
    await turnoDe(campania, "Ana");
    await accion(campania, { accion: "preparar", que: "le pega al goblin si se mueve" });
    expect((await quien(campania, "Ana")).efectos).toContain("preparó: le pega al goblin si se mueve");
    const reaccion = { atacante: "Ana", objetivo: "Goblin", bono: 5, dados: "1d8+3", reaccion: true };
    expect((await usar(campania, "atacar", reaccion)).datos.notas).toEqual(["usa su reacción"]);
    expect((await quien(campania, "Ana")).efectos).not.toContain("preparó: le pega al goblin si se mueve");
    expect((await usar(campania, "atacar", reaccion)).texto).toMatch(/ya usó su reacción/);

    await turnoDe(campania, "Ana");
    await db()`update personaje set rasgos = '["Dote: Combatiente con dos armas"]' where campania_id = ${campania}`;
    // La otra mano: después de atacar con la primera, y sin el modificador al daño.
    await usar(campania, "atacar", { ...reaccion, reaccion: false });
    await tirarPedida(yo, codigo, fijo(0));
    await usar(campania, "atacar", {
      atacante: "Ana",
      objetivo: "Goblin",
      bono: 5,
      dados: "1d6+3",
      segunda_arma: true,
    });
    expect((await pendiente(campania))!.datos.danio).toBe("1d6");
  });

  it("el terreno difícil cuesta el doble al moverse, y la carrera de mover queda para el resto del turno", async () => {
    const { campania } = await pelea(
      ["Goblin"],
      { Ana: [0, 0], Goblin: [11, 7] },
      { mapa: mapa("bosque", [[1, 0, "~"]]) },
    );
    expect((await usar(campania, "mover", { quien: "Ana", a: "B1" })).datos).toMatchObject({
      pies: 10,
      le_quedan: 20,
    });
    await usar(campania, "mover", { quien: "Ana", a: "C1", correr: true });
    expect((await verCombate(campania))!.restantes).toBe(45);
    // El mapa del jugador marca la maleza.
    expect((await verMesa(yo, salas.at(-1)!))!.combate!.mapa.filas[0]).toMatch(/^.~/);
  });
});
