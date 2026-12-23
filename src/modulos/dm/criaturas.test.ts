// Las criaturas que pelean con el grupo. Contra la base local.
import { ejecutarYEmpezar } from "./iniciativa-de-prueba";
import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { crearSala, guardarPerfil } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { guardarPersonaje, type Borrador } from "@/modulos/personajes";
import type { Rng } from "@/modulos/reglas";
import { ordenarMisCriaturas, tirarPedida, verMesa } from "./index";

const fijo =
  (n: number): Rng =>
  () =>
    n;
const d20 = (n: number) => fijo((n - 0.5) / 20);

const mago: Borrador = {
  nombre: "Ana",
  raza: "Humano",
  clase: "mago",
  nivel: 9,
  xp: 48000,
  trasfondo: "Sabio",
  alineamiento: "",
  atributos: { fue: 8, des: 18, con: 14, intel: 18, sab: 12, car: 10 },
  pvMax: 60,
  pvActual: 60,
  pvTemp: 0,
  ca: 14,
  velocidad: 30,
  competencias: [],
  rasgos: [],
  equipo: [],
  ataques: ["Daga: +8, 1d4+4 perforante"],
  conjuros: [
    "Conjurar animales",
    "Conjurar elemental",
    "Encontrar familiar",
    "Reanimar a los muertos",
    "Animar los objetos",
    "Bendecir",
  ],
  monedas: { cobre: 0, plata: 0, electro: 0, oro: 0, platino: 0 },
  historia: "",
  inspiracion: false,
};

describe.skipIf(!process.env.DATABASE_URL)("criaturas del grupo (base real)", () => {
  const ana = crypto.randomUUID();
  let codigo = "";
  let campania = "";
  let n = 0;
  const usar = async (name: string, input: unknown = {}, rng: Rng = d20(10)) =>
    (
      await ejecutarYEmpezar(
        campania,
        { type: "tool_use", id: `toolu_c${n++}`, name, input } as Anthropic.ToolUseBlock,
        rng,
      )
    ).content as string;
  const lanzar = (conjuro: string, x: Record<string, unknown> = {}, rng?: Rng) =>
    usar("lanzar_conjuro", { personaje: "Ana", conjuro, ...x }, rng);
  const pj = async () => (await db()`select * from personaje where campania_id = ${campania}`)[0]!;
  const deAna = async () =>
    db()`select pa.* from participante pa join combate c on c.id = pa.combate_id
      where c.campania_id = ${campania} and c.estado = 'activo' and pa.efectos ? 'aliado' order by pa.nombre`;
  const ubicar = async (quien: string, x: number, y: number) => {
    await db()`update participante pa set pos_x = ${x}, pos_y = ${y} from combate c
      where c.id = pa.combate_id and c.campania_id = ${campania} and pa.nombre = ${quien}`;
  };
  const pelea = async (monstruo = "zombi") => {
    const r = await usar("iniciar_combate", { enemigos: [{ monstruo }], mapa: "llano" }, d20(15));
    await ubicar("Ana", 1, 3);
    await ubicar(monstruo === "zombi" ? "Zombi" : monstruo, 9, 3);
    return r;
  };
  const combate = async () => (await verMesa(ana, codigo))!.combate!;

  beforeEach(async () => {
    await guardarPerfil(ana, "Ana");
    codigo = await crearSala({ perfilId: ana, nombre: "Criaturas", modoMuerte: "reglas" });
    await guardarPersonaje(ana, codigo, mago);
    campania = (await db()`select id from campania where codigo_sala = ${codigo}`)[0]!.id;
  });
  afterAll(async () => {
    await db()`delete from campania where duenio_id = ${ana}`;
    await db()`delete from perfil where id = ${ana}`;
    await db().end();
    delete (globalThis as { sqlDndIa?: unknown }).sqlDndIa;
  });

  it("Conjurar animales: aparecen donde pide, juegan solos, y se van con la concentración", async () => {
    await pelea();
    expect(await lanzar("Conjurar animales", { criaturas: [{ monstruo: "ogro" }] })).toContain("Pueden ser");
    expect((await pj()).concentracion).toBeNull();
    // El dado alto les da mejor iniciativa que a nadie: ya les pasó el turno de esta ronda.
    const r = await lanzar("Conjurar animales", { criaturas: [{ monstruo: "lobo" }], donde: "I4" }, d20(5));
    expect(r).toContain("Lobo de Ana 8");
    expect(await deAna()).toHaveLength(8);
    let co = await combate();
    expect(co.participantes.filter((p) => p.aliado?.de === "Ana")).toHaveLength(8);
    expect(co.participantes.find((p) => p.aliado)).toMatchObject({ enemigo: false, pv: "11/11" });
    const turno = await usar("pasar_turno", {}, d20(15));
    expect(turno).toContain('"atacante":"Lobo de Ana');
    expect(turno).toContain('"objetivo":"Zombi"');
    // El zombi no llega a ganarles: sin enemigos termina, y los lobos siguen con Ana, con la vida que les quedó.
    if ((await pj()).xp === mago.xp) await usar("terminar_combate", { motivo: "huyen" });
    const { criaturas } = (await pj()).efectos;
    expect(criaturas.length).toBeGreaterThan(5);
    // En la próxima pelea entran con ella; al soltar la concentración, desaparecen.
    expect(await pelea()).toContain("pelean_con_el_grupo");
    expect((await deAna()).length).toBe(criaturas.length);
    await usar("terminar_concentracion", { personaje: "Ana" });
    expect((await deAna()).every((x) => x.pv_actual === 0)).toBe(true);
    co = await combate();
    expect(co.participantes.find((p) => p.aliado)!.estado).toBe("caído");
    // El turno sigue de largo: ya no juegan.
    expect(await usar("pasar_turno", {}, d20(5))).not.toContain('"atacante":"Lobo');
  });

  it("el elemental que se queda sin control pasa al otro bando", async () => {
    expect(await lanzar("Conjurar elemental", { criaturas: [{ monstruo: "elemental de fuego" }] })).toContain(
      "Elemental de fuego de Ana",
    );
    await pelea();
    const antes = (await combate()).participantes.find((p) => p.nombre.startsWith("Elemental"))!;
    expect(antes.enemigo).toBe(false);
    await usar("terminar_concentracion", { personaje: "Ana" });
    const co = await combate();
    expect(co.participantes.find((p) => p.nombre.startsWith("Elemental"))).toMatchObject({
      enemigo: true,
      aliado: null,
    });
    await ubicar("Elemental de fuego de Ana", 2, 3);
    expect(await usar("pasar_turno", {}, d20(15))).toMatch(
      /"atacante":"Elemental de fuego de Ana","objetivo":"Ana"/,
    );
  });

  it("el familiar ayuda y no ataca; el nuevo reemplaza al anterior", async () => {
    await db()`update personaje set mo_oro = 100, equipo = '{Carbón incienso y hierbas (10 po)}' where campania_id = ${campania}`;
    const r = await lanzar("Encontrar familiar", { ritual: true, criaturas: [{ monstruo: "búho" }] });
    expect(r).toContain("Búho de Ana");
    await pelea();
    await ubicar("Búho de Ana", 8, 3);
    const [buho] = await deAna();
    await db()`update combate set orden = array_remove(orden, ${buho!.id}::uuid) || ${buho!.id}::uuid, turno_idx = 0,
      ronda = 1 where campania_id = ${campania}`;
    await db()`update combate set turno_idx = array_position(orden, (select id from participante
      where combate_id = combate.id and personaje_id is not null)) - 1 where campania_id = ${campania}`;
    const turno = await usar("pasar_turno", {}, d20(2));
    expect(turno).toContain('"ayuda":"Búho de Ana"');
    expect((await combate()).estados.join()).toContain("Búho de Ana ayuda a Ana");
    expect(await usar("atacar", { atacante: "Búho de Ana", objetivo: "Zombi" })).toContain("no ataca");
    await ordenarMisCriaturas(ana, codigo, { cual: null, que: "quieto", a: null });
    expect((await combate()).participantes.find((p) => p.aliado)!.aliado!.orden).toBe("quieto");
    await expect(ordenarMisCriaturas(ana, codigo, { cual: null, que: "atacar", a: null })).rejects.toThrow(
      "Eso no lo hace",
    );
  });

  it("los muertos vivientes: la orden cuesta la adicional, y sin renovar dejan de obedecer", async () => {
    await lanzar("Reanimar a los muertos", { nivel: 4, criaturas: [{ monstruo: "esqueleto", cantidad: 2 }] });
    await pelea();
    await db()`update combate set turno_idx = array_position(orden, (select id from participante
      where combate_id = combate.id and personaje_id is not null)) - 1 where campania_id = ${campania}`;
    await ordenarMisCriaturas(ana, codigo, { cual: null, que: "atacar", a: "Zombi" });
    const co = await combate();
    expect(co.participantes.filter((p) => p.aliado?.a === "Zombi")).toHaveLength(2);
    await expect(ordenarMisCriaturas(ana, codigo, { cual: null, que: "proteger", a: null })).rejects.toThrow(
      /adicional/,
    );
    await usar("terminar_combate", { motivo: "huyen" });
    await usar("descanso_largo", { comida: "del_lugar", agua: "hay" });
    expect((await pj()).efectos.criaturas).toMatchObject([{ vence: true }, { vence: true }]);
    await lanzar("Reanimar a los muertos", { renovar: true });
    expect((await pj()).efectos.criaturas).toMatchObject([{ vence: false }, { vence: false }]);
    await usar("descanso_largo", { comida: "del_lugar", agua: "hay" });
    expect(await usar("descanso_largo", { comida: "del_lugar", agua: "hay" })).toContain("ya_no_controla");
    expect((await pj()).efectos.criaturas).toBeUndefined();
  });

  it("un monstruo que hace salvar también se lo hace a una criatura, y curar y danio las tocan", async () => {
    await lanzar("Animar los objetos", { criaturas: [{ monstruo: "objeto animado grande" }] });
    await pelea("arania-gigante");
    await ubicar("Araña gigante", 5, 3);
    const cual = (await deAna())[0]!.nombre as string;
    await ubicar(cual, 4, 3);
    expect(await usar("criaturas", { personaje: "Ana", accion: "danio", cual, dados: "2d4" })).toContain(
      "/50",
    );
    await db()`update combate set orden = (select array_agg(pa.id order by pa.personaje_id is null, pa.efectos ? 'aliado')
      from participante pa where pa.combate_id = combate.id), turno_idx = 0 where campania_id = ${campania}`;
    const r = await usar("pasar_turno", {}, d20(19));
    // La telaraña que le tira lo hace salvar en el acto, sin pedirle nada a nadie.
    expect(r).toContain(`"contra":["${cual}"],"pasa":["${cual}: 19 contra 12`);
    await usar("criaturas", { personaje: "Ana", accion: "despedir" });
    expect((await pj()).efectos.criaturas).toBeUndefined();
  });

  it("el compañero del explorador pega desde donde está", async () => {
    await db()`update personaje set clase = 'explorador', subclase = 'Señor de las Bestias', nivel = 5, conjuros = '{}'
      where campania_id = ${campania}`;
    await usar("usar_rasgo", { personaje: "Ana", rasgo: "companero", bestia: "Lobo" });
    await pelea();
    await db()`update combate set turno_idx = array_position(orden, (select id from participante
      where combate_id = combate.id and personaje_id is not null)) - 1 where campania_id = ${campania}`;
    const atacar = () => usar("atacar", { atacante: "Ana", objetivo: "Zombi", con: "compañero" });
    await ubicar("Lobo de Ana", 2, 3);
    expect(await atacar()).toContain("está a 35 pies de Lobo de Ana");
    await ubicar("Lobo de Ana", 8, 3);
    expect(await atacar()).toContain('"pendiente":true');
    await tirarPedida(ana, codigo, d20(12));
    // Va justo detrás de ella, y al terminar la pelea se queda con la vida que le quedó.
    const orden = (await combate()).participantes.map((p) => p.nombre);
    expect(orden[orden.indexOf("Ana") + 1]).toBe("Lobo de Ana");
    await db()`update participante set pv_actual = 3 where nombre = 'Lobo de Ana' and pv_actual > 0`;
    await usar("terminar_combate", { motivo: "huyen" });
    expect((await pj()).efectos.companero.pv).toBe(3);
  });
});
