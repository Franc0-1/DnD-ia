// Contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea, como en CI.
import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearSala, gestionarCampania, guardarPerfil } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { guardarPersonaje, verHoja, type Borrador } from "@/modulos/personajes";
import { type Rng } from "@/modulos/reglas";
import { verCombate } from "./combate";
import { tirarPedida } from "./index";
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
  ataques: ["Maza: +5, 1d6+3 contundente"],
  conjuros: [],
  monedas: { cobre: 0, plata: 0, electro: 0, oro: 0, platino: 0 },
  historia: "",
  inspiracion: false,
  ...cambios,
});

/** Un dado que siempre saca lo mismo: 0 es un 1, 0.5 la mitad, 0.99 lo máximo. */
const fijo =
  (x: number): Rng =>
  () =>
    x;

describe.skipIf(!process.env.DATABASE_URL)(
  "exploración: luz, viajes, comida, caídas y peso (base real)",
  () => {
    const yo = crypto.randomUUID();
    const salas: string[] = [];
    let n = 0;
    const usar = async (campania: string, name: string, input: unknown, rng: Rng = fijo(0.5)) => {
      const r = await ejecutarYEmpezar(
        campania,
        { type: "tool_use", id: `toolu_x${n++}`, name, input } as Anthropic.ToolUseBlock,
        rng,
      );
      return {
        error: r.is_error === true,
        datos: JSON.parse(r.is_error ? "{}" : (r.content as string)),
        texto: r.content as string,
      };
    };
    const sala = async (cambios: Partial<Borrador> = {}) => {
      const codigo = await crearSala({ perfilId: yo, nombre: "Exploración", modoMuerte: "suave" });
      salas.push(codigo);
      await guardarPersonaje(yo, codigo, ficha("Ana", cambios));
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
    /** Tres lugares: Aldea—Bosque por un camino de 8 casillas, Bosque—Cueva por uno de 14; sin camino directo. */
    const region = async (campania: string) => {
      const [a] = await db()`insert into ubicacion (campania_id, nombre, bioma, x, y, visitada)
      values (${campania}, 'Aldea', 'llanura', 2, 2, true) returning id`;
      const [b] = await db()`insert into ubicacion (campania_id, nombre, bioma, x, y)
      values (${campania}, 'Bosque', 'bosque', 10, 2) returning id`;
      const [c] = await db()`insert into ubicacion (campania_id, nombre, bioma, x, y)
      values (${campania}, 'Cueva', 'rocoso', 2, 8) returning id`;
      await db()`insert into camino (campania_id, desde, hasta) values (${campania}, ${a!.id}, ${b!.id}),
      (${campania}, ${b!.id}, ${c!.id})`;
      await db()`update campania set ubicacion_id = ${a!.id} where id = ${campania}`;
    };
    /** Ana pegada a un goblin, con el turno, en el llano y con esa luz. */
    const pelea = async (campania: string, luz: string) => {
      await usar(campania, "iniciar_combate", { enemigos: [{ monstruo: "goblin" }], luz }, fijo(0.99));
      const [co] = await db()`select id from combate where campania_id = ${campania} and estado = 'activo'`;
      await db()`update participante set pos_x = 1, pos_y = 1 where combate_id = ${co!.id} and personaje_id is not null`;
      await db()`update participante set pos_x = 2, pos_y = 1 where combate_id = ${co!.id} and personaje_id is null`;
      await db()`update combate c set turno_idx = array_position(c.orden,
      (select id from participante where combate_id = c.id and personaje_id is not null)) - 1 where c.id = ${co!.id}`;
    };
    const modoDelAtaque = async (campania: string) => {
      await usar(campania, "atacar", { atacante: "Ana", objetivo: "Goblin", bono: 5, dados: "1d6+3" });
      return (await pendiente(campania))!.datos.modo as string;
    };
    const vistos = async (campania: string) =>
      (await verCombate(campania))!.vista.join("").replaceAll("0", "").length;

    beforeAll(async () => {
      await guardarPerfil(yo, "Yo");
    });
    afterAll(async () => {
      for (const codigo of salas) await gestionarCampania(yo, codigo, "borrar");
    });

    it("a oscuras no ve al goblin (desventaja); con una antorcha pelean parejo", async () => {
      const { campania } = await sala({ equipo: ["Paquete de explorador"] });
      await pelea(campania, "oscuridad");
      expect((await verCombate(campania))!.luz).toBe("oscuridad");
      expect(await vistos(campania)).toBe(1);
      expect(await modoDelAtaque(campania)).toBe("desventaja");

      const antorcha = await usar(campania, "luz", { quien: "Ana", fuente: "antorcha" });
      expect(antorcha.datos.hecho).toEqual(["Ana alumbra con una antorcha (le quedan 9)"]);
      expect(await vistos(campania)).toBeGreaterThan(20);
      expect((await verCombate(campania))!.luces[1]![1]).toBe("2");
      expect(await modoDelAtaque(campania)).toBe("normal");
      expect((await ana(campania)).efectos.luz).toBe("antorcha");

      expect((await usar(campania, "luz", { quien: "Ana", fuente: "linterna" })).texto).toMatch(
        /no tiene una linterna/,
      );
      await usar(campania, "luz", { quien: "Ana", fuente: "ninguna", ambiente: "tenue" });
      expect((await verCombate(campania))!.luz).toBe("tenue");
      expect((await ana(campania)).efectos.luz).toBeUndefined();
      expect(await modoDelAtaque(campania)).toBe("normal");
    });

    it("los que ven en la oscuridad pelean sin luz", async () => {
      const { campania } = await sala({ raza: "Enano de las colinas" });
      await pelea(campania, "oscuridad");
      expect(await vistos(campania)).toBeGreaterThan(20);
      expect(await modoDelAtaque(campania)).toBe("normal");
    });

    it("viajar cuenta millas, días, raciones, hambre y sed; el descanso largo baja el agotamiento si comen", async () => {
      const { campania } = await sala({ equipo: ["Raciones (2 días)"] });
      await region(campania);
      const ida = await usar(campania, "viajar", { lugar: "Bosque" });
      expect(ida.datos.viaje).toMatchObject({
        desde: "Aldea",
        millas: 24,
        horas_de_marcha: 8,
        dias: 1,
        dia_de_la_campania: 2,
      });
      expect((await ana(campania)).equipo).toEqual(["Raciones (1 día)"]);

      // Por el camino (14 casillas), no en línea recta; lento y sin agua.
      const vuelta = await usar(campania, "viajar", { lugar: "Cueva", ritmo: "lento", agua: "nada" });
      expect(vuelta.datos.viaje).toMatchObject({
        millas: 42,
        horas_de_marcha: 21,
        dias: 3,
        dia_de_la_campania: 5,
      });
      expect(vuelta.datos.viaje.ritmo).toMatch(/sigilo/);
      // Sin agua: 1 el primer día y 2 cada día después. Comió el primero y aguanta 5 sin comer.
      expect(await ana(campania)).toMatchObject({ equipo: [], sin_comer: 2, agotamiento: 5 });

      const descanso = await usar(campania, "descanso_largo", { comida: "del_lugar" });
      expect(descanso.datos.dia).toBe(6);
      expect(await ana(campania)).toMatchObject({ sin_comer: 0, agotamiento: 4 });
      // Sin comer, el descanso no lo baja.
      await usar(campania, "descanso_largo", { comida: "nada" });
      expect(await ana(campania)).toMatchObject({ sin_comer: 1, agotamiento: 4 });
    });

    it("marcha forzada con poca agua: una salvación de Constitución que, si la falla, agota", async () => {
      const { codigo, campania } = await sala({ equipo: ["Paquete de explorador"] });
      await region(campania);
      const r = await usar(campania, "viajar", { lugar: "Cueva", horas_por_dia: 10, agua: "poca" });
      expect(r.datos.viaje).toMatchObject({ millas: 66, dias: 3, marcha_forzada: "CD 12 de Constitución" });
      expect((await ana(campania)).equipo).toEqual(["Paquete de explorador (raciones: 7)"]);
      expect((await pendiente(campania))!.datos).toMatchObject({ cd: 15, agota: 2 });
      await tirarPedida(yo, codigo, fijo(0));
      expect((await ana(campania)).agotamiento).toBe(2);
    });

    it("el peso: pasado de peso anda a 5 pies y no puede viajar", async () => {
      const { codigo, campania } = await sala({
        atributos: { fue: 8, des: 14, con: 14, intel: 10, sab: 12, car: 10 },
        equipo: ["Cota de malla", "Paquete de explorador"],
      });
      await region(campania);
      expect((await verHoja(yo, codigo))!.carga).toMatchObject({
        libras: 114,
        capacidad: 120,
        velocidadMaxima: null,
      });
      await db()`update personaje set mo_oro = 1000 where campania_id = ${campania}`;
      expect((await verHoja(yo, codigo))!.carga).toMatchObject({ libras: 134, velocidadMaxima: 5 });
      expect((await usar(campania, "viajar", { lugar: "Bosque" })).texto).toMatch(
        /No pueden viajar así: Ana \(carga 134\/120 lb/,
      );
      await pelea(campania, "brillante");
      expect((await verCombate(campania))!.restantes).toBe(5);
    });

    it("caer y saltar", async () => {
      const { campania } = await sala();
      const caida = await usar(campania, "caer", { quien: "Ana", pies: 30 });
      expect(caida.datos).toMatchObject({ cae: "Ana", danio: 12, pv: "18/30", queda: "derribado" });
      expect((await ana(campania)).condiciones).toEqual(["derribado"]);
      expect((await usar(campania, "caer", { quien: "Ana", pies: 5 })).datos.pv).toBe("sin daño");
      expect((await ana(campania)).condiciones).toEqual(["derribado"]);

      expect((await usar(campania, "saltar", { personaje: "Ana", tipo: "largo" })).datos.alcanza_pies).toBe(
        16,
      );
      expect(
        (await usar(campania, "saltar", { personaje: "Ana", tipo: "alto", carrerilla: false, distancia: 4 }))
          .datos,
      ).toEqual({ personaje: "Ana", alcanza_pies: 3, llega: false });
    });
  },
);
