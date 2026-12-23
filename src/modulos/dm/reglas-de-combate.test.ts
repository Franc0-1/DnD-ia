// Contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea, como en CI.
import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearSala, gestionarCampania, guardarPerfil, unirseASala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { guardarPersonaje, tirarDesdeHoja, turnoDeOtro, verHoja, type Borrador } from "@/modulos/personajes";
import { crearRng, IDS_ACTIVOS, RASGOS_ACTIVOS, type Rng } from "@/modulos/reglas";
import { verCombate } from "./combate";
import { saltearTurno, tirarPedida, verMesa } from "./index";
import { ejecutarYEmpezar } from "./iniciativa-de-prueba";

const ficha = (nombre: string, clase: string, nivel: number, cambios: Partial<Borrador> = {}): Borrador => ({
  nombre,
  raza: "Humano",
  clase,
  nivel,
  xp: 0,
  trasfondo: "",
  alineamiento: "",
  atributos: { fue: 16, des: 14, con: 14, intel: 16, sab: 16, car: 16 },
  pvMax: 40,
  pvActual: 40,
  pvTemp: 0,
  ca: 12,
  velocidad: 30,
  competencias: [],
  rasgos: [],
  equipo: [],
  ataques: [],
  conjuros: [],
  monedas: { cobre: 0, plata: 0, electro: 0, oro: 0, platino: 0 },
  historia: "",
  inspiracion: false,
  ...cambios,
});

/** Un dado que siempre saca lo mismo: 0.92 es un 19 en el d20, 0 es un 1. */
const fijo =
  (x: number): Rng =>
  () =>
    x;

describe.skipIf(!process.env.DATABASE_URL)("reglas de combate del Manual (base real)", () => {
  const yo = crypto.randomUUID();
  const otra = crypto.randomUUID();
  const salas: string[] = [];
  let n = 0;
  const usar = async (campania: string, name: string, input: unknown, rng: Rng = crearRng(n)) => {
    const r = await ejecutarYEmpezar(
      campania,
      { type: "tool_use", id: `toolu_m${n++}`, name, input } as Anthropic.ToolUseBlock,
      rng,
    );
    return {
      error: r.is_error === true,
      datos: JSON.parse(r.is_error ? "{}" : (r.content as string)),
      texto: r.content as string,
    };
  };
  const sala = async (b: Borrador, subclase: string | null = null, aliado?: Borrador) => {
    const codigo = await crearSala({ perfilId: yo, nombre: b.nombre, modoMuerte: "suave" });
    salas.push(codigo);
    await guardarPersonaje(yo, codigo, b);
    if (aliado) {
      await unirseASala(otra, codigo);
      await guardarPersonaje(otra, codigo, aliado);
    }
    const [c] = await db()`select id from campania where codigo_sala = ${codigo}`;
    if (subclase)
      await db()`update personaje set subclase = ${subclase} where campania_id = ${c!.id} and nombre = ${b.nombre}`;
    return { codigo, campania: c!.id as string };
  };
  /** Todos pegados, en un mapa sin paredes, y con el turno de `nombre`. */
  const turnoDe = async (campania: string, nombre: string) => {
    await db()`update combate co set turno_idx = array_position(co.orden,
        (select pa.id from participante pa where pa.combate_id = co.id and pa.nombre = ${nombre})) - 1
      where co.campania_id = ${campania} and co.estado = 'activo'`;
    await db()`update personaje set efectos = efectos - 'este_turno' where campania_id = ${campania}`;
  };
  const pelea = async (campania: string, monstruos: string[], nombre: string) => {
    const r = await usar(
      campania,
      "iniciar_combate",
      { enemigos: monstruos.map((monstruo) => ({ monstruo })) },
      fijo(0.99),
    );
    expect(r.error, r.texto).toBe(false);
    await db()`update participante set pos_x = case when personaje_id is null then 2 else 1 end,
        pos_y = (select count(*) from participante o where o.combate_id = participante.combate_id
          and (o.personaje_id is null) = (participante.personaje_id is null) and o.id < participante.id) + 1
      where combate_id = (select id from combate where campania_id = ${campania} and estado = 'activo')`;
    await turnoDe(campania, nombre);
  };
  const pj = async (campania: string, nombre: string) =>
    (await db()`select * from personaje where campania_id = ${campania} and nombre = ${nombre}`)[0]!;
  const enemigo = async (campania: string) =>
    (
      await db()`select pa.* from participante pa join combate co on co.id = pa.combate_id
        where co.campania_id = ${campania} and co.estado = 'activo' and pa.personaje_id is null and not pa.efectos ? 'aliado' order by pa.id`
    )[0]!;
  const pendiente = async (campania: string) =>
    (
      await db()`select tipo, datos from tirada where campania_id = ${campania} and estado = 'pendiente'
        order by created_at desc limit 1`
    )[0];

  beforeAll(async () => {
    await guardarPerfil(yo, "Yo");
    await guardarPerfil(otra, "Otra");
  });
  afterAll(async () => {
    for (const codigo of salas) await gestionarCampania(yo, codigo, "borrar");
  });

  it("Bola de fuego: el sistema salva por los enemigos, el jugador tira el daño una vez y el aliado salva solo", async () => {
    const { codigo, campania } = await sala(
      ficha("Mago", "mago", 7, { conjuros: ["Bola de fuego"] }),
      null,
      ficha("Pica", "monje", 7),
    );
    await pelea(campania, ["Goblin", "Ogro"], "Mago");
    const bola = {
      de: "Mago",
      con: "Bola de fuego",
      centro: "C2",
      radio_pies: 20,
      excepto: ["Mago"],
      salvacion: "des",
      dados: "8d6",
      tipo: "fuego",
    };
    expect((await usar(campania, "hacer_salvar", bola)).error).toBe(true);
    const l = await usar(campania, "lanzar_conjuro", {
      personaje: "Mago",
      conjuro: "Bola de fuego",
      nivel: 3,
    });
    expect(l.error, l.texto).toBe(false);
    const r = await usar(campania, "hacer_salvar", bola, fijo(0));
    expect(r.error, r.texto).toBe(false);
    expect(r.datos.salvacion).toBe("Destreza CD 14");
    expect(r.datos.salvaciones).toHaveLength(2);
    expect((await pendiente(campania))!.tipo).toBe("area");
    await tirarPedida(yo, codigo, fijo(0.5));
    const co = (await verCombate(campania))!;
    // 8d6 a 4 cada uno: 32. El goblin cae y al ogro le quedan 59 - 32.
    expect(co.participantes.find((p) => p.nombre === "Ogro")!.pv).toBe(27);
    // La salvación de Pica: con Evasión, si la pasa no recibe nada.
    const s = (await pendiente(campania))!;
    expect(s).toMatchObject({ tipo: "salvacion", datos: { contra: "Bola de fuego" } });
    await tirarPedida(otra, codigo, fijo(0.99));
    expect((await pj(campania, "Pica")).pv_actual).toBe(40);
    // El mismo conjuro no alcanza dos veces.
    expect((await usar(campania, "hacer_salvar", bola)).error).toBe(true);
  });

  it("el aliento de un enemigo pide la salvación, y una condición se repite al final del turno", async () => {
    const { codigo, campania } = await sala(
      ficha("Clara", "clérigo", 5, { conjuros: ["Inmovilizar persona"] }),
    );
    await pelea(campania, ["Goblin"], "Clara");
    // El goblin pudo dispararle de entrada.
    await db()`update personaje set pv_actual = 40 where campania_id = ${campania}`;
    const a = await usar(
      campania,
      "hacer_salvar",
      {
        de: "Goblin",
        con: "frasco de ácido",
        contra: ["Clara"],
        salvacion: "des",
        dados: "2d6",
        tipo: "acido",
        cd: 12,
      },
      fijo(0.5),
    );
    expect(a.error, a.texto).toBe(false);
    await tirarPedida(yo, codigo, fijo(0));
    expect((await pj(campania, "Clara")).pv_actual).toBe(32);
    await usar(campania, "lanzar_conjuro", { personaje: "Clara", conjuro: "Inmovilizar persona", nivel: 2 });
    const r = await usar(
      campania,
      "hacer_salvar",
      {
        de: "Clara",
        con: "Inmovilizar persona",
        contra: ["Goblin"],
        salvacion: "sab",
        condicion: "paralizado",
      },
      fijo(0),
    );
    expect(r.error, r.texto).toBe(false);
    expect((await enemigo(campania)).condiciones).toContain("paralizado");
    // En su turno salva de nuevo y se la saca.
    await usar(campania, "pasar_turno", {}, fijo(0.99));
    expect((await enemigo(campania)).condiciones).not.toContain("paralizado");
  });

  it("sorpresa: el emboscado pierde su primer turno, y para emboscar hay que tirar Sigilo antes", async () => {
    const { codigo, campania } = await sala(
      ficha("Sigi", "pícaro", 3, { competencias: ["habilidad:sigilo"] }),
    );
    const emboscar = (emboscan: string) =>
      usar(campania, "iniciar_combate", { enemigos: [{ monstruo: "Ogro" }], emboscan }, fijo(0.5));
    expect((await emboscar("grupo")).texto).toMatch(/Sigilo antes: falta Sigi/);
    await usar(campania, "pedir_tirada", { personaje: "Sigi", tirada: "sigilo", cd: 10 });
    await tirarPedida(yo, codigo, fijo(0.99));
    const r = await emboscar("grupo");
    expect(r.error, r.texto).toBe(false);
    expect(JSON.stringify(r.datos)).toMatch(/"sorprendidos":\["Ogro"\]/);
    // El ogro no ataca en su primer turno, y después sí.
    await usar(campania, "terminar_combate", { motivo: "prueba" });
    const { campania: otraSala } = await sala(
      ficha("Dormi", "guerrero", 3, { atributos: { fue: 10, des: 10, con: 10, intel: 10, sab: 8, car: 10 } }),
    );
    const e = await usar(
      otraSala,
      "iniciar_combate",
      { enemigos: [{ monstruo: "Ogro" }], emboscan: "enemigos" },
      fijo(0.9),
    );
    expect(e.error, e.texto).toBe(false);
    expect((await pj(otraSala, "Dormi")).efectos.sorprendido).toBe(true);
    await turnoDe(otraSala, "Dormi");
    expect(
      (await usar(otraSala, "atacar", { atacante: "Dormi", objetivo: "Ogro", con: "golpe desarmado" })).texto,
    ).toMatch(/por sorpresa/);
    await usar(otraSala, "pasar_turno", {}, fijo(0));
    expect((await pj(otraSala, "Dormi")).efectos.sorprendido).toBeUndefined();
  });

  it("Bendecir, Armadura de mago y Perdición: el sistema lleva los números y se van con la concentración", async () => {
    const { codigo, campania } = await sala(
      ficha("Fe", "clérigo", 5, { conjuros: ["Bendecir", "Perdición", "Armadura de mago"] }),
      null,
      ficha("Ali", "guerrero", 5, {
        ataques: ["Espada larga: +6, 1d8+3 cortante"],
        equipo: ["Espada larga"],
      }),
    );
    await pelea(campania, ["Ogro"], "Fe");
    const b = await usar(campania, "lanzar_conjuro", {
      personaje: "Fe",
      conjuro: "Bendecir",
      nivel: 1,
      sobre: ["Fe", "Ali"],
    });
    expect(b.error, b.texto).toBe(false);
    expect((await pj(campania, "Ali")).efectos.conjuros).toMatchObject([{ nombre: "Bendecir" }]);
    // El ataque de Ali suma el d4: 11 + 6 + 3.
    await turnoDe(campania, "Ali");
    await usar(campania, "atacar", { atacante: "Ali", objetivo: "Ogro", con: "Espada larga" });
    await tirarPedida(otra, codigo, fijo(0.5));
    const [t] =
      await db()`select datos->>'texto' as t from evento where campania_id = ${campania} and tipo = 'tiro'
      order by created_at desc limit 1`;
    expect(t!.t).toMatch(/Bendecir/);
    await tirarPedida(otra, codigo, fijo(0.5));
    // Perdición reemplaza a Bendecir: la concentración es una.
    await turnoDe(campania, "Fe");
    const p = await usar(
      campania,
      "lanzar_conjuro",
      { personaje: "Fe", conjuro: "Perdición", nivel: 1, sobre: ["Ogro"] },
      fijo(0),
    );
    expect(p.error, p.texto).toBe(false);
    expect((await pj(campania, "Ali")).efectos.conjuros ?? []).toEqual([]);
    expect((await enemigo(campania)).efectos.conjuros).toMatchObject([{ nombre: "Perdición" }]);
    await db()`update personaje set concentracion = null where campania_id = ${campania} and nombre = 'Fe'`;
    expect((await enemigo(campania)).efectos.conjuros ?? []).toEqual([]);
    // Armadura de mago: 13 + 2 de Destreza, y se ve en la ficha.
    await turnoDe(campania, "Fe");
    const a = await usar(campania, "lanzar_conjuro", {
      personaje: "Fe",
      conjuro: "Armadura de mago",
      nivel: 1,
      sobre: ["Fe"],
    });
    expect(a.error, a.texto).toBe(false);
    expect((await verHoja(yo, codigo))!.ca).toBe(15);
    // Y no se puede sumar otra vez a mano.
    await turnoDe(campania, "Ali");
    expect(
      (
        await usar(campania, "atacar", {
          atacante: "Ali",
          objetivo: "Ogro",
          con: "Espada larga",
          extra: { por: "Bendecir", dados: "1d4" },
        })
      ).texto,
    ).toMatch(/lo suma solo el sistema/);
  });

  it("Esquiva asombrosa: le aparece el botón después del golpe y le devuelve la mitad", async () => {
    const { codigo, campania } = await sala(ficha("Agil", "pícaro", 5));
    await pelea(campania, ["Ogro"], "Agil");
    // 0.75: 16 en el d20 (pega) y dados altos.
    const r = await usar(campania, "pasar_turno", {}, fijo(0.75));
    expect(r.error, r.texto).toBe(false);
    const golpeado = (await pj(campania, "Agil")).pv_actual;
    const danio = 40 - golpeado;
    expect(danio).toBeGreaterThan(5);
    const m = (await verMesa(yo, codigo))!;
    const p = m.pendientes.find((x) => x.mia)!;
    expect(p).toMatchObject({ elige: true, extras: [{ id: "esquiva_asombrosa" }] });
    await tirarPedida(yo, codigo, fijo(0.5), false, ["esquiva_asombrosa"]);
    expect((await pj(campania, "Agil")).pv_actual).toBe(40 - Math.floor(danio / 2));
    expect(await pendiente(campania)).toBeUndefined();
  });

  it("si el golpe lo tiró, la pelea lo espera, y con la reacción vuelve a estar en pie", async () => {
    const { codigo, campania } = await sala(
      ficha("Justo", "pícaro", 5, { pvActual: 12 }),
      null,
      ficha("Mira", "guerrero", 3),
    );
    await pelea(campania, ["Ogro"], "Mira");
    // Que el ogro tenga a mano solo a Justo.
    await db()`update participante set pos_x = 9, pos_y = 7 where nombre = 'Mira'
      and combate_id = (select id from combate where campania_id = ${campania} and estado = 'activo')`;
    // El ogro es el último del orden: juega después del segundo.
    await db()`update combate set turno_idx = 1 where campania_id = ${campania} and estado = 'activo'`;
    await usar(campania, "pasar_turno", {}, fijo(0.75));
    expect((await pj(campania, "Justo")).estado).toBe("inconsciente");
    expect(await pendiente(campania)).toMatchObject({ tipo: "reaccion" });
    const [q] = await db()`select id from personaje where campania_id = ${campania} and nombre = 'Mira'`;
    const espera = await turnoDeOtro(campania, q!.id);
    expect(espera === null || espera.de === "Justo").toBe(true);
    await tirarPedida(yo, codigo, fijo(0.5), false, ["esquiva_asombrosa"]);
    const j = await pj(campania, "Justo");
    expect([j.estado, j.pv_actual > 0]).toEqual(["consciente", true]);
  });

  it("si el que cayó no contesta, a los minutos se deja pasar el golpe", async () => {
    const { codigo, campania } = await sala(
      ficha("Ido", "pícaro", 5, { pvActual: 12 }),
      null,
      ficha("Mira", "guerrero", 3),
    );
    await pelea(campania, ["Ogro"], "Mira");
    await db()`update participante set pos_x = 9, pos_y = 7 where nombre = 'Mira'
      and combate_id = (select id from combate where campania_id = ${campania} and estado = 'activo')`;
    await db()`update combate set turno_idx = 1 where campania_id = ${campania} and estado = 'activo'`;
    await usar(campania, "pasar_turno", {}, fijo(0.75));
    expect(await pendiente(campania)).toMatchObject({ tipo: "reaccion" });
    await expect(saltearTurno(otra, codigo)).rejects.toThrow(/Todavía no: se puede saltear a Ido/);
    await db().begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update combate set updated_at = now() - interval '10 minutes' where campania_id = ${campania}`;
    });
    await db()`update evento set created_at = now() - interval '10 minutes' where campania_id = ${campania}`;
    await saltearTurno(otra, codigo, fijo(0.5));
    expect((await pendiente(campania))?.tipo).not.toBe("reaccion");
    expect((await pj(campania, "Ido")).estado).toBe("inconsciente");
  });

  it("munición: cada disparo gasta una flecha, sin flechas no hay disparo y al final junta la mitad", async () => {
    const { codigo, campania } = await sala(
      ficha("Arco", "guerrero", 5, {
        equipo: ["Arco largo", "Flechas (2)"],
        ataques: ["Arco largo: +5, 1d8+2 perforante"],
        competencias: ["habilidad:atletismo"],
      }),
    );
    await pelea(campania, ["Ogro"], "Arco");
    const tirar = () => usar(campania, "atacar", { atacante: "Arco", objetivo: "Ogro", con: "Arco largo" });
    for (let i = 0; i < 2; i++) {
      const r = await tirar();
      expect(r.error, r.texto).toBe(false);
      await tirarPedida(yo, codigo, fijo(0.02));
    }
    expect((await pj(campania, "Arco")).equipo).toContain("Flechas (0)");
    await turnoDe(campania, "Arco");
    expect((await tirar()).texto).toMatch(/no le quedan flechas/);
    await usar(campania, "terminar_combate", { motivo: "huyó" });
    expect((await pj(campania, "Arco")).equipo).toContain("Flechas (1)");
  });

  it("herramientas: hay que llevarla, y suma la competencia si la sabe usar", async () => {
    const { campania } = await sala(
      ficha("Bardo", "bardo", 1, { equipo: ["Laúd"], rasgos: ["Competencia: Laúd"] }),
    );
    const tocar = (herramienta: string, tirada = "car") =>
      usar(campania, "pedir_tirada", { personaje: "Bardo", tirada, cd: 12, herramienta });
    expect((await tocar("laúd")).datos).toMatchObject({ bono: 5 });
    expect((await tocar("flauta")).texto).toMatch(/no lleva/);
    expect((await tocar("laúd", "sigilo")).texto).toMatch(/es un atributo/);
    await db()`update personaje set rasgos = '[]' where campania_id = ${campania}`.catch(
      () => db()`update personaje set rasgos = '{}' where campania_id = ${campania}`,
    );
    expect((await tocar("laúd")).datos.bono).toBe(3);
  });

  it("todos los rasgos de subclase de la tabla se pueden usar y gastan lo suyo", async () => {
    const { campania } = await sala(
      ficha("Uno", "mago", 20, { equipo: ["Útiles de sanador"] }),
      null,
      ficha("Dos", "guerrero", 5, { pvActual: 20 }),
    );
    await pelea(campania, ["Lobo", "Esqueleto"], "Uno");
    const fallan: string[] = [];
    for (const id of IDS_ACTIVOS) {
      const r = RASGOS_ACTIVOS[id];
      if (r.enPaz) continue;
      const [clase, subclase, nivel, rasgos] =
        "dote" in r.de
          ? ["guerrero", null, 4, [`Dote: ${r.de.dote}`]]
          : [r.de.clase, r.de.subclase, r.de.nivel, []];
      await db()`update personaje set clase = ${clase}, subclase = ${subclase}, nivel = ${nivel}, rasgos = ${rasgos as string[]},
        efectos = '{}', recursos = '{}', condiciones = '{}' where campania_id = ${campania} and nombre = 'Uno'`;
      await db()`update participante set reaccion = false, condiciones = '{}', efectos = '{}', pos_y = 2, pos_x = case nombre when 'Uno' then 2 when 'Dos' then 1 when 'Lobo' then 3 else 4 end
        where combate_id = (select id from combate where campania_id = ${campania} and estado = 'activo')`;
      await db()`delete from tirada where campania_id = ${campania}`;
      const aliado = ["bendicion_del_tramposo", "sanador", "bendicion_del_dios_de_la_guerra"].includes(id);
      const muerto = r.salva?.solo?.includes("muerto viviente");
      const u = await usar(
        campania,
        "usar_rasgo",
        {
          personaje: "Uno",
          rasgo: id,
          objetivo: aliado ? "Dos" : muerto ? "Esqueleto" : "Lobo",
          casilla: "B5",
          habilidad: "arcanos",
        },
        fijo(0),
      );
      // Pelea contra un lobo y un esqueleto: no hay feéricos ni infernales a los que expulsar.
      if (id === "expulsar_a_los_infieles") expect(u.texto).toMatch(/no hay nadie de estos tipos/);
      else if (u.error) fallan.push(`${id}: ${u.texto}`);
      else if (r.usos || r.costo)
        expect(Object.keys((await pj(campania, "Uno")).recursos), id).toHaveLength(1);
    }
    expect(fallan).toEqual([]);
  });

  it("rasgos con nombre propio: portento, maniobras, disciplinas, compañero y formas", async () => {
    const { codigo, campania } = await sala(
      ficha("Uno", "mago", 10),
      "Escuela de Adivinación",
      ficha("Dos", "guerrero", 5),
    );
    const ser = (clase: string, subclase: string, nivel: number, rasgos: string[] = []) =>
      db()`update personaje set clase = ${clase}, subclase = ${subclase}, nivel = ${nivel}, rasgos = ${rasgos},
        efectos = '{}', recursos = '{}', espacios_conjuro = '{}' where campania_id = ${campania} and nombre = 'Uno'`;
    const rasgo = async (rasgo: string, mas: object = {}, rng?: Rng) => {
      const r = await usar(campania, "usar_rasgo", { personaje: "Uno", rasgo, ...mas }, rng);
      return r;
    };
    // El compañero se consigue en paz, y pega con los números del sistema.
    await ser("explorador", "Señor de las Bestias", 3);
    const lobo = await rasgo("companero", { bestia: "Lobo" });
    expect(lobo.error, lobo.texto).toBe(false);
    const { companero } = (await pj(campania, "Uno")).efectos;
    expect(companero).toMatchObject({ pv: 12, ca: 15 });
    await pelea(campania, ["Ogro"], "Uno");
    const mordida = await usar(campania, "atacar", { atacante: "Uno", objetivo: "Ogro", con: "compañero" });
    expect(mordida.error, mordida.texto).toBe(false);
    expect((await pendiente(campania))!.datos).toMatchObject({ bono: companero.ataque.bono });
    await db()`delete from tirada where campania_id = ${campania}`;

    // Portento: muestra los dados y el elegido sale en la próxima tirada del enemigo.
    await ser("mago", "Escuela de Adivinación", 10);
    const dados = (await rasgo("portento")).datos.dados as number[];
    expect(dados).toHaveLength(2);
    expect((await rasgo("portento", { cantidad: dados[0], objetivo: "Ogro" })).error).toBe(false);
    expect((await enemigo(campania)).efectos.dado_fijo).toBe(dados[0]);
    expect((await pj(campania, "Uno")).efectos.portento).toHaveLength(1);
    await db()`update participante set efectos = '{}' where personaje_id is null and not efectos ? 'aliado' and combate_id =
      (select id from combate where campania_id = ${campania} and estado = 'activo')`;

    await ser("guerrero", "Maestro de batalla", 3, ["Maniobra: Alentar"]);
    const alentar = await rasgo("maniobra", { maniobra: "Alentar", objetivo: "Dos" });
    expect(alentar.error, alentar.texto).toBe(false);
    expect((await pj(campania, "Dos")).pv_temp).toBeGreaterThan(0);
    expect((await rasgo("maniobra", { maniobra: "Parada" })).texto).toMatch(/no aprendió/);

    // Una disciplina gasta ki y después se resuelve una sola vez.
    await ser("monje", "Camino de los Cuatro Elementos", 6, ["Disciplina: Puño del aire indómito"]);
    const puno = {
      de: "Uno",
      con: "Puño del aire indómito",
      contra: ["Ogro"],
      salvacion: "fue",
      dados: "3d10",
      tipo: "contundente",
    };
    expect((await usar(campania, "hacer_salvar", puno)).texto).toMatch(/Primero Uno gasta el ki/);
    const d = await rasgo("disciplina", { disciplina: "Puño del aire indómito" });
    expect(d.error, d.texto).toBe(false);
    const golpe = await usar(campania, "hacer_salvar", puno, fijo(0));
    expect(golpe.error, golpe.texto).toBe(false);
    await tirarPedida(yo, codigo, fijo(0));
    expect((await enemigo(campania)).pv_actual).toBe(56);

    // Las fauces: el golpe desarmado es de fuego y ofrece el dado de más.
    await ser("monje", "Camino de los Cuatro Elementos", 6, ["Disciplina: Fauces de la serpiente de fuego"]);
    expect((await rasgo("disciplina", { disciplina: "Fauces de la serpiente de fuego" })).error).toBe(false);
    await usar(campania, "atacar", { atacante: "Uno", objetivo: "Ogro", con: "golpe desarmado" });
    await tirarPedida(yo, codigo, fijo(0.92));
    expect((await pendiente(campania))!.datos).toMatchObject({
      tipoDanio: "fuego",
      extras: expect.arrayContaining([expect.objectContaining({ id: "fauces" })]),
    });
    await db()`delete from tirada where campania_id = ${campania}`;

    // La Luna: elemental desde el 10 con dos usos, y se cura con un espacio.
    await ser("druida", "Círculo de la Luna", 10);
    const forma = await rasgo("forma_salvaje", { bestia: "Elemental de fuego" });
    expect(forma.error, forma.texto).toBe(false);
    await db()`update personaje set efectos = jsonb_set(efectos - 'este_turno', '{forma,pv}', '50')
      where campania_id = ${campania} and nombre = 'Uno'`;
    const cura = await rasgo("curar_forma", { nivel: 2 });
    expect(cura.error, cura.texto).toBe(false);
    await tirarPedida(yo, codigo, fijo(0));
    expect((await pj(campania, "Uno")).efectos.forma.pv).toBe(52);
  });

  it("Conocimiento de las edades y Bendición del tramposo cambian las tiradas de la ficha", async () => {
    const { codigo, campania } = await sala(ficha("Sabia", "clérigo", 2), "Dominio del Conocimiento");
    const arcanos = async () =>
      (await tirarDesdeHoja(yo, codigo, { tipo: "habilidad", habilidad: "arcanos" }, fijo(0.5))).bono;
    const antes = await arcanos();
    expect(
      (
        await usar(campania, "usar_rasgo", {
          personaje: "Sabia",
          rasgo: "conocimiento_de_las_edades",
          habilidad: "arcanos",
        })
      ).error,
    ).toBe(false);
    expect(await arcanos()).toBe(antes + 2);
  });

  it("dormir: el adivino tira sus dados de Portento y se van los efectos de la pelea", async () => {
    const { campania } = await sala(ficha("Vidente", "mago", 14), "Escuela de Adivinación");
    await db()`update personaje set efectos = '{"ca_extra": 3, "saber": "habilidad:arcanos"}' where campania_id = ${campania}`;
    const r = await usar(campania, "descanso_largo", {});
    expect(r.error, r.texto).toBe(false);
    const { efectos } = await pj(campania, "Vidente");
    expect(Object.keys(efectos)).toEqual(["portento"]);
    expect(efectos.portento).toHaveLength(3);
  });
});
