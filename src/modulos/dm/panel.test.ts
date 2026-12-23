import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearSala, guardarPerfil, unirseASala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { guardarPersonaje, verHoja, type Borrador } from "@/modulos/personajes";
import { crearRng } from "@/modulos/reglas";
import { guardarBibliaDePrueba } from "./biblia-prueba";
import {
  armarContexto,
  comprar,
  describirEvento,
  ejecutarHerramienta,
  enviarMensaje,
  tirarPedida,
  tomarPocion,
  vender,
  verMesa,
} from "./index";

const uso = (id: string, name: string, input: unknown) =>
  ({ type: "tool_use", id, name, input }) as Anthropic.ToolUseBlock;

describe("registro de tiradas", () => {
  it("la tirada del jugador sale con su texto; el pedido del DM sin tirar, no", () => {
    expect(
      describirEvento("tiro", "x", { texto: "Ana tiró Sigilo: 9 contra 12 · fallo", exito: false, dado: 7 }),
    ).toEqual({
      texto: "Ana tiró Sigilo: 9 contra 12 · fallo",
      exito: false,
      dados: [{ caras: 20, valor: 7 }], // el d20, para animarlo en la mesa
    });
    expect(
      describirEvento("pedir_tirada", null, { resultado: { pendiente: true, personaje: "Ana" } }),
    ).toBeNull();
  });

  it("cuenta quién tiró qué, contra cuánto y si le salió", () => {
    expect(
      describirEvento("pedir_tirada", null, {
        resultado: {
          personaje: "Ana",
          tirada: "Atletismo",
          bono: 4,
          d20: 9,
          total: 13,
          cd: 15,
          exito: false,
        },
      }),
    ).toEqual({ texto: "Ana tiró Atletismo: 13 contra 15 (dado 9, +4) · no le salió", exito: false });
    expect(
      describirEvento("tirada", "Beto", { nombre: "Sigilo", bono: -1, d20: [12], natural: 12, total: 11 }),
    ).toEqual({
      texto: "Beto tiró Sigilo: 11 (dado 12, -1)",
      exito: null,
      dados: [{ caras: 20, valor: 12 }],
    });
    expect(
      describirEvento("aplicar_danio", null, {
        resultado: {
          personaje: "Ana",
          danio: 12,
          tipo: "cortante",
          pv: 0,
          pvMax: 12,
          estado: "inconsciente",
        },
      })!.texto,
    ).toBe("Ana recibió 12 de daño cortante · le quedan 0 de 12 PV, inconsciente");
    expect(describirEvento("registrar_hecho", null, {})).toBeNull();
    const texto = (tipo: string, resultado: object) => describirEvento(tipo, null, { resultado })?.texto;
    expect(texto("anotar_pnj", { nuevo: true, pnj: "Tala", actitud: "neutral" })).toBe(
      "Conocieron a Tala: neutral con el grupo",
    );
    expect(texto("anotar_pnj", { pnj: "Tala", antes: "neutral", actitud: "aliado", vivo: true })).toBe(
      "Tala ahora está aliado del grupo",
    );
    expect(
      texto("anotar_pnj", { pnj: "Tala", antes: "aliado", actitud: "aliado", vivo: true }),
    ).toBeUndefined();
    expect(
      texto("anotar_faccion", {
        faccion: "La Guardia",
        nueva: true,
        cambio: 0,
        nivel: "neutral con el grupo",
      }),
    ).toBe("Conocieron a La Guardia: neutral con el grupo");
    expect(
      describirEvento("anotar_faccion", null, {
        resultado: { faccion: "La Guardia", cambio: -15, nivel: "desconfía del grupo", motivo: "robaron" },
      }),
    ).toEqual({ texto: "La Guardia -15 de reputación (robaron) · desconfía del grupo", exito: false });
    expect(texto("dar_objeto", { personaje: "Ana", objeto: "Poción", recibio: 2 })).toBe(
      "Ana recibió Poción (x2)",
    );
    expect(texto("quitar_objeto", { personaje: "Ana", objeto: "Flechas", quedan: 0 })).toBe(
      "Ana ya no tiene Flechas",
    );
  });
});

const ficha = (nombre: string): Borrador => ({
  nombre,
  raza: "Humano",
  clase: "guerrero",
  nivel: 1,
  xp: 0,
  trasfondo: "",
  alineamiento: "",
  atributos: { fue: 15, des: 14, con: 14, intel: 10, sab: 10, car: 10 },
  pvMax: 12,
  pvActual: 12,
  pvTemp: 0,
  ca: 16,
  velocidad: 30,
  competencias: [],
  rasgos: [],
  equipo: [],
  ataques: [],
  conjuros: [],
  monedas: { cobre: 0, plata: 0, electro: 0, oro: 0, platino: 0 },
  historia: "",
  inspiracion: false,
});

describe.skipIf(!process.env.DATABASE_URL)("panel de la mesa (base real)", () => {
  const ana = crypto.randomUUID();
  const beto = crypto.randomUUID();
  const extranio = crypto.randomUUID();
  let codigo = "";
  let campania = "";
  const avisos = async () =>
    Number(
      (
        await db()`select count(*) from realtime.messages
          where topic = ${`sala:${campania}`} and event = 'mesa'`
      )[0]!.count,
    );

  beforeAll(async () => {
    for (const [id, nombre] of [
      [ana, "Ana"],
      [beto, "Beto"],
      [extranio, "Extraño"],
    ] as const)
      await guardarPerfil(id, nombre);
    codigo = await crearSala({ perfilId: ana, nombre: "Panel", modoMuerte: "suave" });
    await unirseASala(beto, codigo);
    await guardarPersonaje(ana, codigo, ficha("Ana"));
    campania = (await db()`select id from campania where codigo_sala = ${codigo}`)[0]!.id;
    await guardarBibliaDePrueba(campania);
  });

  afterAll(async () => {
    await db()`delete from campania where codigo_sala = ${codigo}`;
    await db()`delete from perfil where id in (${ana}, ${beto}, ${extranio})`;
    await db().end();
    delete (globalThis as { sqlDndIa?: unknown }).sqlDndIa;
  });

  it("quien no es de la sala no ve nada", async () => {
    expect(await verMesa(extranio, codigo)).toBeNull();
  });

  it("sin misión fijada muestra la premisa; con fijar_mision, la nueva", async () => {
    const antes = (await verMesa(beto, codigo))!;
    expect(antes.mision.descripcion).toContain("Puerto Grisal");
    expect(antes.tienePersonaje).toBe(false);

    await ejecutarHerramienta(
      campania,
      uso("toolu_m1", "fijar_mision", { titulo: "Encontrar al farero" }),
      crearRng(1),
    );
    await ejecutarHerramienta(
      campania,
      uso("toolu_m2", "fijar_mision", { titulo: "Rescatar a la hija", anterior: "fallida" }),
      crearRng(1),
    );
    expect((await verMesa(beto, codigo))!.mision).toEqual({
      titulo: "Rescatar a la hija",
      descripcion: null,
    });
    const misiones =
      await db()`select titulo, estado from mision where campania_id = ${campania} order by created_at`;
    expect(misiones.map((m) => m.estado)).toEqual(["fallida", "activa"]);
  });

  it("los mensajes secretos solo los ve su destinatario, y las tiradas salen en el registro", async () => {
    await enviarMensaje(ana, codigo, "Abro la puerta");
    const [pj] = await db()`select id from personaje where campania_id = ${campania}`;
    await db()`insert into mensaje (campania_id, autor_tipo, destinatario_id, contenido)
      values (${campania}, 'dm', ${pj!.id}, 'Ves una sombra que nadie más vio.')`;
    await ejecutarHerramienta(
      campania,
      uso("toolu_t1", "pedir_tirada", { personaje: "Ana", tirada: "atletismo", cd: 10 }),
      crearRng(3),
    );
    // La tirada pedida queda esperando: Ana ve su botón y los demás a quién esperan, sin la CD.
    const pedida = {
      personaje: "Ana",
      texto: expect.stringMatching(/^Atletismo \(d20[+-]\d+\)$/),
      boton: "Tirar Atletismo",
      explica: expect.stringMatching(/^Tirás un dado de 20/),
      caras: 20,
    };
    expect((await verMesa(ana, codigo))!.pendientes).toEqual([
      { ...pedida, mia: true, conInspiracion: false, elige: false, extras: [] },
    ]);
    expect((await verMesa(beto, codigo))!.pendientes).toEqual([
      { ...pedida, mia: false, conInspiracion: false, elige: false, extras: [] },
    ]);
    await tirarPedida(ana, codigo, crearRng(3));

    const deAna = (await verMesa(ana, codigo))!;
    expect(deAna.pendientes).toEqual([]);
    expect(deAna.mensajes.map((m) => [m.autor, m.nombre, m.secreto])).toEqual([
      ["jugador", "Ana", false],
      ["dm", null, true],
      ["jugador", "Ana", false],
    ]);
    expect(deAna.tiradas[0]!.texto).toMatch(/^Ana tiró Atletismo: \d+ contra 10/);
    const deBeto = (await verMesa(beto, codigo))!;
    expect(deBeto.mensajes.at(-1)!.contenido).toMatch(/^Tiré Atletismo: \d+ contra 10/);
    expect(deBeto.tiradas[0]).toEqual({ ...deAna.tiradas[0], mia: false });
  });

  it("secretos de ida y vuelta, misión personal e inspiración: cada uno ve solo lo suyo", async () => {
    await guardarPersonaje(beto, codigo, ficha("Beto"));
    const herramienta = (nombre: string, entrada: object) =>
      ejecutarHerramienta(
        campania,
        uso(`toolu_${crypto.randomUUID().slice(0, 8)}`, nombre, entrada),
        crearRng(5),
      );
    const contenidos = async (quien: string) =>
      (await verMesa(quien, codigo))!.mensajes.map((m) => m.contenido);

    await enviarMensaje(beto, codigo, "Le robo la bolsa al tabernero", true);
    await herramienta("mensaje_secreto", { personaje: "Beto", texto: "Nadie te vio: tenés 12 monedas." });
    expect(await contenidos(beto)).toEqual(
      expect.arrayContaining(["Le robo la bolsa al tabernero", "Nadie te vio: tenés 12 monedas."]),
    );
    const deAna = await contenidos(ana);
    expect(deAna).not.toContain("Le robo la bolsa al tabernero");
    expect(deAna).not.toContain("Nadie te vio: tenés 12 monedas.");
    expect(
      (await verMesa(beto, codigo))!.mensajes.find((m) => m.autor === "jugador" && m.nombre === "Beto"),
    ).toMatchObject({ secreto: true });

    // Misión personal: la crea, la actualiza y la cierra; solo Ana ve el título.
    expect((await herramienta("mision_personal", { personaje: "Ana" })).is_error).toBe(true);
    await herramienta("mision_personal", { personaje: "Ana", titulo: "Encontrar a su hermana" });
    await herramienta("mision_personal", { personaje: "Ana", descripcion: "La vieron en el faro" });
    expect((await verMesa(ana, codigo))!.misionesPersonales).toEqual([
      { titulo: "Encontrar a su hermana", descripcion: "La vieron en el faro", estado: "activa" },
    ]);
    expect((await verMesa(beto, codigo))!.misionesPersonales).toEqual([]);
    // Una segunda en paralelo; sin título ya no sabe cuál actualizar.
    await herramienta("mision_personal", { personaje: "Ana", titulo: "Pagar la deuda" });
    expect((await herramienta("mision_personal", { personaje: "Ana", descripcion: "x" })).is_error).toBe(
      true,
    );
    await herramienta("mision_personal", { personaje: "Ana", titulo: "pagar la DEUDA", estado: "fallida" });
    const registro = (await verMesa(beto, codigo))!.tiradas.map((t) => t.texto);
    expect(registro).toContain("Ana tiene una misión personal nueva");
    expect(registro).toContain("Ana perdió su misión personal");
    await herramienta("mision_personal", { personaje: "Ana", estado: "completada" });
    expect((await verMesa(ana, codigo))!.misionesPersonales.map((m) => [m.titulo, m.estado])).toEqual([
      ["Encontrar a su hermana", "completada"],
      ["Pagar la deuda", "fallida"],
    ]);

    // Inspiración: se gana una, se gasta en una tirada con ventaja.
    await herramienta("dar_inspiracion", { personaje: "Ana", motivo: "cubrió a Beto" });
    expect((await herramienta("dar_inspiracion", { personaje: "Ana", motivo: "otra" })).is_error).toBe(true);
    expect((await verMesa(ana, codigo))!.inspiracion).toBe(true);
    expect((await verMesa(beto, codigo))!.tiradas[0]!.texto).toBe("Ana ganó inspiración: cubrió a Beto");
    await herramienta("pedir_tirada", { personaje: "Ana", tirada: "sigilo", cd: 12 });
    expect((await verMesa(ana, codigo))!.pendientes[0]).toMatchObject({ mia: true, conInspiracion: true });
    expect((await verMesa(beto, codigo))!.pendientes[0]).toMatchObject({ mia: false, conInspiracion: false });
    await tirarPedida(ana, codigo, crearRng(5), true);
    const despues = (await verMesa(ana, codigo))!;
    expect(despues.inspiracion).toBe(false);
    expect(despues.tiradas[0]!.texto).toMatch(
      /^Ana tiró Sigilo: \d+ contra 12 \(dados \d+ y \d+, .*· con inspiración$/,
    );
    await herramienta("pedir_tirada", { personaje: "Ana", tirada: "sigilo", cd: 12 });
    await expect(tirarPedida(ana, codigo, crearRng(5), true)).rejects.toThrow(/No tenés inspiración/);
    await tirarPedida(ana, codigo, crearRng(5));
  });

  it("monedas y tienda: el DM abre la tienda, el jugador compra solo con lo que tiene", async () => {
    const herramienta = (nombre: string, entrada: object) =>
      ejecutarHerramienta(
        campania,
        uso(`toolu_${crypto.randomUUID().slice(0, 8)}`, nombre, entrada),
        crearRng(5),
      );
    await herramienta("dar_monedas", { personaje: "Ana", po: 20, motivo: "recompensa del alcalde" });
    expect(
      (await herramienta("dar_monedas", { personaje: "Ana", po: -100, motivo: "soborno" })).content,
    ).toMatch(/No alcanza: cuesta 100 po y tiene 20 po/);
    await herramienta("abrir_tienda", {
      mercader: "Mirna",
      objetos: [
        { nombre: "Cuerda de cáñamo", tipo: "equipo", precio_po: 1, stock: 1 },
        { nombre: "Caballo de monta", tipo: "equipo", precio_po: 75 },
      ],
    });
    const mesa = (await verMesa(ana, codigo))!;
    expect(mesa.monedas).toBe("20 po");
    const [tienda] = mesa.tiendas;
    expect(tienda!.objetos.map((o) => [o.nombre, o.precio, o.alcanza])).toEqual([
      ["Cuerda de cáñamo", "1 po", true],
      ["Caballo de monta", "75 po", false],
    ]);
    const [cuerda, caballo] = tienda!.objetos;
    await expect(comprar(ana, codigo, tienda!.pnjId, caballo!.id)).rejects.toThrow(/No alcanza/);
    await comprar(ana, codigo, tienda!.pnjId, cuerda!.id);
    await expect(comprar(ana, codigo, tienda!.pnjId, cuerda!.id)).rejects.toThrow(/ya no está/);
    await herramienta("dar_monedas", { personaje: "Ana", po: -4.5, motivo: "la posada" });

    const despues = (await verMesa(ana, codigo))!;
    expect(despues.monedas).toBe("14 po, 5 pp");
    expect(despues.tiendas[0]!.objetos.map((o) => o.nombre)).toEqual(["Caballo de monta"]);
    expect(despues.tiradas.map((t) => t.texto).slice(0, 4)).toEqual([
      "Ana pagó 4 po, 5 pp (la posada)",
      "Ana le compró Cuerda de cáñamo a Mirna por 1 po",
      "Mirna abrió su tienda",
      "Ana recibió 20 po (recompensa del alcalde)",
    ]);
    const [inv] = await db()`select i.cantidad from inventario i join objeto o on o.id = i.objeto_id
      join personaje p on p.id = i.personaje_id where p.perfil_id = ${ana} and o.nombre = 'Cuerda de cáñamo'`;
    expect(inv).toEqual({ cantidad: 1 });

    // Vender: la mitad del precio, y desaparece del inventario.
    await herramienta("dar_objeto", { personaje: "Ana", objeto: "Capa de protección", tipo: "magico" });
    const conCapa = (await verMesa(ana, codigo))!;
    const capa = conCapa.vendibles.find((v) => v.nombre === "Capa de protección")!;
    expect(capa.paga).toBe("125 po");
    await vender(ana, codigo, tienda!.pnjId, capa.id);
    await expect(vender(ana, codigo, tienda!.pnjId, capa.id)).rejects.toThrow(/Ya no tenés/);
    expect((await verMesa(ana, codigo))!.monedas).toBe("139 po, 5 pp");
    await herramienta("dar_monedas", { personaje: "Ana", po: -125, motivo: "devolución" });

    // Botín mayor: monedas más un objeto mágico con su efecto, a la vista en el registro y para el DM.
    const botin = JSON.parse(
      (await herramienta("tirar_botin", { personaje: "Ana", importancia: "mayor" })).content as string,
    );
    expect(botin).toMatchObject({ personaje: "Ana", objeto: expect.any(String), efecto: expect.any(String) });
    expect((await verMesa(beto, codigo))!.tiradas[0]!.texto).toBe(
      `Ana encontró ${botin.monedas} y ${botin.objeto} (${botin.rareza}): ${botin.efecto}`,
    );
    const [magico] = await db()`select o.rareza, o.datos->>'efecto' as efecto from inventario i
      join objeto o on o.id = i.objeto_id join personaje p on p.id = i.personaje_id
      where p.perfil_id = ${ana} and o.nombre = ${botin.objeto}`;
    expect(magico!.efecto).toBe(botin.efecto);

    await herramienta("cambiar_escena", { titulo: "El camino" });
    expect((await verMesa(ana, codigo))!.tiendas).toEqual([]);
  });

  it("mientras el DM contesta un secreto, solo su dueño lo ve pensando", async () => {
    await enviarMensaje(ana, codigo, "Me guardo la llave", true);
    const [t] = await db()`insert into turno (campania_id) values (${campania}) returning id`;
    try {
      await db()`update mensaje set turno_id = ${t!.id}
        where campania_id = ${campania} and contenido = 'Me guardo la llave'`;
      expect((await verMesa(ana, codigo))!.pensando).toBe(true);
      expect((await verMesa(beto, codigo))!.pensando).toBe(false);
    } finally {
      await db()`delete from mensaje where turno_id = ${t!.id}`;
      await db()`delete from turno where id = ${t!.id}`;
    }
  });

  it("los objetos mágicos suman solos: CA, salvaciones, atributos, armas y pociones", async () => {
    const herramienta = (nombre: string, entrada: object) =>
      ejecutarHerramienta(
        campania,
        uso(`toolu_${crypto.randomUUID().slice(0, 8)}`, nombre, entrada),
        crearRng(5),
      );
    // El botín del test anterior puede haber dejado otro objeto mágico: se compara contra antes.
    const antes = (await verHoja(ana, codigo))!;
    for (const objeto of ["Capa de protección", "Cinturón de fuerza de gigante de fuego", "Espada larga +1"])
      await herramienta("dar_objeto", { personaje: "Ana", objeto, tipo: "magico" });
    await herramienta("dar_objeto", {
      personaje: "Ana",
      objeto: "poción de curación",
      tipo: "consumible",
      cantidad: 2,
    });
    // La capa y el cinturón piden sintonía: hasta entonces no suman.
    expect((await verHoja(ana, codigo))!.ca).toBe(antes.ca);
    for (const sintonizar of ["Capa de protección", "Cinturón de fuerza"])
      await herramienta("ponerse", { personaje: "Ana", sintonizar });

    const h = (await verHoja(ana, codigo))!;
    expect(h.ca).toBe(antes.ca + 1);
    expect(h.calculo.salvaciones.des).toBe(antes.calculo.salvaciones.des + 1);
    expect(h.ficha.atributos.fue).toBe(25);
    // Fuerza 25 (+7) + competencia 2 + magia 1; daño +7 +1.
    expect(h.ataques).toContain("Espada larga +1: +10, 1d8+8 cortante");
    expect(h.pociones).toEqual([
      { id: expect.any(String), nombre: "Poción de curación", cantidad: 2, cura: "2d4+2" },
    ]);
    const ctx = await armarContexto({ generarObjeto: async () => ({}) } as never, campania);
    const estado = JSON.stringify(ctx);
    expect(estado).toContain(`CA ${h.ca}`);
    expect(estado).toContain("Espada larga +1: +10, 1d8+8 cortante");

    await db()`update personaje set pv_actual = 2 where perfil_id = ${ana}`;
    const r = await tomarPocion(ana, codigo, h.pociones[0]!.id, crearRng(1));
    expect(r.pv).toBe(Math.min(12, 2 + r.curado));
    expect((await verHoja(ana, codigo))!.pociones[0]!.cantidad).toBe(1);
    expect((await verMesa(beto, codigo))!.tiradas[0]!.texto).toMatch(
      /^Ana tomó Poción de curación y recuperó \d+ PV/,
    );
    await expect(tomarPocion(beto, codigo, h.pociones[0]!.id)).rejects.toThrow(/esa poción/);
  });

  it("cada mensaje, evento o turno avisa a la sala, salvo el uso de la IA", async () => {
    const antes = await avisos();
    await db()`insert into evento (campania_id, tipo, actor, datos) values (${campania}, 'uso_ia', 'sistema', '{}')`;
    expect(await avisos()).toBe(antes);
    await enviarMensaje(ana, codigo, "Grito hola");
    await db()`insert into turno (campania_id) values (${campania})`;
    expect(await avisos()).toBe(antes + 2);
  });
});
