// Contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea, como en CI.
import { afterAll, describe, expect, it } from "vitest";
import { crearSala, guardarPerfil } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { crearRng } from "@/modulos/reglas";
import {
  cambiarFoto,
  ErrorImportacion,
  guardarPersonaje,
  leerFoto,
  tirarDadoLibre,
  tirarDesdeHoja,
  verHoja,
  type Borrador,
} from "./index";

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
  rasgos: ["Visión en la oscuridad"],
  equipo: ["Daga", "Cuerda"],
  ataques: ["Daga: +4, 1d4+2 perforante"],
  conjuros: [],
  monedas: { cobre: 12, plata: 0, electro: 0, oro: 0, platino: 0 },
  historia: "Había una vez…",
  inspiracion: false,
};

describe.skipIf(!process.env.DATABASE_URL)("guardar personaje (base real)", () => {
  const ana = crypto.randomUUID();
  const ajeno = crypto.randomUUID();
  let salaDeAna = "";

  afterAll(async () => {
    await db()`delete from campania where duenio_id = ${ana}`;
    await db()`delete from perfil where id in (${ana}, ${ajeno})`;
    await db().end();
    delete (globalThis as { sqlDndIa?: unknown }).sqlDndIa;
  });

  it("guarda, y al volver a importar reemplaza el mismo personaje", async () => {
    await guardarPerfil(ana, "Ana");
    await guardarPerfil(ajeno, "Ajeno");
    const codigo = await crearSala({ perfilId: ana, nombre: "La cripta", modoMuerte: "suave" });

    await guardarPersonaje(ana, codigo, franco);
    await guardarPersonaje(ana, codigo, {
      ...franco,
      nivel: 2,
      pvMax: 20,
      pvActual: 0,
      alineamiento: "Neutral",
    });

    const filas = await db()`select p.nivel, p.pv_max, p.pv_actual, p.estado, p.alineamiento, p.trasfondo,
        p.competencias, p.rasgos, p.equipo, p.ataques, p.mo_cobre, p.fue, p.origen, p.version
      from personaje p join campania c on c.id = p.campania_id
      where c.codigo_sala = ${codigo} and p.perfil_id = ${ana}`;
    expect(filas).toEqual([
      {
        nivel: 2,
        pv_max: 20,
        pv_actual: 0,
        estado: "inconsciente",
        alineamiento: "Neutral",
        trasfondo: "Noble",
        competencias: ["salvacion:fue", "habilidad:atletismo"],
        rasgos: ["Visión en la oscuridad"],
        equipo: ["Daga", "Cuerda"],
        ataques: ["Daga: +4, 1d4+2 perforante"],
        mo_cobre: 12,
        fue: 15,
        origen: "pdf",
        version: 2,
      },
    ]);

    await expect(guardarPersonaje(ajeno, codigo, franco)).rejects.toThrow(ErrorImportacion);
    // Otro no entra con más nivel que el grupo.
    const [{ id }] = (await db()`select id from campania where codigo_sala = ${codigo}`) as unknown as [
      { id: string },
    ];
    await db()`insert into miembro (campania_id, perfil_id, rol) values (${id}, ${ajeno}, 'jugador')`;
    await expect(guardarPersonaje(ajeno, codigo, { ...franco, nivel: 20 })).rejects.toThrow(
      /grupo va por el 2/,
    );
    await db()`delete from miembro where campania_id = ${id} and perfil_id = ${ajeno}`;
    salaDeAna = codigo;
  });

  it("la hoja se lee con sus bonos y una tirada queda en el registro", async () => {
    await guardarPersonaje(ana, salaDeAna, franco);
    const hoja = await verHoja(ana, salaDeAna);
    expect(hoja).toMatchObject({ nombre: "Franco", pvActual: 12, ca: 14 });
    expect(hoja?.calculo.habilidades.atletismo).toBe(4);
    expect(await verHoja(ajeno, salaDeAna)).toBeNull();

    const r = await tirarDesdeHoja(
      ana,
      salaDeAna,
      { tipo: "habilidad", habilidad: "atletismo" },
      crearRng(7),
    );
    expect(r).toMatchObject({ nombre: "Atletismo", bono: 4 });
    expect(r.tirada.total).toBe(r.tirada.natural + 4);
    const [evento] = await db()`select e.tipo, e.actor, e.datos from evento e
      join campania c on c.id = e.campania_id where c.codigo_sala = ${salaDeAna}`;
    expect(evento).toMatchObject({
      tipo: "tirada",
      actor: hoja!.id,
      datos: { nombre: "Atletismo", total: r.tirada.total },
    });

    await expect(
      tirarDesdeHoja(ajeno, salaDeAna, { tipo: "atributo", atributo: "fue" }, crearRng(1)),
    ).rejects.toThrow(ErrorImportacion);
    // Con inspiración: dos dados, se queda con el mejor y la gasta; sin inspiración no se puede.
    const fue = { tipo: "atributo", atributo: "fue" } as const;
    await expect(tirarDesdeHoja(ana, salaDeAna, fue, crearRng(1), true)).rejects.toThrow(/inspiración/);
    await db()`update personaje set inspiracion = true where id = ${hoja!.id}`;
    expect((await verHoja(ana, salaDeAna))!.inspiracion).toBe(true);
    const ventaja = await tirarDesdeHoja(ana, salaDeAna, fue, crearRng(1), true);
    expect(ventaja.tirada.d20).toHaveLength(2);
    expect(ventaja.tirada.natural).toBe(Math.max(...ventaja.tirada.d20));
    expect((await verHoja(ana, salaDeAna))!.inspiracion).toBe(false);

    // Un dado suelto: del 1 a sus caras, anotado para la mesa; solo los que existen y con personaje.
    const { total: d6 } = await tirarDadoLibre(ana, salaDeAna, 6, crearRng(3));
    expect(d6).toBeGreaterThanOrEqual(1);
    expect(d6).toBeLessThanOrEqual(6);
    const [libre] = await db()`select e.datos from evento e join campania c on c.id = e.campania_id
      where c.codigo_sala = ${salaDeAna} and e.datos->>'libre' = 'true'`;
    expect(libre!.datos).toEqual({ libre: true, caras: 6, total: d6, valores: [d6], suma: 0 });
    await expect(tirarDadoLibre(ana, salaDeAna, 7)).rejects.toThrow(/no existe/);
    // Cada tirada le llega al DM como «Tiré …», aunque no la haya pedido con el botón.
    const avisos = await db()`select m.contenido from mensaje m join campania c on c.id = m.campania_id
      where c.codigo_sala = ${salaDeAna} and m.autor_tipo = 'jugador' order by m.created_at`;
    expect(avisos.map((m) => m.contenido)).toEqual([
      `Tiré Atletismo: ${r.tirada.total} (dado ${r.tirada.natural}, +4)`,
      expect.stringMatching(/^Tiré Fuerza: \d+ \(dado \d+ y \d+, [+-]\d+\) · con inspiración$/),
      `Tiré un d6: ${d6}`,
    ]);
    await expect(tirarDadoLibre(ajeno, salaDeAna, 6)).rejects.toThrow(ErrorImportacion);
    // Varios dados con una suma, en una sola tirada.
    const varios = await tirarDadoLibre(ana, salaDeAna, 6, crearRng(3), 2, 3);
    expect(varios.total).toBeGreaterThanOrEqual(5);
    expect(varios.total).toBeLessThanOrEqual(15);
    await expect(tirarDadoLibre(ana, salaDeAna, 6, crearRng(3), 11)).rejects.toThrow(/de 1 a 10/);
  });

  it("la foto la cambia su jugador, la ve su sala y nadie más; otro personaje no la hereda", async () => {
    const jpeg = (n: number) => new Uint8Array([0xff, 0xd8, 0xff, n, 0xff, 0xd9]);
    await cambiarFoto(ana, salaDeAna, jpeg(1));
    const primera = (await verHoja(ana, salaDeAna))!.foto!;
    expect([...(await leerFoto(ana, primera))!]).toEqual([...jpeg(1)]);
    expect(await leerFoto(ajeno, primera)).toBeNull();
    // Cambiarla le da otra dirección, y la vieja deja de existir.
    await cambiarFoto(ana, salaDeAna, jpeg(2));
    const segunda = (await verHoja(ana, salaDeAna))!.foto!;
    expect(segunda).not.toBe(primera);
    expect(await leerFoto(ana, primera)).toBeNull();
    await expect(cambiarFoto(ajeno, salaDeAna, jpeg(3))).rejects.toThrow(ErrorImportacion);
    await expect(cambiarFoto(ana, salaDeAna, new TextEncoder().encode("<svg>hola</svg>"))).rejects.toThrow(
      /no es una foto/,
    );
    await expect(cambiarFoto(ana, salaDeAna, new Uint8Array(300_001))).rejects.toThrow(/pesa/);
    await db()`update personaje set nombre = 'Otra' where foto = ${segunda}`;
    await guardarPersonaje(ana, salaDeAna, franco);
    expect((await verHoja(ana, salaDeAna))!.foto).toBeNull();
    expect(await leerFoto(ana, segunda)).toBeNull();
  });
});
