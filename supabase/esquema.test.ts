// Aplica todas las migraciones en un Postgres en memoria (PGlite) y verifica constraints y RLS.
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const dir = join(import.meta.dirname, "migrations");
const CAMPANIA = "aaaaaaaa-0000-0000-0000-000000000001";
const OTRA = "aaaaaaaa-0000-0000-0000-000000000002";
const DUENIO = "11111111-1111-1111-1111-111111111111";
const JUGADOR = "22222222-2222-2222-2222-222222222222";
const AJENO = "33333333-3333-3333-3333-333333333333";

let db: PGlite;

// Stub de lo que Supabase trae de fábrica: el schema auth, auth.uid() y el rol authenticated.
const stubSupabase = `
  create schema auth;
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create role authenticated;`;

const personaje = (perfil: string, nombre: string, estado = "consciente") => `
  insert into personaje (campania_id, perfil_id, nombre, raza, clase, fue, des, con, intel, sab, car,
    pv_max, pv_actual, ca, origen, estado)
  values ('${CAMPANIA}', '${perfil}', '${nombre}', 'alto elfo', 'guerrero', 15, 15, 14, 9, 10, 12,
    12, 12, 14, 'pdf', '${estado}') returning id`;

async function como(uid: string, sql: string) {
  await db.exec(`set role authenticated; set test.uid = '${uid}'`);
  try {
    return (await db.query(sql)).rows;
  } finally {
    await db.exec("reset role; reset test.uid");
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(stubSupabase);
  for (const f of readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(readFileSync(join(dir, f), "utf8"));
  }
  await db.exec(`
    grant usage on schema public, auth to authenticated;
    grant select on all tables in schema public to authenticated;
    insert into perfil (id, nombre) values ('${DUENIO}', 'duenio'), ('${JUGADOR}', 'jugador'), ('${AJENO}', 'ajeno');
    insert into campania (id, duenio_id, nombre, codigo_sala, semilla) values
      ('${CAMPANIA}', '${DUENIO}', 'C1', 'ABC123', 42),
      ('${OTRA}', '${AJENO}', 'C2', 'XYZ789', 7);
    insert into campania_secreto values ('${CAMPANIA}', '{}', '{"villano": "secreto"}');
    insert into miembro (campania_id, perfil_id, rol) values
      ('${CAMPANIA}', '${DUENIO}', 'duenio'), ('${CAMPANIA}', '${JUGADOR}', 'jugador'), ('${OTRA}', '${AJENO}', 'duenio');`);
});

describe("constraints", () => {
  it("un jugador tiene un solo personaje vivo por campaña, pero puede crear otro si murió", async () => {
    await db.exec(personaje(DUENIO, "Franco"));
    await expect(db.exec(personaje(DUENIO, "Clon"))).rejects.toThrow(/personaje_vivo_uq/);
    await db.exec(`update personaje set estado = 'muerto', pv_actual = 0 where nombre = 'Franco'`);
    await expect(db.exec(personaje(DUENIO, "Franco II"))).resolves.toBeDefined();
  });

  it("solo puede haber un turno en curso por campaña (es el lock del DM)", async () => {
    await db.exec(`insert into turno (campania_id) values ('${CAMPANIA}')`);
    await expect(db.exec(`insert into turno (campania_id) values ('${CAMPANIA}')`)).rejects.toThrow(
      /turno_en_curso_uq/,
    );
    await db.exec(`update turno set estado = 'terminado' where campania_id = '${CAMPANIA}'`);
    await expect(db.exec(`insert into turno (campania_id) values ('${CAMPANIA}')`)).resolves.toBeDefined();
  });

  it("una herramienta del DM con el mismo tool_use_id no se registra dos veces", async () => {
    const ev = `insert into evento (campania_id, tipo, actor, tool_use_id, datos)
      values ('${CAMPANIA}', 'danio', 'dm', 'toolu_1', '{}')`;
    await db.exec(ev);
    await expect(db.exec(ev)).rejects.toThrow(/evento_campania_id_tool_use_id_key/);
  });

  it("el estado del personaje tiene que coincidir con sus PV", async () => {
    await expect(db.exec(`update personaje set pv_actual = 0 where nombre = 'Franco II'`)).rejects.toThrow(
      /personaje_estado_pv_check/,
    );
    await expect(
      db.exec(`update personaje set fallos_muerte = 4 where nombre = 'Franco II'`),
    ).rejects.toThrow(/fallos_muerte/);
  });

  it("no se pueden gastar más dados de golpe que el nivel", async () => {
    await expect(
      db.exec(`update personaje set dados_golpe_usados = 2 where nombre = 'Franco II'`),
    ).rejects.toThrow(/personaje_dados_golpe_check/);
  });

  it("los PV de un personaje en combate viven en personaje, no en participante", async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into combate (campania_id, estado) values ('${CAMPANIA}', 'terminado') returning id`,
    );
    const { rows: pj } = await db.query<{ id: string }>(
      `select id from personaje where nombre = 'Franco II'`,
    );
    const insertar = (pv: string) =>
      db.exec(`insert into participante (combate_id, personaje_id, nombre, iniciativa, pv_actual, pv_max, ca)
        values ('${rows[0]!.id}', '${pj[0]!.id}', 'Franco II', 12, ${pv}, 14)`);
    await expect(insertar("12, 12")).rejects.toThrow(/participante_pv_check/);
    await expect(insertar("null, null")).resolves.toBeDefined();
  });

  it("el turno actual tiene que estar dentro del orden guardado", async () => {
    await expect(
      db.exec(`insert into combate (campania_id, estado, orden, turno_idx)
        values ('${CAMPANIA}', 'terminado', array[gen_random_uuid()], 1)`),
    ).rejects.toThrow(/combate_turno_check/);
  });

  it("un participante de combate es exactamente uno de personaje, monstruo o PNJ", async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into combate (campania_id) values ('${CAMPANIA}') returning id`,
    );
    await expect(
      db.exec(`insert into participante (combate_id, nombre, iniciativa, pv_actual, pv_max, ca)
        values ('${rows[0]!.id}', 'nadie', 10, 5, 5, 12)`),
    ).rejects.toThrow(/participante_check/);
  });
});

describe("RLS (como usuario autenticado sin privilegios)", () => {
  it("un miembro ve su campaña y uno que no es miembro no", async () => {
    expect(await como(JUGADOR, "select id from campania")).toEqual([{ id: CAMPANIA }]);
    expect(await como(AJENO, `select id from campania where id = '${CAMPANIA}'`)).toEqual([]);
  });

  it("nadie lee la biblia del mundo, la memoria del DM ni los turnos (spoilers)", async () => {
    await db.exec(
      `insert into hecho (campania_id, texto) values ('${CAMPANIA}', 'el posadero es el villano')`,
    );
    expect(await como(DUENIO, "select * from campania_secreto")).toEqual([]);
    expect(await como(DUENIO, "select * from hecho")).toEqual([]);
    expect(await como(DUENIO, "select * from turno")).toEqual([]);
  });

  it("un mensaje secreto solo lo ve su destinatario", async () => {
    const { rows } = await db.query<{ id: string }>(personaje(JUGADOR, "Mira"));
    await db.exec(`insert into mensaje (campania_id, autor_tipo, destinatario_id, contenido)
      values ('${CAMPANIA}', 'dm', '${rows[0]!.id}', 'Notás una trampilla bajo la alfombra')`);
    expect(await como(JUGADOR, "select contenido from mensaje")).toHaveLength(1);
    expect(await como(DUENIO, "select contenido from mensaje")).toEqual([]);
  });

  it("los clientes no pueden escribir", async () => {
    await expect(como(JUGADOR, `update personaje set pv_actual = 999`)).rejects.toThrow(/permission denied/);
  });
});
