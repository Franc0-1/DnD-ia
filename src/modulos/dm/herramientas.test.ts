import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearSala, guardarPerfil } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { guardarPersonaje, type Borrador } from "@/modulos/personajes";
import { crearRng } from "@/modulos/reglas";
import { definicionesHerramientas, ejecutarHerramienta, tirarPedida } from "./index";

const uso = (name: string, input: unknown, id = `toolu_${crypto.randomUUID()}`): Anthropic.ToolUseBlock =>
  ({ type: "tool_use", id, name, input }) as Anthropic.ToolUseBlock;
const datos = (r: Anthropic.ToolResultBlockParam) => JSON.parse(r.content as string);

describe("definiciones de herramientas", () => {
  it("tienen nombres que acepta la API y esquemas de objeto", () => {
    expect(definicionesHerramientas.map((d) => d.name)).toEqual([
      "tirar_dados",
      "pedir_tirada",
      "aplicar_danio",
      "curar",
      "estabilizar",
      "agotamiento",
      "dar_objeto",
      "quitar_objeto",
      "ponerse",
      "mensaje_secreto",
      "dar_inspiracion",
      "registrar_hecho",
      "anotar_pnj",
      "anotar_faccion",
      "fijar_mision",
      "mision_personal",
      "abrir_votacion",
      "cerrar_votacion",
      "dar_monedas",
      "tirar_botin",
      "abrir_tienda",
      "cerrar_tienda",
      "cambiar_escena",
      "descanso_corto",
      "descanso_largo",
      "lanzar_conjuro",
      "terminar_concentracion",
      "usar_rasgo",
      "iniciar_combate",
      "armar_encuentro",
      "atacar",
      "mover",
      "condicion",
      "luz",
      "pasar_turno",
      "terminar_combate",
      "hacer_salvar",
      "zona",
      "criaturas",
      "accion_de_combate",
      "montura",
      "poner_trampa",
      "disparar_trampa",
      "marcar_trampa",
      "plantear_acertijo",
      "dar_pista",
      "cerrar_acertijo",
      "viajar",
      "anotar_lugar",
      "caer",
      "saltar",
      "tiempo_libre",
    ]);
    for (const d of definicionesHerramientas) {
      expect(d.name).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
      expect(d.input_schema.type).toBe("object");
      expect(d.input_schema).not.toHaveProperty("$schema");
    }
  });

  it("los campos con valor por defecto son opcionales para la IA", () => {
    const danio = definicionesHerramientas.find((d) => d.name === "aplicar_danio")!;
    expect(danio.input_schema.required).toEqual(["personaje", "dados", "tipo"]);
  });
});

describe("entradas inválidas vuelven a la IA como error, sin tocar la base", () => {
  it.each([
    ["herramienta que no existe", uso("lanzar_meteoro", {}), /No existe/],
    ["falta un campo", uso("aplicar_danio", { personaje: "Franco", tipo: "fuego" }), /dados/],
    ["valor fuera de rango", uso("pedir_tirada", { personaje: "Franco", tirada: "sigilo", cd: 99 }), /cd/],
    ["tirada desconocida", uso("pedir_tirada", { personaje: "Franco", tirada: "volar", cd: 10 }), /tirada/],
    ["tipo de daño inventado", uso("aplicar_danio", { personaje: "F", dados: "1d6", tipo: "amor" }), /tipo/],
  ])("%s", async (_, pedido, mensaje) => {
    const r = await ejecutarHerramienta("00000000-0000-0000-0000-000000000000", pedido);
    expect(r).toMatchObject({ tool_use_id: pedido.id, is_error: true });
    expect(r.content).toMatch(mensaje);
  });
});

const franco: Borrador = {
  nombre: "Franco",
  raza: "Alto Elfo",
  clase: "guerrero",
  nivel: 1,
  xp: 0,
  trasfondo: "Noble",
  alineamiento: "",
  atributos: { fue: 15, des: 15, con: 14, intel: 9, sab: 10, car: 12 },
  pvMax: 12,
  pvActual: 12,
  pvTemp: 0,
  ca: 14,
  velocidad: 30,
  competencias: ["salvacion:fue", "habilidad:atletismo"],
  rasgos: [],
  equipo: [],
  ataques: [],
  conjuros: [],
  monedas: { cobre: 0, plata: 0, electro: 0, oro: 0, platino: 0 },
  historia: "",
  inspiracion: false,
};

// Contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea, como en CI.
describe.skipIf(!process.env.DATABASE_URL)("herramientas del DM (base real)", () => {
  const duenio = crypto.randomUUID();
  let campania = "";
  let codigo = "";
  const ejecutar = (pedido: Anthropic.ToolUseBlock) => ejecutarHerramienta(campania, pedido, crearRng(3));
  const pv = async () =>
    (await db()`select pv_actual, estado from personaje where campania_id = ${campania}`)[0]!;
  const eventos = async () =>
    Number((await db()`select count(*) from evento where campania_id = ${campania}`)[0]!.count);

  beforeAll(async () => {
    await guardarPerfil(duenio, "Dueño");
    codigo = await crearSala({ perfilId: duenio, nombre: "Herramientas", modoMuerte: "suave" });
    await guardarPersonaje(duenio, codigo, franco);
    campania = (await db()`select id from campania where codigo_sala = ${codigo}`)[0]!.id;
  });

  afterAll(async () => {
    await db()`delete from campania where duenio_id = ${duenio}`;
    await db()`delete from perfil where id = ${duenio}`;
    await db().end();
    delete (globalThis as { sqlDndIa?: unknown }).sqlDndIa;
  });

  it("aplicar_danio descuenta PV, deja el evento, y un reintento no lo aplica dos veces", async () => {
    const pedido = uso("aplicar_danio", { personaje: "franco", dados: "1d4+1", tipo: "cortante" });
    const r = await ejecutar(pedido);
    expect(r.is_error).toBeUndefined();
    const { danio } = datos(r);
    expect(danio).toBeGreaterThanOrEqual(2);
    expect((await pv()).pv_actual).toBe(12 - danio);

    expect(datos(await ejecutar(pedido))).toEqual(datos(r));
    expect((await pv()).pv_actual).toBe(12 - danio);
    const [ev] = await db()`select tipo, actor, datos from evento where tool_use_id = ${pedido.id}`;
    expect(ev).toMatchObject({ tipo: "aplicar_danio", actor: "dm", datos: { resultado: { danio } } });
  });

  it("a 0 PV queda inconsciente (modo suave) y curar lo despierta", async () => {
    await ejecutar(uso("aplicar_danio", { personaje: "Franco", dados: "50", tipo: "fuego" }));
    expect(await pv()).toEqual({ pv_actual: 0, estado: "inconsciente" });
    const r = datos(await ejecutar(uso("curar", { personaje: "Franco", dados: "2d4+2" })));
    expect(r.curado).toBeGreaterThanOrEqual(4);
    expect(await pv()).toEqual({ pv_actual: r.curado, estado: "consciente" });
  });

  it("pedir_tirada la deja pendiente con el bono de la hoja, y la tira el jugador", async () => {
    const r = datos(
      await ejecutar(uso("pedir_tirada", { personaje: "Franco", tirada: "atletismo", cd: 12 })),
    );
    expect(r).toMatchObject({ pendiente: true, tirada: "Atletismo", bono: 4, cd: 12 });

    expect(await tirarPedida(duenio, codigo, crearRng(3))).toEqual({ campaniaId: campania, avisarDm: true });
    const [ev] = await db()`select datos from evento where campania_id = ${campania} and tipo = 'tiro'`;
    expect(ev!.datos.texto).toMatch(
      /^Franco tiró Atletismo: (\d+) contra 12 \(dado (\d+), \+4\) · (éxito|fallo)$/,
    );
    const [, total, d20, cierre] = ev!.datos.texto.match(/: (\d+) .*dado (\d+).* · (.+)$/)!;
    expect(Number(total)).toBe(Number(d20) + 4);
    expect(cierre).toBe(Number(total) >= 12 ? "éxito" : "fallo");
    // El DM lo recibe como mensaje del jugador, sin procesar.
    const [m] = await db()`select contenido, turno_id from mensaje where campania_id = ${campania}`;
    expect(m).toEqual({ contenido: `Tiré ${ev!.datos.texto.slice("Franco tiró ".length)}`, turno_id: null });
    await expect(tirarPedida(duenio, codigo)).rejects.toThrow(/ninguna tirada pendiente/);
  });

  it("dar_objeto suma al inventario", async () => {
    await ejecutar(
      uso("dar_objeto", { personaje: "Franco", objeto: "Poción de curación", tipo: "consumible" }),
    );
    const segunda = uso("dar_objeto", {
      personaje: "Franco",
      objeto: "poción de curación",
      tipo: "consumible",
      cantidad: 2,
    });
    expect(datos(await ejecutar(segunda))).toEqual({
      personaje: "Franco",
      objeto: "Poción de curación",
      recibio: 2,
      tiene: 3,
    });
  });

  it("quitar_objeto descuenta del inventario y saca líneas del equipo de la hoja", async () => {
    await db()`update personaje set equipo = ${["Daga.", "Una cuerda (útil para muchas situaciones)"]}
      where campania_id = ${campania} and nombre = 'Franco'`;
    const quitar = (objeto: string, cantidad = 1) =>
      ejecutar(uso("quitar_objeto", { personaje: "Franco", objeto, cantidad }));
    expect(datos(await quitar("pocion de curacion", 2))).toEqual({
      personaje: "Franco",
      objeto: "Poción de curación",
      quedan: 1,
    });
    expect(datos(await quitar("Poción de curación"))).toMatchObject({ quedan: 0 });
    expect(datos(await quitar("una cuerda"))).toMatchObject({
      objeto: "Una cuerda (útil para muchas situaciones)",
    });
    const nada = await quitar("Poción de curación");
    expect(nada.is_error).toBe(true);
    expect(JSON.stringify(nada.content)).toContain("Lleva: Daga.");
    const [f] =
      await db()`select equipo, (select count(*)::int from inventario where personaje_id = personaje.id) as inv
      from personaje where campania_id = ${campania} and nombre = 'Franco'`;
    expect(f).toEqual({ equipo: ["Daga."], inv: 0 });
  });

  it("anotar_faccion la crea, acumula reputación entre -100 y 100 y pide motivo", async () => {
    const faccion = (e: object) => ejecutar(uso("anotar_faccion", { nombre: "La Guardia", ...e }));
    expect((await faccion({})).is_error).toBe(true); // nueva sin descripción
    expect(
      datos(
        await faccion({ descripcion: "Los soldados del puerto", cambio: 10, motivo: "salvaron el faro" }),
      ),
    ).toEqual({
      faccion: "La Guardia",
      nueva: true,
      cambio: 10,
      reputacion: 10,
      nivel: "neutral con el grupo",
      motivo: "salvaron el faro",
    });
    expect((await faccion({ cambio: 5 })).is_error).toBe(true); // sin motivo
    expect(datos(await faccion({ cambio: 15, motivo: "atraparon al ladrón" }))).toMatchObject({
      reputacion: 25,
      nivel: "amiga del grupo",
    });
    for (let i = 0; i < 5; i++) await faccion({ cambio: -30, motivo: "quemaron el cuartel" });
    const [f] = await db()`select reputacion, descripcion from faccion where campania_id = ${campania}`;
    expect(f).toEqual({ reputacion: -100, descripcion: "Los soldados del puerto" });
  });

  it("tirar_dados y registrar_hecho", async () => {
    const t = datos(await ejecutar(uso("tirar_dados", { expresion: "2d6", motivo: "ataque del goblin" })));
    expect(t.total).toBe(t.dados[0] + t.dados[1]);
    await ejecutar(uso("registrar_hecho", { texto: "Le prometieron ayuda a Tala", importancia: 2 }));
    const [h] = await db()`select texto, importancia from hecho where campania_id = ${campania}`;
    expect(h).toEqual({ texto: "Le prometieron ayuda a Tala", importancia: 2 });
  });

  it("anotar_pnj lo crea con descripción, suma recuerdos y cambia su actitud", async () => {
    const sinDescripcion = await ejecutar(uso("anotar_pnj", { nombre: "Tala" }));
    expect(sinDescripcion).toMatchObject({ is_error: true });
    expect(sinDescripcion.content).toMatch(/Tala.*descripción/);

    expect(
      datos(await ejecutar(uso("anotar_pnj", { nombre: "Tala", descripcion: "La farera del pueblo" }))),
    ).toMatchObject({ pnj: "Tala", nuevo: true, antes: null, actitud: "neutral", recuerdos: 0 });
    expect(
      datos(
        await ejecutar(
          uso("anotar_pnj", {
            nombre: "tala",
            actitud: "amistoso",
            recuerdo: "Le salvaron el faro del incendio",
          }),
        ),
      ),
    ).toMatchObject({ pnj: "Tala", nuevo: false, antes: "neutral", actitud: "amistoso", recuerdos: 1 });

    const filas =
      await db()`select nombre, descripcion, actitud, recuerdos, vivo from pnj where campania_id = ${campania}`;
    expect(filas).toEqual([
      {
        nombre: "Tala",
        descripcion: "La farera del pueblo",
        actitud: "amistoso",
        recuerdos: ["Le salvaron el faro del incendio"],
        vivo: true,
      },
    ]);
  });

  it("anotar_pnj lo asocia a una facción que ya existe, y se puede sacar", async () => {
    const pnj = (faccion: string) => ejecutar(uso("anotar_pnj", { nombre: "Tala", faccion }));
    const noExiste = await pnj("Los Cuervos");
    expect(noExiste.is_error).toBe(true);
    expect(JSON.stringify(noExiste.content)).toContain("La Guardia");
    await pnj("la guardia");
    const faccion = async () =>
      (
        await db()`select f.nombre from pnj n left join faccion f on f.id = n.faccion_id
        where n.campania_id = ${campania} and n.nombre = 'Tala'`
      )[0]!.nombre;
    expect(await faccion()).toBe("La Guardia");
    await pnj("ninguna");
    expect(await faccion()).toBeNull();
  });

  it("un nombre inexistente o dados mal escritos vuelven como error y no cambian nada", async () => {
    const antes = await eventos();
    const nadie = await ejecutar(uso("curar", { personaje: "Gandalf", dados: "1d4" }));
    expect(nadie).toMatchObject({ is_error: true });
    expect(nadie.content).toMatch(/Gandalf.*Franco/);
    const malos = await ejecutar(uso("aplicar_danio", { personaje: "Franco", dados: "1d7", tipo: "fuego" }));
    expect(malos).toMatchObject({ is_error: true });
    expect(await eventos()).toBe(antes);
  });
});
