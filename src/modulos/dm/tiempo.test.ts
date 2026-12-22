// Contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea, como en CI.
import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { crearSala, unirseASala, gestionarCampania, guardarPerfil } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { guardarPersonaje, verHoja, type Borrador } from "@/modulos/personajes";
import { ejecutarHerramienta, tirarPedida } from "./index";
import { verMesa } from "./panel";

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
  pvActual: 7,
  pvTemp: 0,
  ca: 14,
  velocidad: 30,
  competencias: [],
  rasgos: ["Herramientas de herrero"],
  equipo: [],
  ataques: [],
  conjuros: [],
  monedas: { cobre: 0, plata: 0, electro: 0, oro: 100, platino: 0 },
  historia: "",
  inspiracion: false,
  ...cambios,
});

describe.skipIf(!process.env.DATABASE_URL)("tiempo libre (base real)", () => {
  const yo = crypto.randomUUID();
  const otro = crypto.randomUUID();
  const salas: string[] = [];
  let codigo = "";
  let campania = "";
  let n = 0;
  const pasar = async (input: unknown) => {
    const r = await ejecutarHerramienta(campania, {
      type: "tool_use",
      id: `toolu_t${n++}`,
      name: "tiempo_libre",
      input,
    } as Anthropic.ToolUseBlock);
    return { error: r.is_error === true, texto: r.content as string };
  };
  const fila = async (nombre: string) =>
    (await db()`select * from personaje where campania_id = ${campania} and nombre = ${nombre}`)[0]!;
  const dia = async () => (await db()`select dia from campania where id = ${campania}`)[0]!.dia;

  beforeAll(async () => {
    await guardarPerfil(yo, "Yo");
    await guardarPerfil(otro, "Otro");
  });
  beforeEach(async () => {
    codigo = await crearSala({ perfilId: yo, nombre: "Tiempo libre", modoMuerte: "suave" });
    salas.push(codigo);
    await unirseASala(otro, codigo);
    await guardarPersonaje(yo, codigo, ficha("Ana"));
    await guardarPersonaje(otro, codigo, ficha("Beto", { rasgos: [] }));
    campania = (await db()`select id from campania where codigo_sala = ${codigo}`)[0]!.id;
  });
  afterAll(async () => {
    for (const c of salas) await gestionarCampania(yo, c, "borrar");
  });

  it("fabrica en dos tramos: paga los materiales una vez, sigue lo empezado y al final lo tiene", async () => {
    await db()`update personaje set agotamiento = 3, condiciones = '{envenenado}' where campania_id = ${campania}`;
    const cota = {
      personaje: "Ana",
      que_hace: "fabricar",
      objeto: "Cota de malla",
      herramienta: "herramientas de herrero",
    };
    const uno = await pasar({ dias: 5, actividades: [{ ...cota, tipo_objeto: "armadura", precio_po: 75 }] });
    expect(uno.error).toBe(false);
    // 37 po 5 pp de materiales; fabricando no paga la vida modesta. Beto no figura: descansa y paga 5 po.
    expect(await fila("Ana")).toMatchObject({
      mo_oro: 62,
      mo_plata: 5,
      pv_actual: 30,
      agotamiento: 0,
      condiciones: [],
    });
    expect(await fila("Beto")).toMatchObject({ mo_oro: 95, pv_actual: 30 });
    expect(await dia()).toBe(6);
    expect((await verHoja(yo, codigo))!.proyectos).toMatchObject([{ que: "Cota de malla", hecho: 2500 }]);
    expect(
      (await verMesa(yo, codigo))!.tiradas.some((t) => /Pasan 5 días de tiempo libre/.test(t.texto)),
    ).toBe(true);

    // Con ayuda, el doble por día: los 50 po que faltan en 5 días.
    const dos = await pasar({
      dias: 5,
      actividades: [
        { ...cota, objeto: "cota de malla" },
        {
          personaje: "Beto",
          que_hace: "ayudar_a_fabricar",
          ayuda_a: "Ana",
          herramienta: "herramientas de herrero",
          sabe_usarla: true,
        },
      ],
    });
    expect(dos.texto).toMatch(/en 5 días: ya lo tiene/);
    expect(await fila("Ana")).toMatchObject({ mo_oro: 62, mo_plata: 5, proyectos: [] });
    expect((await fila("Beto")).mo_oro).toBe(95);
    expect((await verHoja(yo, codigo))!.lleva.join()).toMatch(/cota de malla/i);
  });

  it("lo que no se puede no cambia nada: sin herramienta, mágico, sin plata, a 0 PV", async () => {
    const espada = {
      que_hace: "fabricar",
      objeto: "Espada",
      precio_po: 15,
      herramienta: "herramientas de herrero",
    };
    expect((await pasar({ dias: 3, actividades: [{ ...espada, personaje: "Beto" }] })).texto).toMatch(
      /no figura/,
    );
    expect(
      (await pasar({ dias: 3, actividades: [{ ...espada, personaje: "Ana", objeto: "Capa de protección" }] }))
        .texto,
    ).toMatch(/es mágico/);
    // Ana ya había pagado cuando a Beto no le alcanza: se deshace todo.
    await db()`update personaje set mo_oro = 1 where campania_id = ${campania} and nombre = 'Beto'`;
    expect((await pasar({ dias: 10, actividades: [{ ...espada, personaje: "Ana" }] })).texto).toMatch(
      /A Beto no le alcanza/,
    );
    expect(await fila("Ana")).toMatchObject({ mo_oro: 100, proyectos: [] });
    await db()`update personaje set pv_actual = 0, estado = 'inconsciente' where campania_id = ${campania} and nombre = 'Beto'`;
    expect((await pasar({ dias: 1 })).texto).toMatch(/Beto está a 0 PV/);
    expect(await dia()).toBe(1);
  });

  it("entrena hasta aprenderlo (queda en su hoja) y el oficio paga la vida", async () => {
    await db()`update personaje set mo_oro = 1000 where campania_id = ${campania}`;
    const actividades = [
      { personaje: "Ana", que_hace: "entrenar", aprende: "idioma", tema: "Enano" },
      { personaje: "Beto", que_hace: "oficio" },
    ];
    await pasar({ dias: 200, actividades });
    // 200 po del maestro y 200 de vida modesta.
    expect((await fila("Ana")).mo_oro).toBe(600);
    expect((await fila("Beto")).mo_oro).toBe(1000);
    expect((await pasar({ dias: 60, actividades })).texto).toMatch(/aprendió: Idioma: Enano/);
    expect(await fila("Ana")).toMatchObject({ mo_oro: 490, proyectos: [] });
    expect((await verHoja(yo, codigo))!.rasgos).toContain("Idioma: Enano");
    expect((await pasar({ dias: 1, actividades: [actividades[0]] })).texto).toMatch(/ya aprendió/);
    expect(
      (
        await pasar({
          dias: 1,
          actividades: [{ personaje: "Beto", que_hace: "oficio", oficio: "espectaculo" }],
        })
      ).texto,
    ).toMatch(/Interpretación/);
  });

  it("recuperarse: el jugador tira la salvación y el resultado le llega al DM", async () => {
    const a = { personaje: "Ana", que_hace: "recuperarse", tema: "la fiebre" };
    expect((await pasar({ dias: 2, actividades: [a] })).texto).toMatch(/al menos 3 días/);
    expect((await pasar({ dias: 3, vida: "pobre", actividades: [a] })).error).toBe(false);
    expect(await fila("Ana")).toMatchObject({ mo_oro: 99, mo_plata: 4 });
    await tirarPedida(yo, codigo, () => 0.99);
    const [m] = await db()`select contenido from mensaje where campania_id = ${campania}
      order by created_at desc limit 1`;
    expect(m!.contenido).toMatch(/^Tiré .*recuperarse de la fiebre/);
  });
});
