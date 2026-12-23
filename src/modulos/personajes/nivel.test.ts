// Contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea, como en CI.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearSala, guardarPerfil, unirseASala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import {
  completarElecciones,
  guardarPersonaje,
  prepararConjuros,
  subirDeNivel,
  verHoja,
  type Borrador,
} from "./index";

const ficha: Borrador = {
  nombre: "Lía",
  raza: "Humana",
  clase: "Guerrero",
  nivel: 3,
  xp: 2700,
  trasfondo: "",
  alineamiento: "",
  atributos: { fue: 16, des: 12, con: 14, intel: 10, sab: 10, car: 10 },
  pvMax: 28,
  pvActual: 20,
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
};

describe.skipIf(!process.env.DATABASE_URL)("subir de nivel (base real)", () => {
  const perfil = crypto.randomUUID();
  const maga = crypto.randomUUID();
  const clariga = crypto.randomUUID();
  let codigo = "";

  beforeAll(async () => {
    await guardarPerfil(perfil, "Lía");
    codigo = await crearSala({ perfilId: perfil, nombre: "Niveles", modoMuerte: "suave" });
    await guardarPersonaje(perfil, codigo, ficha);
    await guardarPerfil(maga, "Ruth");
    await unirseASala(maga, codigo);
    await guardarPersonaje(maga, codigo, {
      ...ficha,
      nombre: "Ruth",
      clase: "Mago",
      nivel: 1,
      xp: 300,
      pvMax: 6,
      pvActual: 6,
      conjuros: ["Luz (truco)", "Proyectil mágico"],
    });
    await guardarPerfil(clariga, "Paz");
    await unirseASala(clariga, codigo);
    await guardarPersonaje(clariga, codigo, {
      ...ficha,
      nombre: "Paz",
      clase: "Clérigo",
      nivel: 1,
      xp: 0,
      atributos: { ...ficha.atributos, sab: 16 },
      conjuros: ["Luz (truco)", "Bendecir"],
    });
  });

  afterAll(async () => {
    await db()`delete from campania where codigo_sala = ${codigo}`;
    await db()`delete from perfil where id = any(${[perfil, maga, clariga]}::uuid[])`;
    await db().end();
    delete (globalThis as { sqlDndIa?: unknown }).sqlDndIa;
  });

  it("con la XP justa sube, mejora atributos, gana PV y queda en el registro de la mesa", async () => {
    const antes = (await verHoja(perfil, codigo))!;
    // Guerrera de nivel 3 sin subclase: se pone al día al subir.
    expect(antes.subida).toMatchObject({
      nivel: 4,
      caras: 10,
      mejora: true,
      competencia: 2,
      pendientes: 1,
    });
    expect(antes.subida!.subclases![0]).toMatchObject({
      nombre: "Campeón",
      rasgos: ["Crítico mejorado: hacés crítico con 19 o 20"],
    });
    await expect(subirDeNivel(perfil, codigo, { pv: "promedio", subclase: "Campeón" })).rejects.toThrow(
      /elegí cuáles/,
    );

    const r = await subirDeNivel(perfil, codigo, {
      pv: "promedio",
      subclase: "Campeón",
      mejora: { tipo: "dos_a_uno", atributo: "con" },
    });
    // Con 14 → 16 (+2 → +3): el nivel 4 da 6 + 3 = 9 y los 3 de antes, 1 más cada uno.
    expect(r.texto).toBe("Lía subió a nivel 4: +12 PV, Constitución 16, Campeón");
    const despues = (await verHoja(perfil, codigo))!;
    expect(despues).toMatchObject({ nivel: 4, pvMax: 40, pvActual: 32, subida: null, xpSiguiente: 6500 });
    expect(despues.ficha.atributos.con).toBe(16);
    expect(despues).toMatchObject({
      subclase: "Campeón",
      rasgos: ["Crítico mejorado: hacés crítico con 19 o 20"],
    });
    const [e] =
      await db()`select datos->>'texto' as texto from evento where tipo = 'nivel' and actor = ${despues.id}`;
    expect(e!.texto).toBe(r.texto);

    await expect(subirDeNivel(perfil, codigo, { pv: "promedio" })).rejects.toThrow(
      "necesita 6500 XP y tiene 2700",
    );
  });

  it("una maga aprende dos conjuros de su lista, del nivel que le toca, que no tenga", async () => {
    const hoja = (await verHoja(maga, codigo))!;
    expect(hoja.subida!.magia).toMatchObject({ trucos: 0, conjuros: 2, nivelMaximo: 1 });
    expect(hoja.subida!.opciones.conjuros).toContainEqual({
      nombre: "Escudo",
      nivel: 1,
      queHace: expect.any(String),
    });
    expect(hoja.subida!.opciones.conjuros.map((c) => c.nombre)).not.toContain("Proyectil mágico");
    const subir = (conjuros: string[]) =>
      subirDeNivel(maga, codigo, { pv: "promedio", subclase: "Escuela de Evocación", conjuros });
    await expect(subir(["Escudo", "Proyectil mágico"])).rejects.toThrow("Ya tenés Proyectil mágico.");
    await expect(subir(["Escudo", "Curar heridas"])).rejects.toThrow(
      /no es un conjuro de nivel 1 que pueda aprender un mago/,
    );
    const r = await subir(["escudo", "Dormir"]);
    expect(r.texto).toBe("Ruth subió a nivel 2: +6 PV, Escuela de Evocación, aprendió Escudo, Dormir");
    const despues = (await verHoja(maga, codigo))!;
    expect(despues.conjuros).toEqual(["Luz (truco)", "Proyectil mágico", "Escudo", "Dormir"]);
    expect(despues.rasgos).toHaveLength(2); // Sabio de la evocación y Esculpir conjuros
  });

  it("una clériga prepara conjuros de toda su lista, hasta su límite y fuera de combate", async () => {
    const [prepara] = (await verHoja(clariga, codigo))!.prepara;
    // Sabiduría 16 (+3) + nivel 1 = 4 preparados, de nivel 1.
    expect(prepara).toMatchObject({ cuantos: 4, nivelMaximo: 1, preparados: ["Bendecir"] });
    expect(prepara!.opciones).toContainEqual({
      nombre: "Santuario",
      nivel: 1,
      queHace: expect.any(String),
    });
    await expect(prepararConjuros(clariga, codigo, ["Escudo"])).rejects.toThrow(
      /no es un conjuro de tu lista/,
    );
    await expect(
      prepararConjuros(clariga, codigo, [
        "Bendecir",
        "Santuario",
        "Curar heridas",
        "Escudo de la fe",
        "Rayo guiado",
      ]),
    ).rejects.toThrow("Podés tener 4 preparados, no 5.");
    await prepararConjuros(clariga, codigo, ["curar heridas", "Santuario", "Palabra sanadora"]);
    expect((await verHoja(clariga, codigo))!.conjuros).toEqual([
      "Luz (truco)",
      "Curar heridas",
      "Santuario",
      "Palabra sanadora",
    ]);
    const [c] = await db()`select id from campania where codigo_sala = ${codigo}`;
    await db()`insert into combate (campania_id) values (${c!.id})`;
    await expect(prepararConjuros(clariga, codigo, ["Bendecir"])).rejects.toThrow(/En pleno combate/);
    await db()`delete from combate where campania_id = ${c!.id}`;
    // Con su dominio, los suyos están siempre listos, no se eligen y no ocupan lugar.
    await completarElecciones(clariga, codigo, { "subclase:clerigo": ["Dominio de la Guerra"] });
    const h = (await verHoja(clariga, codigo))!;
    expect(h.conjuros).toEqual([
      ...["Luz (truco)", "Curar heridas", "Santuario", "Palabra sanadora", "Favor divino", "Escudo de la fe"],
    ]);
    expect(h.prepara[0]!.opciones.map((o) => o.nombre)).not.toContain("Favor divino");
    expect(h.prepara[0]!.preparados).toHaveLength(3);
    // A Lía (guerrera) no le corresponde.
    await expect(prepararConjuros(perfil, codigo, ["Bendecir"])).rejects.toThrow(/no prepara/);
  });

  it("la maga prepara de su libro: lo demás solo como ritual", async () => {
    await db()`update personaje set conjuros = conjuros || '{Detectar magia}' where nombre = 'Ruth'
      and campania_id = (select id from campania where codigo_sala = ${codigo})`;
    expect((await verHoja(maga, codigo))!.prepara[0]).toMatchObject({ cuantos: 2, sinElegir: true });
    await expect(prepararConjuros(maga, codigo, ["Bendecir"])).rejects.toThrow("no está en tu libro");
    await prepararConjuros(maga, codigo, ["Escudo", "Dormir"]);
    const h = (await verHoja(maga, codigo))!;
    expect(h.conjuros).toEqual(["Luz (truco)", "Escudo", "Dormir"]);
    expect(h.prepara[0]).toMatchObject({ preparados: ["Escudo", "Dormir"], sinElegir: false });
    expect(h.conjurosExplicados.at(-1)).toMatchObject({
      texto: "Detectar magia",
      datos: expect.stringContaining("solo como ritual"),
    });
  });

  it("quien aprende sus conjuros puede cambiar uno al subir", async () => {
    const id = (await verHoja(clariga, codigo))!.id;
    await db()`update personaje set clase = 'brujo', subclase = 'El Diabólico', xp = 300, conjuros = '{Luz (truco),Mal de ojo,Hechizar persona}' where id = ${id}`;
    const h = (await verHoja(clariga, codigo))!;
    expect(h.subida!.cambio!.deja.map((c) => c.nombre)).toEqual(["Hechizar persona", "Mal de ojo"]);
    const nuevo = h.subida!.opciones.conjuros[0]!.nombre;
    const otro = h.subida!.cambio!.aprende.find((c) => c.nombre !== nuevo)!.nombre;
    const elecciones = Object.fromEntries(
      h.subida!.elecciones.map((e) => [e.id, e.opciones.slice(0, e.cuantos).map((o) => o.valor)]),
    );
    const subir = (deja: string, aprende: string) =>
      subirDeNivel(clariga, codigo, {
        pv: "promedio",
        conjuros: [nuevo],
        elecciones,
        cambio: { deja, aprende },
      });
    await expect(subir("Bendecir", otro)).rejects.toThrow(/que puedas dejar/);
    await expect(subir("Mal de ojo", "Bendecir")).rejects.toThrow(/aprender en su lugar/);
    await expect(subir("Mal de ojo", nuevo)).rejects.toThrow(/ya lo elegiste/);
    expect((await subir("Mal de ojo", otro)).texto).toContain(`cambió Mal de ojo por ${otro}`);
    expect((await verHoja(clariga, codigo))!.conjuros).toEqual([
      "Luz (truco)",
      otro,
      "Hechizar persona",
      nuevo,
    ]);
  });

  it("completa lo que le falta, y no se elige dos veces", async () => {
    const antes = (await verHoja(perfil, codigo))!;
    expect(antes.faltan.map((x) => x.id)).toEqual(["estilo_guerrero"]);
    const estilo = { estilo_guerrero: ["Combate con dos armas"] };
    const r = await completarElecciones(perfil, codigo, estilo);
    expect(r.texto).toBe("Lía completó su hoja: Estilo de combate: Combate con dos armas");
    expect((await verHoja(perfil, codigo))!.faltan).toEqual([]);
    await expect(completarElecciones(perfil, codigo, estilo)).rejects.toThrow("No elegiste nada");
  });
});
