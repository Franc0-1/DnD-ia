// Contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea, como en CI.
import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearSala, gestionarCampania, guardarPerfil, unirseASala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { guardarPersonaje, type Borrador } from "@/modulos/personajes";
import { crearRng } from "@/modulos/reglas";
import { pvAproximado, verCombate } from "./combate";
import {
  deshacerMovimiento,
  expulsarJugador,
  moverMiFicha,
  proponerVotacion,
  tirarPedida,
  verMesa,
  votar,
} from "./index";
import { ejecutarYEmpezar } from "./iniciativa-de-prueba";

describe("vida aproximada de los enemigos", () => {
  it("ileso, herido, muy herido y caído", () => {
    expect([pvAproximado(7, 7), pvAproximado(4, 7), pvAproximado(3, 7), pvAproximado(0, 7)]).toEqual([
      "ileso",
      "herido",
      "muy herido",
      "caído",
    ]);
  });
});

const ficha = (nombre: string, pv = 12): Borrador => ({
  nombre,
  raza: "Humano",
  clase: "guerrero",
  nivel: 1,
  xp: 0,
  trasfondo: "",
  alineamiento: "",
  atributos: { fue: 16, des: 12, con: 14, intel: 10, sab: 10, car: 10 },
  pvMax: pv,
  pvActual: pv,
  pvTemp: 0,
  ca: 16,
  velocidad: 30,
  competencias: [],
  rasgos: [],
  equipo: [],
  ataques: ["Espada larga: +5, 1d8+3 cortante", "Arco corto: +5, 1d8+3 perforante"],
  conjuros: [],
  monedas: { cobre: 0, plata: 0, electro: 0, oro: 0, platino: 0 },
  historia: "",
  inspiracion: false,
});

const NOMBRES = ["Ana", "Beto", "Caro", "Dani", "Eli", "Fede"];

describe.skipIf(!process.env.DATABASE_URL)("combate (base real)", () => {
  const jugadores = NOMBRES.map(() => crypto.randomUUID());
  const solo = crypto.randomUUID();
  const salas: string[] = [];
  let n = 0;
  const herramienta = async (campania: string, name: string, input: unknown, rng = crearRng(n)) => {
    const r = await ejecutarYEmpezar(
      campania,
      { type: "tool_use", id: `toolu_c${n++}`, name, input } as Anthropic.ToolUseBlock,
      rng,
    );
    return {
      error: r.is_error === true,
      datos: JSON.parse(r.is_error ? "{}" : (r.content as string)),
      texto: r.content,
    };
  };
  const campaniaDe = async (codigo: string) =>
    (await db()`select id from campania where codigo_sala = ${codigo}`)[0]!.id as string;

  beforeAll(async () => {
    for (const [i, id] of jugadores.entries()) await guardarPerfil(id, NOMBRES[i]!);
    await guardarPerfil(solo, "Solo");
  });

  afterAll(async () => {
    for (const codigo of salas) await db()`delete from campania where codigo_sala = ${codigo}`;
    await db()`delete from perfil where id = any(${[...jugadores, solo]}::uuid[])`;
    await db().end();
    delete (globalThis as { sqlDndIa?: unknown }).sqlDndIa;
  });

  it("6 personajes contra 4 goblins: se pelea por turnos y termina solo, con XP", async () => {
    const codigo = await crearSala({ perfilId: jugadores[0]!, nombre: "Goblins", modoMuerte: "suave" });
    salas.push(codigo);
    for (const [i, id] of jugadores.entries()) {
      if (i > 0) await unirseASala(id, codigo);
      await guardarPersonaje(id, codigo, ficha(NOMBRES[i]!));
    }
    const campania = await campaniaDe(codigo);
    const rng = crearRng(42);

    const inicio = await herramienta(
      campania,
      "iniciar_combate",
      { enemigos: [{ monstruo: "goblins", cantidad: 4 }] },
      rng,
    );
    expect(inicio.error).toBe(false);
    expect(inicio.datos.orden).toHaveLength(10);
    expect(NOMBRES).toContain(inicio.datos.turno_de);
    expect(
      (await herramienta(campania, "iniciar_combate", { enemigos: [{ monstruo: "lobo" }] })).texto,
    ).toMatch(/Ya hay un combate/);

    // Lo que haría el DM: el que tiene el turno se acerca al primer goblin en pie y, si llega, lo ataca;
    // su jugador tira el ataque (y el daño si pega), y el DM pasa el turno.
    const pendiente = async () =>
      (await db()`select tipo from tirada where campania_id = ${campania} and estado = 'pendiente'`)[0]?.tipo;
    let estado = inicio.datos;
    let ganaron = false;
    for (let vuelta = 0; !estado.fin && vuelta < 100; vuelta++) {
      const combate = (await verCombate(campania))!;
      expect(combate.turnoDe).toBe(estado.turno_de);
      // Según a quién le toque el azar, alguno cae: en su turno tira su salvación de muerte.
      if ((await pendiente()) === "muerte") {
        await tirarPedida(jugadores[NOMBRES.indexOf(estado.turno_de)]!, codigo, rng);
        estado = (await herramienta(campania, "pasar_turno", {}, rng)).datos;
        continue;
      }
      const objetivo = combate.participantes.find((p) => p.enemigo && p.pv > 0)!;
      const paso = await herramienta(
        campania,
        "mover",
        { quien: estado.turno_de, hacia: objetivo.nombre },
        rng,
      );
      if (paso.error) expect(paso.texto).toMatch(/ya está al lado/);
      const golpe = await herramienta(
        campania,
        "atacar",
        { atacante: estado.turno_de, objetivo: objetivo.nombre, bono: 5, dados: "1d8+3", tipo: "cortante" },
        rng,
      );
      if (golpe.error) {
        // No llegó (este turno solo se acercó), o cayó por un ataque de oportunidad al irse de otro goblin.
        expect(golpe.texto).toMatch(
          /está a \d+ pies de .* y ese ataque llega a 5|no está en condiciones de atacar/,
        );
      } else {
        expect(golpe.datos).toMatchObject({
          pendiente: true,
          tirada: `ataque a ${objetivo.nombre} con Espada larga (d20+5)`,
        });
        const jugador = jugadores[NOMBRES.indexOf(estado.turno_de)]!;
        expect(await tirarPedida(jugador, codigo, rng)).not.toHaveProperty("aviso");
        if ((await pendiente()) === "danio") await tirarPedida(jugador, codigo, rng);
        expect(await pendiente()).toBeUndefined();
        if (!(await verCombate(campania))) {
          ganaron = true;
          break;
        }
      }
      const fin = await herramienta(campania, "pasar_turno", {}, rng);
      expect(fin.error).toBe(false);
      estado = fin.datos;
    }

    expect(ganaron).toBe(true);
    const [ultimo] = await db()`select datos from evento where campania_id = ${campania} and tipo = 'tiro'
      order by created_at desc limit 1`;
    expect(ultimo!.datos.texto).toMatch(/· cae · ¡Ganaron el combate! 33 XP cada uno$/);
    expect(await verCombate(campania)).toBeNull();
    const xp = await db()`select xp from personaje where campania_id = ${campania} and estado <> 'muerto'`;
    expect(xp.every((p) => p.xp === 33)).toBe(true);
  }, 15_000); // con la suite entera corriendo, a veces pasa de 5 s

  it("el mismo monstruo pedido en partes se numera seguido: no quedan dos con el mismo nombre", async () => {
    const codigo = await crearSala({ perfilId: solo, nombre: "Nombres", modoMuerte: "suave" });
    salas.push(codigo);
    await guardarPersonaje(solo, codigo, ficha("Solo", 200));
    const campania = await campaniaDe(codigo);
    await herramienta(campania, "iniciar_combate", {
      enemigos: [{ monstruo: "goblin" }, { monstruo: "lobo" }, { monstruo: "goblin", cantidad: 2 }],
    });
    const nombres = (await verCombate(campania))!.participantes.map((p) => p.nombre);
    expect(nombres.filter((n) => n !== "Solo").sort()).toEqual(["Goblin 1", "Goblin 2", "Goblin 3", "Lobo"]);
  });

  it("en la grilla: cada uno se mueve en su turno hasta su velocidad y el cuerpo a cuerpo llega a 5 pies", async () => {
    const codigo = await crearSala({ perfilId: solo, nombre: "Grilla", modoMuerte: "suave" });
    salas.push(codigo);
    await guardarPersonaje(solo, codigo, ficha("Solo", 200));
    const campania = await campaniaDe(codigo);
    const inicio = await herramienta(campania, "iniciar_combate", { enemigos: [{ monstruo: "goblin" }] });
    // Arrancan a 40 pies, uno de cada lado.
    const al = (await verCombate(campania))!.participantes;
    expect(al.map((p) => [p.nombre, p.pos])).toEqual(
      expect.arrayContaining([
        ["Solo", { x: 1, y: 3 }],
        ["Goblin", inicio.datos.acciones_enemigos ? { x: 3, y: 3 } : { x: 9, y: 3 }],
      ]),
    );
    // Desde acá, posiciones fijas y turno de Solo: el goblin en L4, Solo en B4 (a 50 pies).
    const [co] =
      await db()`select id, orden from combate where campania_id = ${campania} and estado = 'activo'`;
    await db()`update participante set pos_x = case when personaje_id is null then 11 else 1 end, pos_y = 3,
      movido = 0 where combate_id = ${co!.id}`;
    const soloId = (
      await db()`select id from participante where combate_id = ${co!.id} and personaje_id is not null`
    )[0]!.id;
    await db()`update combate set turno_idx = ${co!.orden.indexOf(soloId)} where id = ${co!.id}`;

    const mesa = (await verMesa(solo, codigo))!;
    expect(mesa.combate).toMatchObject({ miTurno: true, restantes: 30, ancho: 12, alto: 8 });
    await expect(moverMiFicha(solo, codigo, { x: 8, y: 3 })).rejects.toThrow(
      "I4 queda a 35 pies y le quedan 30 de movimiento en este turno.",
    );
    await expect(moverMiFicha(solo, codigo, { x: 11, y: 3 })).rejects.toThrow(/ocupada/);
    await moverMiFicha(solo, codigo, { x: 3, y: 3 });
    expect((await verMesa(solo, codigo))!.combate!.restantes).toBe(20);
    expect((await verMesa(solo, codigo))!.tiradas[0]!.texto).toBe("Solo se movió a D4 (10 pies)");
    // Deshacer: vuelve adonde empezó el turno (B4) con todos sus pies, aunque se haya movido en dos pasos.
    await moverMiFicha(solo, codigo, { x: 4, y: 3 });
    expect((await verMesa(solo, codigo))!.combate).toMatchObject({
      restantes: 15,
      movido: 15,
      deshacible: true,
    });
    await deshacerMovimiento(solo, codigo);
    const deshecho = (await verMesa(solo, codigo))!;
    expect(deshecho.combate).toMatchObject({ restantes: 30, movido: 0, deshacible: false });
    expect(deshecho.combate!.participantes.find((p) => p.nombre === "Solo")!.pos).toEqual({ x: 1, y: 3 });
    expect(deshecho.tiradas[0]!.texto).toBe("Solo volvió a B4 (deshizo su movimiento)");
    await expect(deshacerMovimiento(solo, codigo)).rejects.toThrow(/Todavía no te moviste/);
    await moverMiFicha(solo, codigo, { x: 3, y: 3 });
    expect(
      (
        await herramienta(campania, "atacar", {
          atacante: "Solo",
          objetivo: "Goblin",
          bono: 5,
          dados: "1d8+3",
        })
      ).texto,
    ).toMatch(/Goblin está a 40 pies de Solo \(en L4\) y ese ataque llega a 5/);
    expect((await herramienta(campania, "mover", { quien: "Goblin", hacia: "Solo" })).texto).toMatch(
      /turno de Solo/,
    );

    // El goblin no llega (30 pies de 40): se acerca y le tira con el arco.
    const paso = await herramienta(campania, "pasar_turno", {});
    expect(paso.datos.acciones_enemigos).toMatchObject([{ atacante: "Goblin", con: "Arco corto" }]);
    expect((await verCombate(campania))!.participantes.find((p) => p.enemigo)!.pos).toEqual({ x: 5, y: 3 });
    await expect(moverMiFicha(solo, codigo, { x: 2, y: 3 })).resolves.toBe(campania);

    // De nuevo el turno de Solo, con todo su movimiento: el DM lo acerca y ahora el ataque llega.
    await db()`update participante set pos_x = 3 where id = ${soloId}`;
    const mover = await herramienta(campania, "mover", { quien: "Solo", hacia: "Goblin" });
    expect(mover.datos).toMatchObject({ a: "E4", pies: 5, cuerpo_a_cuerpo_con: ["Goblin"] });
    const golpe = await herramienta(campania, "atacar", {
      atacante: "Solo",
      objetivo: "Goblin",
      bono: 5,
      dados: "1d8+3",
    });
    expect(golpe.datos).toMatchObject({ pendiente: true });
    // El de otro no mueve tu ficha.
    await expect(moverMiFicha(jugadores[0]!, codigo, { x: 0, y: 0 })).rejects.toThrow(/personaje/);
  });

  it("con mapa: las paredes cortan el paso y la vista, y la niebla esconde lo que no exploraron", async () => {
    const codigo = await crearSala({ perfilId: solo, nombre: "Cueva", modoMuerte: "suave" });
    salas.push(codigo);
    await guardarPersonaje(solo, codigo, ficha("Solo"));
    const campania = await campaniaDe(codigo);
    await herramienta(campania, "iniciar_combate", {
      enemigos: [{ monstruo: "goblin" }],
      mapa: "cueva",
      luz: "brillante",
    });
    const [co] = await db()`select id, orden, mapa, explorado from combate
      where campania_id = ${campania} and estado = 'activo'`;
    expect(co!.mapa.tipo).toBe("cueva");
    expect(co!.explorado).toMatch(/^[01]+$/);
    for (const p of await db()`select pos_x, pos_y from participante where combate_id = ${co!.id}`)
      expect(co!.mapa.filas[p.pos_y][p.pos_x]).not.toBe("#");

    // Desde acá, un mapa fijo: una pared en la columna C que solo deja pasar por la fila 5. Solo en A1, el goblin en E1.
    const filas = ["..#..", "..#..", "..#..", "..#..", "....."];
    await db()`update combate set mapa = ${db().json({ tipo: "mazmorra", filas })}, explorado = null
      where id = ${co!.id}`;
    await db()`update participante set pos_x = case when personaje_id is null then 4 else 0 end, pos_y = 0,
      movido = 0 where combate_id = ${co!.id}`;
    const soloId = (
      await db()`select id from participante where combate_id = ${co!.id} and personaje_id is not null`
    )[0]!.id;
    await db()`update combate set turno_idx = ${co!.orden.indexOf(soloId)} where id = ${co!.id}`;

    let mesa = (await verMesa(solo, codigo))!.combate!;
    expect(mesa.mapa.filas[0]).toBe("..#??");
    expect(mesa.mapa.vista[0]).toBe("11100");
    expect(mesa.participantes.find((p) => p.nombre === "Goblin")!.pos).toBeNull();
    expect(
      (
        await herramienta(campania, "atacar", {
          atacante: "Solo",
          objetivo: "Goblin",
          con: "Arco corto",
        })
      ).texto,
    ).toMatch(/Solo no ve a Goblin: hay una pared en medio/);
    await expect(moverMiFicha(solo, codigo, { x: 2, y: 1 })).rejects.toThrow(
      "En C2 hay una pared: no se puede pisar.",
    );
    // D1 queda a 15 pies en línea recta, pero rodeando la pared son 40.
    await expect(moverMiFicha(solo, codigo, { x: 3, y: 0 })).rejects.toThrow(/D1 queda a 40 pies/);
    await moverMiFicha(solo, codigo, { x: 3, y: 4 });

    // Desde D5 ve al goblin y lo explorado queda guardado.
    mesa = (await verMesa(solo, codigo))!.combate!;
    expect(mesa.participantes.find((p) => p.nombre === "Goblin")!.pos).toEqual({ x: 4, y: 0 });
    expect(mesa.mapa.filas[0]!.slice(3)).toBe("..");
    const [guardado] = await db()`select explorado from combate where id = ${co!.id}`;
    expect(guardado!.explorado[4]).toBe("1");
    const ve = await herramienta(campania, "atacar", {
      atacante: "Solo",
      objetivo: "Goblin",
      con: "arco corto",
    });
    expect(ve.datos).toMatchObject({ pendiente: true });
  });

  it("un jefe tiene el doble de vida y a la mitad pasa a su segunda fase: ataca dos veces por turno", async () => {
    const codigo = await crearSala({ perfilId: solo, nombre: "Jefe", modoMuerte: "suave" });
    salas.push(codigo);
    await guardarPersonaje(solo, codigo, ficha("Solo", 80));
    const campania = await campaniaDe(codigo);
    const dos = {
      enemigos: [
        { monstruo: "ogro", jefe: true },
        { monstruo: "goblin", jefe: true },
      ],
    };
    expect((await herramienta(campania, "iniciar_combate", dos)).texto).toMatch(/un solo jefe/);
    await herramienta(campania, "iniciar_combate", { enemigos: [{ monstruo: "ogro", jefe: true }] });
    const [co] =
      await db()`select id, orden from combate where campania_id = ${campania} and estado = 'activo'`;
    const [ogro] = await db()`select pa.id, pa.pv_max, pa.es_jefe, m.datos from participante pa
      join monstruo m on m.id = pa.monstruo_id where pa.combate_id = ${co!.id}`;
    expect(ogro).toMatchObject({ es_jefe: true, pv_max: ogro!.datos.pv * 2 });

    // Solo al lado del ogro y con el turno; al ogro le falta un golpe para quedar a la mitad.
    await db()`update participante set pos_x = case when personaje_id is null then 2 else 1 end, pos_y = 3, movido = 0,
      pv_actual = case when personaje_id is null then ${ogro!.pv_max / 2 + 1}::int end where combate_id = ${co!.id}`;
    const soloId = (
      await db()`select id from participante where combate_id = ${co!.id} and personaje_id is not null`
    )[0]!.id;
    await db()`update combate set turno_idx = ${co!.orden.indexOf(soloId)} where id = ${co!.id}`;
    await herramienta(campania, "atacar", { atacante: "Solo", objetivo: "Ogro", bono: 5, dados: "1d8+3" });
    const veinte = () => 0.999;
    await tirarPedida(solo, codigo, veinte); // pega con 20: crítico
    await tirarPedida(solo, codigo, veinte); // daño
    const mesa = (await verMesa(solo, codigo))!;
    expect(mesa.tiradas[0]!.texto).toMatch(
      /· ¡Ogro entra en su segunda fase: se enfurece y ataca dos veces por turno!/,
    );
    expect(mesa.combate!.participantes.find((p) => p.nombre === "Ogro")).toMatchObject({
      jefe: true,
      fase: 2,
    });

    const turno = await herramienta(campania, "pasar_turno", {});
    const golpes = turno.datos.acciones_enemigos.filter((a: { atacante?: string }) => a.atacante === "Ogro");
    expect(golpes).toHaveLength(2);
  });

  it.each([
    [
      "refuerzos",
      { monstruo: "ogro", jefe: true, fase2: "refuerzos", refuerzos: { monstruo: "lobo", cantidad: 2 } },
    ],
    ["aguante", { monstruo: "ogro", jefe: true, fase2: "aguante" }],
  ])("la segunda fase de un jefe puede ser %s", async (tipo, enemigo) => {
    const codigo = await crearSala({ perfilId: solo, nombre: `Jefe ${tipo}`, modoMuerte: "suave" });
    salas.push(codigo);
    await guardarPersonaje(solo, codigo, ficha("Solo", 80));
    const campania = await campaniaDe(codigo);
    const sinRefuerzos = { enemigos: [{ ...enemigo, refuerzos: undefined }] };
    if (tipo === "refuerzos")
      expect((await herramienta(campania, "iniciar_combate", sinRefuerzos)).texto).toMatch(/pasá refuerzos/);
    await herramienta(campania, "iniciar_combate", { enemigos: [enemigo] });
    const [co] =
      await db()`select id, orden from combate where campania_id = ${campania} and estado = 'activo'`;
    const [ogro] =
      await db()`select id, pv_max, ca from participante where combate_id = ${co!.id} and es_jefe`;
    await db()`update participante set pos_x = case when personaje_id is null then 2 else 1 end, pos_y = 3, movido = 0,
      pv_actual = case when personaje_id is null then ${ogro!.pv_max / 2 + 1}::int end where combate_id = ${co!.id}`;
    const soloId = (
      await db()`select id from participante where combate_id = ${co!.id} and personaje_id is not null`
    )[0]!.id;
    await db()`update combate set turno_idx = ${co!.orden.indexOf(soloId)} where id = ${co!.id}`;
    await herramienta(campania, "atacar", { atacante: "Solo", objetivo: "Ogro", bono: 5, dados: "1d8+3" });
    await tirarPedida(solo, codigo, () => 0.999);
    await tirarPedida(solo, codigo, () => 0.999);
    const mesa = (await verMesa(solo, codigo))!;
    const vista = (await verCombate(campania))!;
    if (tipo === "refuerzos") {
      expect(mesa.tiradas[0]!.texto).toMatch(/llama refuerzos y llegan Lobo 1, Lobo 2/);
      // Juegan justo después del jefe, cerca de él, y el turno sigue siendo de Solo.
      const nombres = vista.participantes.map((p) => p.nombre);
      expect(nombres.slice(nombres.indexOf("Ogro") + 1, nombres.indexOf("Ogro") + 3)).toEqual([
        "Lobo 1",
        "Lobo 2",
      ]);
      expect(vista.turnoDe).toBe("Solo");
      for (const lobo of vista.participantes.filter((p) => p.nombre.startsWith("Lobo")))
        expect(lobo.pos).not.toBeNull();
    } else {
      expect(mesa.tiradas[0]!.texto).toMatch(/recupera el aliento \(se cura \d+ PV\) y se cubre mejor/);
      const [despues] = await db()`select pv_actual, ca from participante where id = ${ogro!.id}`;
      expect(despues!.ca).toBe(ogro!.ca + 2);
      expect(despues!.pv_actual).toBeGreaterThan(ogro!.pv_max / 2 + 1 - 30);
      // Con aguante no ataca dos veces.
      const turno = await herramienta(campania, "pasar_turno", {});
      const golpes = turno.datos.acciones_enemigos.filter(
        (a: { atacante?: string }) => a.atacante === "Ogro",
      );
      expect(golpes).toHaveLength(1);
    }
  });

  it("si una trampa deja en el piso al último personaje en pie, el combate termina", async () => {
    const codigo = await crearSala({ perfilId: solo, nombre: "Trampa en combate", modoMuerte: "suave" });
    salas.push(codigo);
    await guardarPersonaje(solo, codigo, ficha("Solo", 3));
    const campania = await campaniaDe(codigo);
    // Un zombi: no llega ni dispara antes de la trampa.
    await herramienta(campania, "iniciar_combate", { enemigos: [{ monstruo: "zombi" }] });
    await herramienta(campania, "poner_trampa", { peligro: "mortal", tipo: "Foso oculto" });
    await herramienta(campania, "disparar_trampa", { trampa: "Foso oculto", personajes: ["Solo"] });
    await tirarPedida(solo, codigo, () => 0.001);
    expect((await verMesa(solo, codigo))!.tiradas[0]!.texto).toMatch(
      /queda inconsciente · cayeron todos los personajes$/,
    );
    expect(await verCombate(campania)).toBeNull();
  });

  it("los jugadores ven el orden y si un enemigo está herido, sin sus PV", async () => {
    const codigo = await crearSala({ perfilId: solo, nombre: "Uno contra uno", modoMuerte: "suave" });
    salas.push(codigo);
    await guardarPersonaje(solo, codigo, ficha("Solo"));
    const campania = await campaniaDe(codigo);

    expect(
      (await herramienta(campania, "iniciar_combate", { enemigos: [{ monstruo: "dragón" }] })).texto,
    ).toMatch(/no está en el catálogo.*Ogro/);
    await herramienta(campania, "iniciar_combate", { enemigos: [{ monstruo: "Goblin" }] });
    const mesa = (await verMesa(solo, codigo))!;
    expect(mesa.combate!.participantes.find((p) => p.enemigo)).toMatchObject({
      nombre: "Goblin",
      pv: null,
      estado: "ileso",
    });
    expect(mesa.combate!.participantes.find((p) => !p.enemigo)).toMatchObject({
      nombre: "Solo",
      pv: "12/12",
    });

    // Si el personaje solo pasa, el goblin termina tumbándolo: con todos los personajes caídos es derrota.
    let fin = null;
    for (let vuelta = 0; !fin && vuelta < 50; vuelta++) {
      fin = (await herramienta(campania, "pasar_turno", {})).datos.fin;
    }
    expect(fin).toEqual({ resultado: "derrota" });
    const [p] = await db()`select estado from personaje where campania_id = ${campania}`;
    expect(p!.estado).toBe("inconsciente");
  });

  it("quien creó la sala saca a un jugador en su turno y con una votación esperándolo: la mesa sigue", async () => {
    const [ana, beto, caro] = jugadores as [string, string, string];
    const codigo = await crearSala({ perfilId: ana, nombre: "Se fue Beto", modoMuerte: "suave" });
    salas.push(codigo);
    for (const id of [beto, caro]) await unirseASala(id, codigo);
    for (const [i, id] of [ana, beto, caro].entries()) await guardarPersonaje(id, codigo, ficha(NOMBRES[i]!));
    const campania = await campaniaDe(codigo);
    await herramienta(campania, "iniciar_combate", { enemigos: [{ monstruo: "Goblin" }] });
    // Le toca a Beto.
    const [pb] = await db()`select pa.id from participante pa join personaje p on p.id = pa.personaje_id
      where p.nombre = 'Beto' and p.campania_id = ${campania}`;
    const [co] = await db()`update combate set turno_idx = array_position(orden, ${pb!.id}::uuid) - 1
      where campania_id = ${campania} returning orden, turno_idx`;
    const siguiente = co!.orden[(co!.turno_idx + 1) % co!.orden.length];
    await proponerVotacion(ana, codigo, "¿Seguimos?", ["Sí", "No"]);
    await votar(ana, codigo, 0);
    await votar(caro, codigo, 0);

    await expect(expulsarJugador(caro, codigo, beto)).rejects.toThrow(/Solo quien creó/);
    await expect(expulsarJugador(ana, codigo, ana)).rejects.toThrow(/vos/);
    expect(await expulsarJugador(ana, codigo, beto)).toEqual({ campaniaId: campania, despertarDm: true });
    await expect(expulsarJugador(ana, codigo, beto)).rejects.toThrow(/ya no está/);

    expect(
      await db()`select 1 from personaje where perfil_id = ${beto} and campania_id = ${campania}`,
    ).toHaveLength(0);
    const [despues] =
      await db()`select orden, turno_idx from combate where campania_id = ${campania} and estado = 'activo'`;
    expect(despues!.orden).toHaveLength(co!.orden.length - 1);
    expect(despues!.orden[despues!.turno_idx]).toBe(siguiente);
    expect((await verMesa(ana, codigo))!.combate!.participantes.map((p) => p.nombre)).not.toContain("Beto");
    expect(await verMesa(beto, codigo)).toBeNull();
    const avisos =
      await db()`select contenido from mensaje where campania_id = ${campania} and autor_tipo = 'sistema'
      and turno_id is null order by created_at`;
    // Se guardan en la misma transacción (mismo created_at): el orden entre los dos no está definido.
    expect(avisos).toHaveLength(2);
    expect(avisos.map((a) => a.contenido)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^Beto \(Beto\) dejó la partida/),
        expect.stringMatching(/Votación «¿Seguimos\?»: ganó «Sí» con 2 de 2/),
      ]),
    );

    // Cerrada: el que se fue no vuelve a entrar, los que ya estaban sí.
    await gestionarCampania(ana, codigo, "cerrar");
    await expect(unirseASala(beto, codigo)).rejects.toThrow(/cerrada/);
    await unirseASala(caro, codigo);
    await gestionarCampania(ana, codigo, "abrir");
    await unirseASala(beto, codigo);
  });
  it("condiciones: un enemigo aturdido pierde el turno y un personaje envenenado ataca con desventaja", async () => {
    const codigo = await crearSala({ perfilId: solo, nombre: "Condiciones", modoMuerte: "suave" });
    salas.push(codigo);
    await guardarPersonaje(solo, codigo, ficha("Solo"));
    const campania = await campaniaDe(codigo);
    await herramienta(campania, "iniciar_combate", { enemigos: [{ monstruo: "Goblin" }] });
    await db()`update participante set pos_x = 1, pos_y = 1 where nombre = 'Goblin'
      and combate_id = (select id from combate where campania_id = ${campania})`;
    await db()`update participante set pos_x = 2, pos_y = 1 where nombre = 'Solo'
      and combate_id = (select id from combate where campania_id = ${campania})`;

    expect(
      (await herramienta(campania, "condicion", { quien: "goblin", condicion: "aturdido" })).datos,
    ).toEqual({
      quien: "Goblin",
      condiciones: ["aturdido"],
    });
    await herramienta(campania, "condicion", { quien: "Solo", condicion: "envenenado" });
    expect((await herramienta(campania, "condicion", { quien: "Nadie", condicion: "cegado" })).error).toBe(
      true,
    );
    const vista = (await verMesa(solo, codigo))!.combate!;
    expect(vista.participantes.map((p) => [p.nombre, p.condiciones])).toEqual(
      expect.arrayContaining([
        ["Goblin", ["aturdido"]],
        ["Solo", ["envenenado"]],
      ]),
    );

    // Pasan rondas y el goblin aturdido no ataca nunca.
    for (let i = 0; i < 3; i++) {
      const r = (await herramienta(campania, "pasar_turno", {})).datos;
      expect(JSON.stringify(r)).not.toMatch(/"impacta"/);
    }
    // Contra alguien aturdido tendría ventaja y se anularían: se le pasa antes.
    await herramienta(campania, "condicion", { quien: "Goblin", condicion: "aturdido", poner: false });
    const ataque = await herramienta(campania, "atacar", {
      atacante: "Solo",
      objetivo: "Goblin",
      bono: 5,
      dados: "1d8+3",
    });
    expect(ataque.datos.tirada).toMatch(/con desventaja/);

    await herramienta(campania, "condicion", { quien: "Solo", condicion: "envenenado", poner: false });
    const [pj] = await db()`select condiciones from personaje where campania_id = ${campania}`;
    expect(pj!.condiciones).toEqual([]);
  });

  it("descansos: el corto pide el dado de golpe, el largo devuelve todo y no se descansa en combate", async () => {
    const codigo = await crearSala({ perfilId: solo, nombre: "Descansos", modoMuerte: "suave" });
    salas.push(codigo);
    await guardarPersonaje(solo, codigo, ficha("Solo"));
    const campania = await campaniaDe(codigo);
    await db()`update personaje set pv_actual = 2, condiciones = '{derribado}', espacios_conjuro = ${db().json({ 1: { max: 2, usados: 2 } })}
      where campania_id = ${campania}`;

    const corto = (await herramienta(campania, "descanso_corto", {})).datos;
    expect(corto.tiran_dado_de_golpe).toEqual(["Solo"]);
    expect((await verMesa(solo, codigo))!.pendientes[0]).toMatchObject({
      texto: "dado de golpe (d10+2)",
      conInspiracion: false,
    });
    expect(await tirarPedida(solo, codigo, crearRng(1))).toMatchObject({ avisarDm: false });
    const [tras] =
      await db()`select pv_actual, dados_golpe_usados from personaje where campania_id = ${campania}`;
    expect(tras!.pv_actual).toBeGreaterThanOrEqual(5);
    expect(tras!.dados_golpe_usados).toBe(1);
    expect((await herramienta(campania, "descanso_corto", {})).datos.no_tiran).toEqual([
      expect.stringMatching(/no le quedan dados de golpe|no está herido/),
    ]);

    // El brujo recupera sus espacios con el corto.
    await db()`update personaje set clase = 'brujo' where campania_id = ${campania}`;
    expect((await herramienta(campania, "descanso_corto", {})).datos.recuperan_espacios_de_conjuro).toEqual([
      "Solo",
    ]);
    const [brujo] = await db()`select espacios_conjuro from personaje where campania_id = ${campania}`;
    expect(brujo!.espacios_conjuro).toMatchObject({ 1: { usados: 0 } });
    await db()`update personaje set clase = 'guerrero', espacios_conjuro = ${db().json({ 1: { max: 2, usados: 2 } })}
      where campania_id = ${campania}`;

    await herramienta(campania, "descanso_largo", {});
    const [p] = await db()`select pv_actual, dados_golpe_usados, condiciones, espacios_conjuro from personaje
      where campania_id = ${campania}`;
    expect(p).toMatchObject({
      pv_actual: 12,
      dados_golpe_usados: 0,
      condiciones: [],
      espacios_conjuro: { 1: { max: 2, usados: 0 } },
    });

    await herramienta(campania, "iniciar_combate", { enemigos: [{ monstruo: "Goblin" }] });
    expect((await herramienta(campania, "descanso_largo", {})).texto).toMatch(/pleno combate/);
  });

  it("huellas: la ficha deja marcado el camino de su turno y deshacer lo borra", async () => {
    const codigo = await crearSala({ perfilId: solo, nombre: "Huellas", modoMuerte: "suave" });
    salas.push(codigo);
    await guardarPersonaje(solo, codigo, ficha("Solo"));
    const campania = await campaniaDe(codigo);
    await herramienta(campania, "iniciar_combate", { enemigos: [{ monstruo: "Goblin" }] });
    // Le toca a Solo, en un llano, lejos del goblin.
    const [co] = await db()`select id, orden from combate where campania_id = ${campania}`;
    await db()`update combate set mapa = null, turno_idx = (select array_position(orden, pa.id) - 1 from participante pa
      where pa.combate_id = ${co!.id} and pa.personaje_id is not null) where id = ${co!.id}`;
    await db()`update participante set pos_x = case when personaje_id is null then 11 else 0 end,
      pos_y = case when personaje_id is null then 7 else 0 end where combate_id = ${co!.id}`;

    await moverMiFicha(solo, codigo, { x: 2, y: 0 });
    await moverMiFicha(solo, codigo, { x: 2, y: 2 });
    const yo = () => verMesa(solo, codigo).then((m) => m!.combate!.participantes.find((p) => !p.enemigo)!);
    expect((await yo()).huella).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 1 },
    ]);
    await deshacerMovimiento(solo, codigo);
    expect((await yo()).huella).toEqual([]);

    // Derribado: pararse cuesta la mitad de los 30 pies, y deshacer lo deja otra vez en el piso.
    await herramienta(campania, "condicion", { quien: "Solo", condicion: "derribado" });
    expect((await verMesa(solo, codigo))!.combate!.restantes).toBe(15);
    await expect(moverMiFicha(solo, codigo, { x: 4, y: 0 })).rejects.toThrow(/quedan 15/);
    await moverMiFicha(solo, codigo, { x: 3, y: 0 });
    expect(await yo()).toMatchObject({ condiciones: [], pos: { x: 3, y: 0 } });
    expect((await verMesa(solo, codigo))!.combate!.restantes).toBe(0);
    await deshacerMovimiento(solo, codigo);
    expect(await yo()).toMatchObject({ condiciones: ["derribado"], pos: { x: 0, y: 0 } });
  });
  it("conjuros: gastan espacios, el truco y el ritual no, y el daño pone a prueba la concentración", async () => {
    const codigo = await crearSala({ perfilId: solo, nombre: "Magia", modoMuerte: "suave" });
    salas.push(codigo);
    await guardarPersonaje(solo, codigo, {
      ...ficha("Solo"),
      clase: "mago",
      nivel: 3,
      conjuros: [
        "Mano de mago (truco)",
        "Proyectil mágico",
        "Nube brumosa",
        "Detectar magia",
        "Contorno borroso",
      ],
    });
    const campania = await campaniaDe(codigo);
    const lanzar = (input: object) =>
      herramienta(campania, "lanzar_conjuro", { personaje: "Solo", ...input });

    // Mago 3: cuatro de nivel 1 y dos de nivel 2.
    expect((await lanzar({ conjuro: "mano de mago" })).datos).toMatchObject({
      le_quedan: ["nivel 1: 4/4", "nivel 2: 2/2"],
    });
    expect((await lanzar({ conjuro: "Detectar magia", ritual: true })).datos).not.toHaveProperty(
      "espacio_gastado",
    );
    expect((await lanzar({ conjuro: "Proyectil mágico", ritual: true })).texto).toMatch(
      /no se puede lanzar como ritual/,
    );
    expect((await lanzar({ conjuro: "Bola de fuego" })).texto).toMatch(/no tiene Bola de fuego en su hoja/);
    expect((await lanzar({ conjuro: "Proyectil mágico", nivel: 2 })).datos).toMatchObject({
      espacio_gastado: 2,
      a_nivel_superior: true,
    });
    expect((await lanzar({ conjuro: "Nube brumosa" })).datos).toMatchObject({
      espacio_gastado: 1,
      concentracion: "Nube brumosa",
    });
    // Otro de concentración suelta el anterior.
    expect((await lanzar({ conjuro: "Contorno borroso" })).datos).toMatchObject({
      espacio_gastado: 2,
      deja_de_concentrarse_en: "Nube brumosa",
    });
    expect((await lanzar({ conjuro: "Contorno borroso" })).texto).toMatch(
      /no tiene espacios libres de nivel 2 o más\. Le quedan: nivel 1: 3\./,
    );
    for (let i = 0; i < 3; i++) await lanzar({ conjuro: "Proyectil mágico" });
    expect((await lanzar({ conjuro: "Proyectil mágico" })).texto).toMatch(/No le queda ninguno/);

    // Recibe 4 de daño: CD 10, y la salvación la tira él desde su panel.
    await herramienta(campania, "aplicar_danio", { personaje: "Solo", dados: "4", tipo: "contundente" });
    expect((await verMesa(solo, codigo))!.pendientes[0]).toMatchObject({
      texto: "concentración en Contorno borroso (d20+2)",
    });
    // rng que saca 1: la pierde y le avisa al DM.
    expect(await tirarPedida(solo, codigo, () => 0)).toMatchObject({ avisarDm: true });
    const [p] =
      await db()`select concentracion, espacios_conjuro from personaje where campania_id = ${campania}`;
    expect(p!.concentracion).toBeNull();

    // El descanso largo devuelve los espacios.
    await herramienta(campania, "descanso_largo", {});
    expect((await lanzar({ conjuro: "Proyectil mágico" })).datos.le_quedan).toEqual([
      "nivel 1: 3/4",
      "nivel 2: 2/2",
    ]);
  });
});
