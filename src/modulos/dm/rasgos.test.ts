// Contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea, como en CI.
import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearSala, gestionarCampania, guardarPerfil, unirseASala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { guardarPersonaje, type Borrador } from "@/modulos/personajes";
import { crearRng, PERICIA_LADRON, type Rng } from "@/modulos/reglas";
import { verCombate } from "./combate";
import { tirarPedida, verMesa } from "./index";
import { ejecutarYEmpezar } from "./iniciativa-de-prueba";

const ficha = (nombre: string, clase: string, nivel: number, cambios: Partial<Borrador> = {}): Borrador => ({
  nombre,
  raza: "Humano",
  clase,
  nivel,
  xp: 0,
  trasfondo: "",
  alineamiento: "",
  atributos: { fue: 16, des: 14, con: 14, intel: 10, sab: 16, car: 14 },
  pvMax: 30,
  pvActual: 30,
  pvTemp: 0,
  ca: 14,
  velocidad: 30,
  competencias: [],
  rasgos: [],
  equipo: [],
  ataques: [
    "Gran hacha: +6, 1d12+3 cortante",
    "Espada corta: +5, 1d6+3 perforante",
    "Espada larga: +5, 1d8+3 cortante",
  ],
  conjuros: ["Detectar magia"],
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

describe.skipIf(!process.env.DATABASE_URL)("rasgos de clase (base real)", () => {
  const yo = crypto.randomUUID();
  const otra = crypto.randomUUID();
  const salas: string[] = [];
  let n = 0;
  const usar = async (campania: string, name: string, input: unknown, rng: Rng = crearRng(n)) => {
    const r = await ejecutarYEmpezar(
      campania,
      { type: "tool_use", id: `toolu_r${n++}`, name, input } as Anthropic.ToolUseBlock,
      rng,
    );
    return {
      error: r.is_error === true,
      datos: JSON.parse(r.is_error ? "{}" : (r.content as string)),
      texto: r.content as string,
    };
  };
  /** Una sala con un personaje mío de esa clase (y subclase), y su campaña. */
  const sala = async (nombre: string, b: Borrador, subclase: string | null = null) => {
    const codigo = await crearSala({ perfilId: yo, nombre, modoMuerte: "suave" });
    salas.push(codigo);
    await guardarPersonaje(yo, codigo, b);
    const [c] = await db()`select id from campania where codigo_sala = ${codigo}`;
    if (subclase) await db()`update personaje set subclase = ${subclase} where campania_id = ${c!.id}`;
    return { codigo, campania: c!.id as string };
  };
  /** Pelea contra esos monstruos, todos pegados al personaje (a 5 pies) y con el turno del personaje. */
  const pelea = async (campania: string, monstruos: string[]) => {
    await usar(
      campania,
      "iniciar_combate",
      { enemigos: monstruos.map((monstruo) => ({ monstruo })) },
      fijo(0.99),
    );
    await db()`update participante set pos_x = case when personaje_id is null then 2 else 1 end, pos_y = 1
      where combate_id = (select id from combate where campania_id = ${campania} and estado = 'activo')`;
  };
  const fila = async (campania: string) =>
    (await db()`select * from personaje where campania_id = ${campania} order by created_at`)[0]!;
  const ultimoTiro = async (campania: string) =>
    (
      await db()`select datos->>'texto' as t from evento where campania_id = ${campania} and tipo = 'tiro'
        order by created_at desc limit 1`
    )[0]!.t as string;

  beforeAll(async () => {
    await guardarPerfil(yo, "Yo");
    await guardarPerfil(otra, "Otra");
  });
  afterAll(async () => {
    for (const codigo of salas) await gestionarCampania(yo, codigo, "borrar");
  });

  it("herramientas de ladrón: el pícaro suma su competencia, y el doble si eligió esa pericia", async () => {
    const equipo = ["Herramientas de ladrón"];
    const { campania } = await sala("Cerradura", ficha("Lila", "pícaro", 1, { equipo }));
    const abrir = async (tirada = "des") =>
      usar(campania, "pedir_tirada", { personaje: "Lila", tirada, cd: 15, herramientas_de_ladron: true });
    expect((await abrir()).datos).toMatchObject({ tirada: expect.stringMatching(/ladrón$/), bono: 4 });
    await db()`update personaje set rasgos = ${db().json([PERICIA_LADRON])} where campania_id = ${campania}`;
    expect((await abrir()).datos.bono).toBe(6);
    expect((await abrir("sigilo")).texto).toMatch(/la tirada es 'des'/);
    await db()`update personaje set equipo = '{}' where campania_id = ${campania}`;
    expect((await abrir()).texto).toMatch(/no tiene herramientas de ladrón/);
  });

  it("bárbaro: la furia suma al daño, resiste lo físico, da ventaja en Fuerza y corta los conjuros; el crítico brutal suma un dado", async () => {
    const { codigo, campania } = await sala("Furia", ficha("Grog", "bárbaro", 9));
    await pelea(campania, ["Orco"]);
    expect((await usar(campania, "usar_rasgo", { personaje: "Grog", rasgo: "furia" })).datos).toMatchObject({
      le_quedan: "3 de 4",
    });
    expect((await usar(campania, "usar_rasgo", { personaje: "Grog", rasgo: "furia" })).texto).toMatch(
      /ya usó su acción adicional/,
    );
    // +3 de furia al daño cuerpo a cuerpo; con un 20 natural, crítico con un d12 más que no se duplica.
    await usar(campania, "atacar", {
      atacante: "Grog",
      objetivo: "Orco",
      bono: 6,
      dados: "1d12+3",
      tipo: "cortante",
    });
    await tirarPedida(yo, codigo, fijo(0.99));
    const danio = (
      await db()`select datos from tirada where campania_id = ${campania} and estado = 'pendiente'`
    )[0]!.datos;
    expect(danio).toMatchObject({ danio: "1d12+3+3", critico: true, sinDoblar: "1d12" });
    // Resiste la mitad del daño cortante, no el de fuego.
    expect(
      (await usar(campania, "aplicar_danio", { personaje: "Grog", dados: "10", tipo: "cortante" })).datos
        .danio,
    ).toBe(5);
    expect(
      (await usar(campania, "aplicar_danio", { personaje: "Grog", dados: "4", tipo: "fuego" })).datos.danio,
    ).toBe(4);
    // El daño del golpe no se pierde: lo que pide el DM espera hasta que lo tire.
    await usar(campania, "pedir_tirada", { personaje: "Grog", tirada: "atletismo", cd: 15 });
    expect((await verMesa(yo, codigo))!.pendientes.map((p) => p.boton)).toEqual([
      expect.stringMatching(/daño/),
    ]);
    await tirarPedida(yo, codigo, fijo(0));
    expect((await verMesa(yo, codigo))!.pendientes[0]!.texto).toMatch(/con ventaja/);
    expect(
      (await usar(campania, "lanzar_conjuro", { personaje: "Grog", conjuro: "Detectar magia" })).texto,
    ).toMatch(/está en furia/);
    expect((await verMesa(yo, codigo))!.hoja!.efectos).toEqual(["en furia"]);
    // Al terminar el combate se le pasa la furia; los usos vuelven con el descanso largo, no con el corto.
    await db()`update combate set estado = 'terminado' where campania_id = ${campania}`;
    await usar(campania, "descanso_corto", {});
    expect((await verMesa(yo, codigo))!.hoja!.rasgosConUsos).toEqual([
      { nombre: "Furia", max: 4, usados: 1, recupera: "largo" },
    ]);
    await usar(campania, "descanso_largo", {});
    expect((await fila(campania)).recursos).toEqual({});
  });

  it("pícaro y paladín: ataque furtivo una vez por turno y castigo divino con su espacio", async () => {
    const { codigo, campania } = await sala("Golpes", ficha("Vex", "pícaro", 3));
    await pelea(campania, ["Goblin"]);
    const pegar = async (elegidos: string[], segunda_arma = false) => {
      await usar(campania, "atacar", {
        atacante: "Vex",
        objetivo: "Goblin",
        bono: 5,
        dados: "1d6+3",
        modo: "ventaja",
        segunda_arma,
      });
      await tirarPedida(yo, codigo, fijo(0.92));
      const extras = (await verMesa(yo, codigo))!.pendientes[0]!.extras;
      await tirarPedida(yo, codigo, fijo(0), false, elegidos);
      return extras;
    };
    await db()`update participante set pv_actual = 99, pv_max = 99 where nombre = 'Goblin'`;
    expect(await pegar(["ataque_furtivo"])).toEqual([
      { id: "ataque_furtivo", texto: "Ataque furtivo (+2d6)" },
    ]);
    expect(await ultimoTiro(campania)).toMatch(/\(1d6 → 1, \+3, Ataque furtivo 2d6 → 1 y 1\)/);
    // En el mismo turno ya no se ofrece.
    expect(await pegar([], true)).toEqual([]);

    const p = await sala("Castigo", ficha("Uther", "paladín", 2));
    await pelea(p.campania, ["Esqueleto"]);
    await usar(p.campania, "atacar", { atacante: "Uther", objetivo: "Esqueleto", bono: 5, dados: "1d8+3" });
    await tirarPedida(yo, p.codigo, fijo(0.92));
    // Contra un muerto viviente, un d8 más.
    expect((await verMesa(yo, p.codigo))!.pendientes[0]!.extras).toEqual([
      { id: "castigo_1", texto: "Castigo divino con un espacio de nivel 1 (+3d8 radiante)" },
    ]);
    await expect(tirarPedida(yo, p.codigo, fijo(0), false, ["ataque_furtivo"])).rejects.toThrow(
      /no se puede sumar/,
    );
    await tirarPedida(yo, p.codigo, fijo(0), false, ["castigo_1"]);
    expect((await fila(p.campania)).espacios_conjuro).toMatchObject({ 1: { max: 2, usados: 1 } });
  });

  it("campeón: crítico con 19", async () => {
    const { codigo, campania } = await sala("Campeón", ficha("Ria", "guerrero", 3), "Campeón");
    await pelea(campania, ["Goblin"]);
    await usar(campania, "atacar", { atacante: "Ria", objetivo: "Goblin", bono: 5, dados: "1d8+3" });
    await tirarPedida(yo, codigo, fijo(0.92));
    expect(await ultimoTiro(campania)).toMatch(/dado 19.*¡crítico!/);
  });

  it("monje: el golpe aturdidor dura hasta el final de su próximo turno; la defensa paciente, hasta que empieza", async () => {
    const { campania } = await sala("Monje", ficha("Lin", "monje", 5));
    await pelea(campania, ["Goblin"]);
    const golpe = await usar(
      campania,
      "usar_rasgo",
      { personaje: "Lin", rasgo: "golpe_aturdidor", objetivo: "Goblin" },
      fijo(0),
    );
    expect(golpe.datos).toMatchObject({
      le_quedan: "4 de 5",
      salvacion: expect.stringMatching(/queda aturdido/),
    });
    await usar(campania, "usar_rasgo", { personaje: "Lin", rasgo: "defensa_paciente" });
    expect((await fila(campania)).efectos).toMatchObject({ esquiva: true });
    const condiciones = async () =>
      (await verCombate(campania))!.participantes.find((x) => x.nombre === "Goblin")!.condiciones;
    // Termina su turno, el goblin lo pierde, y empieza el de Lin: sigue aturdido y se le fue la esquiva.
    const r = await usar(campania, "pasar_turno", {});
    expect(JSON.stringify(r.datos)).toMatch(/pierde_el_turno/);
    expect(await condiciones()).toEqual(["aturdido"]);
    expect((await fila(campania)).efectos).not.toHaveProperty("esquiva");
    // Al terminar ese turno de Lin, se le va.
    await usar(campania, "pasar_turno", {});
    expect(await condiciones()).toEqual([]);
  });

  it("clérigo: expulsar muertos vivientes los hace huir, o los destruye desde el nivel 5", async () => {
    const { campania } = await sala("Expulsar", ficha("Sera", "clérigo", 2));
    await pelea(campania, ["Esqueleto"]);
    const r = await usar(campania, "usar_rasgo", { personaje: "Sera", rasgo: "expulsar" }, fijo(0));
    expect(r.datos.salvaciones).toEqual([
      "Esqueleto: 0 contra 13 (dado 1, -1), falla, huye (1 minuto, o hasta que lo lastimen)",
    ]);
    expect(JSON.stringify((await usar(campania, "pasar_turno", {})).datos)).toMatch(/huye_expulsado/);

    const alta = await sala("Destruir", ficha("Sera", "clérigo", 5));
    await pelea(alta.campania, ["Zombi", "Zombi"]);
    const d = await usar(alta.campania, "usar_rasgo", { personaje: "Sera", rasgo: "expulsar" }, fijo(0));
    expect(d.datos.salvaciones).toEqual([
      expect.stringMatching(/destruido/),
      expect.stringMatching(/destruido/),
    ]);
    expect(d.datos.fin).toMatchObject({ resultado: "victoria" });
  });

  it("druida: la forma salvaje recibe el daño primero y al caer vuelve a su forma", async () => {
    const { codigo, campania } = await sala("Forma", ficha("Mara", "druida", 2, { pvMax: 12, pvActual: 12 }));
    expect(
      (
        await usar(campania, "usar_rasgo", {
          personaje: "Mara",
          rasgo: "forma_salvaje",
          bestia: "Águila gigante",
        })
      ).texto,
    ).toMatch(/a su nivel puede ser: .*Lobo/);
    const f = await usar(campania, "usar_rasgo", {
      personaje: "Mara",
      rasgo: "forma_salvaje",
      bestia: "lobo",
    });
    expect(f.datos.forma).toMatchObject({ nombre: "Lobo", pv: 11, ca: 13, velocidad: 40 });
    expect(
      (await usar(campania, "lanzar_conjuro", { personaje: "Mara", conjuro: "Detectar magia" })).texto,
    ).toMatch(/forma de Lobo/);
    const golpe = await usar(campania, "aplicar_danio", {
      personaje: "Mara",
      dados: "15",
      tipo: "perforante",
    });
    expect(golpe.datos).toMatchObject({ pv: 8, vuelve_a_su_forma: "perdió la forma de Lobo" });
    expect((await verMesa(yo, codigo))!.hoja!.efectos).toEqual([]);
  });

  it("hechicero: crea espacios con puntos, deshace espacios en puntos, y la metamagia cuesta lo suyo", async () => {
    const { campania } = await sala("Hechicería", ficha("Zed", "hechicero", 3));
    const usarR = (input: object) => usar(campania, "usar_rasgo", { personaje: "Zed", ...input });
    expect((await usarR({ rasgo: "crear_espacio", nivel: 1 })).datos).toMatchObject({ le_quedan: "1 de 3" });
    expect((await fila(campania)).espacios_conjuro).toMatchObject({ 1: { max: 5, usados: 0, extra: 1 } });
    expect((await usarR({ rasgo: "convertir_espacio", nivel: 2 })).datos.efecto).toMatch(/recupera 2 puntos/);
    expect((await usarR({ rasgo: "metamagia", metamagia: "acelerado" })).datos).toMatchObject({
      le_quedan: "1 de 3",
    });
    expect((await usarR({ rasgo: "metamagia", metamagia: "elevado" })).texto).toMatch(/le quedan 1 de 3/);
    await usar(campania, "descanso_largo", {});
    expect((await fila(campania)).espacios_conjuro).toEqual({
      1: { max: 4, usados: 0 },
      2: { max: 2, usados: 0 },
    });
  });

  it("guerrero y bardo: segundo aliento, inspiración bárdica que suma un aliado, y canción de descanso", async () => {
    const { codigo, campania } = await sala("Grupo", ficha("Bard", "bardo", 2, { pvMax: 12, pvActual: 12 }));
    await unirseASala(otra, codigo);
    await guardarPersonaje(otra, codigo, ficha("Ana", "guerrero", 1, { pvMax: 12, pvActual: 3 }));

    const aliento = await usar(campania, "usar_rasgo", { personaje: "Ana", rasgo: "segundo_aliento" });
    expect(aliento.datos).toMatchObject({ le_quedan: "0 de 1" });
    expect((await verMesa(otra, codigo))!.pendientes[0]!.texto).toBe("Segundo aliento (1d10+1)");
    expect(await tirarPedida(otra, codigo, fijo(0.5))).toMatchObject({ avisarDm: false });
    expect(await ultimoTiro(campania)).toMatch(/Ana recupera 7 PV, queda con 10 de 12/);
    expect(
      (await usar(campania, "usar_rasgo", { personaje: "Ana", rasgo: "segundo_aliento" })).texto,
    ).toMatch(/le quedan 0 de 1/);

    await usar(campania, "usar_rasgo", { personaje: "Bard", rasgo: "inspiracion_bardica", objetivo: "Ana" });
    expect(
      (
        await usar(campania, "usar_rasgo", {
          personaje: "Bard",
          rasgo: "inspiracion_bardica",
          objetivo: "Ana",
        })
      ).texto,
    ).toMatch(/ya tiene un dado/);
    await usar(campania, "pedir_tirada", { personaje: "Ana", tirada: "atletismo", cd: 15 });
    expect((await verMesa(otra, codigo))!.pendientes[0]!.extras).toEqual([
      { id: "inspiracion_bardica", texto: "Inspiración bárdica (+1d6)" },
    ]);
    await tirarPedida(otra, codigo, fijo(0.5), false, ["inspiracion_bardica"]);
    expect(await ultimoTiro(campania)).toMatch(/inspiración bárdica \+4/);
    expect((await verMesa(otra, codigo))!.hoja!.efectos).toEqual([]);

    // Descanso corto: vuelve el segundo aliento y, con el bardo, el dado de golpe cura un d6 más.
    const corto = await usar(campania, "descanso_corto", {});
    expect(corto.datos).toMatchObject({ recuperan_rasgos: ["Ana: Segundo aliento"] });
    expect((await verMesa(otra, codigo))!.pendientes[0]!.texto).toBe(
      "dado de golpe (d10+2, +d6 por la canción de descanso)",
    );
  });
});
