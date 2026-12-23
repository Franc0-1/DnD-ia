// Contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea, como en CI.
import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearSala, gestionarCampania, guardarPerfil, unirseASala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { guardarPersonaje, verHoja, type Borrador } from "@/modulos/personajes";
import { type Rng } from "@/modulos/reglas";
import { verCombate } from "./combate";
import { tirarPedida, tomarPocion } from "./index";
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
  pvMax: 30,
  pvActual: 30,
  pvTemp: 0,
  ca: 14,
  velocidad: 30,
  competencias: [],
  rasgos: [],
  equipo: [],
  ataques: ["Maza: +5, 1d6+3 contundente", "Garrote: +5, 1d4 contundente"],
  conjuros: ["Rociada de veneno (truco)"],
  monedas: { cobre: 0, plata: 0, electro: 0, oro: 0, platino: 0 },
  historia: "",
  inspiracion: false,
  ...cambios,
});

/** Un dado que siempre saca lo mismo: 0.92 es un 19 en el d20, 0.99 un 20. */
const fijo =
  (x: number): Rng =>
  () =>
    x;

describe.skipIf(!process.env.DATABASE_URL)("condiciones, agotamiento y defensas (base real)", () => {
  const yo = crypto.randomUUID();
  const otra = crypto.randomUUID();
  const salas: string[] = [];
  let n = 0;
  const usar = async (campania: string, name: string, input: unknown, rng: Rng = fijo(0.5)) => {
    const r = await ejecutarYEmpezar(
      campania,
      { type: "tool_use", id: `toolu_c${n++}`, name, input } as Anthropic.ToolUseBlock,
      rng,
    );
    return {
      error: r.is_error === true,
      datos: JSON.parse(r.is_error ? "{}" : (r.content as string)),
      texto: r.content as string,
    };
  };
  /** Una sala con Ana (y Beto, si se pide). */
  const sala = async (
    o: { beto?: boolean; modoMuerte?: "suave" | "reglas"; ana?: Partial<Borrador> } = {},
  ) => {
    const codigo = await crearSala({
      perfilId: yo,
      nombre: "Condiciones",
      modoMuerte: o.modoMuerte ?? "suave",
    });
    salas.push(codigo);
    await guardarPersonaje(yo, codigo, ficha("Ana", o.ana));
    if (o.beto) {
      await unirseASala(otra, codigo);
      await guardarPersonaje(otra, codigo, ficha("Beto"));
    }
    const [c] = await db()`select id from campania where codigo_sala = ${codigo}`;
    return { codigo, campania: c!.id as string };
  };
  const ana = async (campania: string) =>
    (await db()`select * from personaje where campania_id = ${campania} and nombre = 'Ana'`)[0]!;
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
  /** Pone a Ana con el turno en un combate contra ese monstruo, pegados. */
  const pelea = async (campania: string, monstruo: string) => {
    await usar(campania, "iniciar_combate", { enemigos: [{ monstruo }] }, fijo(0.99));
    const [co] = await db()`select id from combate where campania_id = ${campania} and estado = 'activo'`;
    await db()`update participante set pos_x = 1, pos_y = 1 where combate_id = ${co!.id} and personaje_id is not null`;
    await db()`update participante set pos_x = 2, pos_y = 1 where combate_id = ${co!.id} and personaje_id is null`;
    await db()`update combate c set turno_idx = array_position(c.orden,
      (select id from participante where combate_id = c.id and personaje_id is not null)) - 1 where c.id = ${co!.id}`;
  };

  beforeAll(async () => {
    await guardarPerfil(yo, "Yo");
    await guardarPerfil(otra, "Otra");
  });
  afterAll(async () => {
    for (const codigo of salas) await gestionarCampania(yo, codigo, "borrar");
  });

  it("las condiciones cuentan en las tiradas: envenenado con desventaja, paralizado falla sola la de Destreza", async () => {
    const { campania } = await sala();
    await usar(campania, "condicion", { quien: "Ana", condicion: "envenenado" });
    await usar(campania, "pedir_tirada", { personaje: "Ana", tirada: "percepcion", cd: 12 });
    expect((await pendiente(campania))!.datos.modo).toBe("desventaja");
    // Con ventaja del DM se anulan.
    await usar(campania, "pedir_tirada", { personaje: "Ana", tirada: "percepcion", cd: 12, modo: "ventaja" });
    expect((await pendiente(campania))!.datos.modo).toBe("normal");

    await usar(campania, "condicion", { quien: "Ana", condicion: "envenenado", poner: false });
    await usar(campania, "condicion", { quien: "Ana", condicion: "paralizado" });
    const des = await usar(campania, "pedir_tirada", { personaje: "Ana", tirada: "salvacion_des", cd: 12 });
    expect(des.datos).toMatchObject({ falla_sola: "paralizado" });
    await usar(campania, "pedir_tirada", { personaje: "Ana", tirada: "salvacion_sab", cd: 12 });
    expect((await pendiente(campania))!.datos).toMatchObject({
      nombre: "Salvación de Sabiduría",
      modo: "normal",
    });

    // Una trampa de Destreza le pega entera sin preguntarle.
    const trampa = await usar(campania, "poner_trampa", { peligro: "leve", tipo: "Hoja oscilante" });
    const r = await usar(campania, "disparar_trampa", { trampa: trampa.datos.trampa, personajes: ["Ana"] });
    expect(r.datos).toMatchObject({ pendiente: false, tiran: [] });
    expect(r.datos.fallan_solos[0]).toMatch(
      /^Ana no puede evitar Hoja oscilante \(paralizado\): falla la salvación · \d+ de daño cortante/,
    );
  });

  it("agotamiento: se acumula, recorta PV y velocidad, y el descanso largo baja uno", async () => {
    const { codigo, campania } = await sala();
    const r = await usar(campania, "agotamiento", { personaje: "Ana", niveles: 1 });
    expect(r.datos).toMatchObject({ agotamiento: 1, efectos: "desventaja en las pruebas" });
    await usar(campania, "pedir_tirada", { personaje: "Ana", tirada: "atletismo", cd: 12 });
    expect((await pendiente(campania))!.datos.modo).toBe("desventaja");

    // Nivel 4: PV máximos a la mitad, y se le recortan los que tiene.
    expect((await usar(campania, "agotamiento", { personaje: "Ana", niveles: 3 })).datos.pv).toBe("15/15");
    expect((await verHoja(yo, codigo))!).toMatchObject({ pvActual: 15, pvMax: 15 });
    await usar(campania, "curar", { personaje: "Ana", dados: "20" });
    expect((await ana(campania)).pv_actual).toBe(15);

    // En combate: velocidad a la mitad y desventaja al atacar.
    await pelea(campania, "Goblin");
    expect((await verCombate(campania))!.restantes).toBe(15);
    expect((await verCombate(campania))!.participantes.find((p) => p.nombre === "Ana")!.efectos).toEqual([
      "agotamiento 4 (desventaja en las pruebas, velocidad a la mitad, desventaja en ataques y salvaciones, PV máximos a la mitad)",
    ]);
    await usar(campania, "atacar", { atacante: "Ana", objetivo: "Goblin", bono: 5, dados: "1d6+3" });
    expect((await pendiente(campania))!.datos.modo).toBe("desventaja");
    await usar(campania, "terminar_combate", { motivo: "prueba" });

    // El descanso largo (comiendo) lo baja a 3 y ya recupera hasta los 30.
    const descanso = await usar(campania, "descanso_largo", { comida: "del_lugar" });
    expect(descanso.datos.descansaron[0]).toMatchObject({ pv: "30/30", agotamiento: 3 });
  });

  it("agotamiento 6: en el modo suave cae estable; con las reglas del libro, muere", async () => {
    const suave = await sala();
    await usar(suave.campania, "agotamiento", { personaje: "Ana", niveles: 6 });
    expect(await ana(suave.campania)).toMatchObject({
      estado: "inconsciente",
      pv_actual: 0,
      exitos_muerte: 3,
    });
    const libro = await sala({ modoMuerte: "reglas" });
    expect(
      (await usar(libro.campania, "agotamiento", { personaje: "Ana", niveles: 6 })).datos.agotamiento,
    ).toBe(6);
    expect((await ana(libro.campania)).estado).toBe("muerto");
  });

  it("las defensas de los monstruos: el esqueleto recibe el doble de contundente y no se envenena", async () => {
    const { codigo, campania } = await sala();
    await pelea(campania, "Esqueleto");
    expect((await verCombate(campania))!.defensas).toEqual({
      Esqueleto: "vulnerable a contundente; inmune a veneno; no puede quedar envenenado, agotamiento",
    });
    expect(
      (await usar(campania, "condicion", { quien: "Esqueleto", condicion: "envenenado" })).texto,
    ).toMatch(/es inmune/);
    await usar(campania, "atacar", {
      atacante: "Ana",
      objetivo: "Esqueleto",
      bono: 5,
      dados: "1d4",
      tipo: "contundente",
    });
    await tirarPedida(yo, codigo, fijo(0.92));
    await tirarPedida(yo, codigo, fijo(0.5));
    expect(await ultimoTiro(campania)).toMatch(
      /daño a Esqueleto con Garrote: 6 contundente \(1d4 → 3\) · vulnerable: 3 sin ajustar/,
    );

    // El zombi no recibe nada de veneno.
    const otraSala = await sala();
    await pelea(otraSala.campania, "Zombi");
    await usar(otraSala.campania, "atacar", {
      atacante: "Ana",
      objetivo: "Zombi",
      con: "Rociada de veneno",
      dados: "2d6",
      tipo: "veneno",
    });
    await tirarPedida(yo, otraSala.codigo, fijo(0.92));
    await tirarPedida(yo, otraSala.codigo, fijo(0.5));
    expect(await ultimoTiro(otraSala.campania)).toMatch(
      /daño a Zombi con Rociada de veneno: 0 veneno .* · inmune: 8 sin ajustar · queda ileso/,
    );
  });

  it("PV temporales: no se suman, y el daño los gasta primero", async () => {
    const { campania } = await sala();
    await usar(campania, "curar", { personaje: "Ana", dados: "5", temporales: true });
    expect(
      (await usar(campania, "curar", { personaje: "Ana", dados: "3", temporales: true })).datos,
    ).toMatchObject({
      tiene_temporales: 5,
    });
    await usar(campania, "aplicar_danio", { personaje: "Ana", dados: "7", tipo: "cortante" });
    expect(await ana(campania)).toMatchObject({ pv_actual: 28, pv_temp: 0 });
  });

  it("estabilizar: Medicina CD 10 del que lo atiende, o sin tirar con útiles de sanador", async () => {
    const { campania, codigo } = await sala({ beto: true });
    const caer = () =>
      db()`update personaje set pv_actual = 0, estado = 'inconsciente', exitos_muerte = 0, fallos_muerte = 1
        where campania_id = ${campania} and nombre = 'Ana'`;
    await caer();
    const r = await usar(campania, "estabilizar", { quien: "Beto", caido: "Ana" });
    expect(r.datos).toMatchObject({ pendiente: true, tira: "Beto", tirada: "Medicina CD 10" });
    await tirarPedida(otra, codigo, fijo(0.5));
    expect(await ultimoTiro(campania)).toMatch(
      /Medicina para estabilizar a Ana: 12 contra 10 .* · éxito · Ana queda estable/,
    );
    expect(await ana(campania)).toMatchObject({ exitos_muerte: 3, fallos_muerte: 0 });
    expect((await usar(campania, "estabilizar", { quien: "Beto", caido: "Ana" })).texto).toMatch(
      /ya está estable/,
    );

    await caer();
    expect((await usar(campania, "estabilizar", { quien: "Beto", caido: "Ana", como: "kit" })).texto).toMatch(
      /no lleva útiles de sanador/,
    );
    await db()`update personaje set equipo = ${["Útiles de sanador"]} where campania_id = ${campania} and nombre = 'Beto'`;
    expect(
      (await usar(campania, "estabilizar", { quien: "Beto", caido: "Ana", como: "kit" })).datos.estable,
    ).toBe("Ana");
    expect((await usar(campania, "estabilizar", { quien: "Ana", caido: "Beto" })).texto).toMatch(
      /no puede atender/,
    );
  });

  it("una sola acción por turno: esquivar y después una poción, no", async () => {
    const { campania, codigo } = await sala();
    await usar(campania, "dar_objeto", {
      personaje: "Ana",
      objeto: "Poción de curación",
      tipo: "consumible",
    });
    const [pocion] = await db()`select i.objeto_id as id from inventario i
      join personaje p on p.id = i.personaje_id where p.campania_id = ${campania}`;
    await pelea(campania, "Goblin");
    await db()`update personaje set pv_actual = 5 where campania_id = ${campania}`;
    await usar(campania, "accion_de_combate", { personaje: "Ana", accion: "esquivar" });
    await expect(tomarPocion(yo, codigo, pocion!.id)).rejects.toThrow(/ya usó su acción/);
    expect((await ana(campania)).pv_actual).toBe(5);
    await db()`update combate set ronda = ronda + 1 where campania_id = ${campania}`;
    await tomarPocion(yo, codigo, pocion!.id);
    expect((await ana(campania)).pv_actual).toBeGreaterThan(5);
    const atacar = { atacante: "Ana", objetivo: "Goblin", con: "golpe desarmado" };
    expect((await usar(campania, "atacar", atacar)).texto).toMatch(/ya usó su acción/);
  });

  it("las tiradas que no se pueden perder esperan su lugar", async () => {
    const { campania, codigo } = await sala();
    const concentrarse = async () => {
      await db()`update personaje set concentracion = 'Bendecir' where campania_id = ${campania}`;
      await usar(campania, "aplicar_danio", { personaje: "Ana", dados: "1", tipo: "fuego" });
    };
    const pedir = (tirada: string) => usar(campania, "pedir_tirada", { personaje: "Ana", tirada, cd: 10 });
    await pedir("sigilo");
    await concentrarse();
    expect((await pendiente(campania))!.tipo).toBe("prueba");
    await tirarPedida(yo, codigo, fijo(0.5));
    expect((await pendiente(campania))!.tipo).toBe("concentracion");
    // Y al revés: la prueba espera a la concentración.
    await pedir("atletismo");
    expect((await pendiente(campania))!.tipo).toBe("concentracion");
    await tirarPedida(yo, codigo, fijo(0));
    expect((await ana(campania)).concentracion).toBeNull();
    expect((await pendiente(campania))!.datos.nombre).toMatch(/Atletismo/);
    // Si el DM cambia de idea, la prueba nueva reemplaza a la otra: no se acumulan.
    await pedir("arcanos");
    await tirarPedida(yo, codigo, fijo(0.5));
    expect(await pendiente(campania)).toBeUndefined();
  });

  it("los rasgos de la raza: el enano resiste el veneno y el semiorco se niega a caer una vez", async () => {
    const enano = await sala({ ana: { raza: "Enano" } });
    const danio = async (campania: string, dados: string, tipo: string) =>
      (await usar(campania, "aplicar_danio", { personaje: "Ana", dados, tipo })).datos;
    expect((await danio(enano.campania, "10", "veneno")).danio).toBe(5);
    const { campania } = await sala({ ana: { raza: "Semiorco" } });
    await danio(campania, "40", "fuego");
    expect(await ana(campania)).toMatchObject({ pv_actual: 1, estado: "consciente" });
    await danio(campania, "3", "fuego");
    expect(await ana(campania)).toMatchObject({
      pv_actual: 0,
      estado: "inconsciente",
      condiciones: ["derribado"],
    });
    await usar(campania, "descanso_largo", { comida: "del_lugar" });
    // Sin estabilizar, el descanso no lo despierta; estable, sí, con 1 PV.
    expect((await ana(campania)).pv_actual).toBe(0);
    await db()`update personaje set exitos_muerte = 3 where campania_id = ${campania}`;
    await usar(campania, "descanso_largo", { comida: "del_lugar" });
    expect(await ana(campania)).toMatchObject({ pv_actual: 1, estado: "consciente" });
  });

  it("dormido por un conjuro: no actúa, pierde la concentración y un golpe lo despierta", async () => {
    const { campania } = await sala();
    await db()`update personaje set concentracion = 'Bendecir' where campania_id = ${campania}`;
    await pelea(campania, "Goblin");
    const r = await usar(campania, "condicion", { quien: "Ana", condicion: "inconsciente", poner: true });
    expect(r.datos.pierde_la_concentracion_en).toBe("Bendecir");
    expect(
      (await usar(campania, "atacar", { atacante: "Ana", objetivo: "Goblin", con: "Espada larga" })).texto,
    ).toMatch(/no está en condiciones de atacar/);
    await usar(campania, "aplicar_danio", { personaje: "Ana", dados: "2", tipo: "cortante" });
    expect((await ana(campania)).condiciones).toEqual(["derribado"]);
  });

  it("un arma de dos manos no va con el escudo, y al gastar flechas baja la cantidad", async () => {
    const { campania } = await sala({ ana: { equipo: ["Espadón", "Escudo", "Flechas (20)"] } });
    await db()`update personaje set puesto = '{"armadura":null,"escudo":"Escudo"}' where campania_id = ${campania}`;
    await pelea(campania, "Goblin");
    expect(
      (await usar(campania, "atacar", { atacante: "Ana", objetivo: "Goblin", con: "Espadón" })).texto,
    ).toMatch(/pide las dos manos/);
    const r = await usar(campania, "quitar_objeto", { personaje: "Ana", objeto: "Flechas", cantidad: 3 });
    expect(r.datos.quedan).toBe(17);
    expect((await ana(campania)).equipo).toContain("Flechas (17)");
  });

  it("armar_encuentro propone enemigos del catálogo a la medida del grupo, e iniciar_combate dice qué tan difícil quedó", async () => {
    const { campania } = await sala({ beto: true });
    const r = await usar(campania, "armar_encuentro", { dificultad: "media", de: ["muerto viviente"] });
    expect(r.error).toBe(false);
    expect(r.datos.dificultad).toBe("media");
    const muertos = await db()`select nombre from monstruo where tipo = 'muerto viviente'`;
    for (const x of r.datos.enemigos) expect(muertos.map((m) => m.nombre)).toContain(x.monstruo);
    const inicio = await usar(campania, "iniciar_combate", { enemigos: r.datos.enemigos });
    expect(inicio.datos.dificultad).toBe("media");
    expect((await usar(campania, "armar_encuentro", { de: ["aberración"] })).texto).toMatch(
      /Tipos: .*muerto viviente/,
    );
  });
});
