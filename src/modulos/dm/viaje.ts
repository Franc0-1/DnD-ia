import "server-only";
import { z } from "zod";
import {
  CD_POCA_AGUA,
  comerDe,
  carasDe,
  dadosDe,
  danioDeCaida,
  descansoLargo,
  diasSinComer,
  devolverDados,
  guardarDados,
  estabilizar,
  estaEstable,
  racionesEn,
  recuperarEspacios,
  recuperarEstable,
  salto,
  textoAgotamiento,
  tieneSubclase,
  tirar,
} from "@/modulos/reglas";
import { criaturasTrasDormir } from "./criaturas";
import { cargar as cargarCombate, daniar, revisarFinDelCombate } from "./combate";
import {
  bonoDe,
  efectosDe,
  daniarPersonaje,
  guardarVida,
  herramienta,
  modoPorRasgos,
  normalizar,
  pedirTirada,
  personaje,
  sacarDeInventario,
  vidaDe,
  type Contexto,
} from "./herramienta";

import { tirarPortento } from "./rasgos-de-subclase";

export const COMIDAS = ["raciones", "del_lugar", "nada"] as const;
export type Comida = (typeof COMIDAS)[number];
export const AGUAS = ["hay", "poca", "nada"] as const;
export type Agua = (typeof AGUAS)[number];

export const esquemaComida = z
  .enum(COMIDAS)
  .default("raciones")
  .describe(
    "Qué comen: raciones (cada uno gasta una por día de las que lleva; el que no tiene, pasa hambre), del_lugar (posada, banquete, lo que cazaron o juntaron: no gastan raciones) o nada",
  );
export const esquemaAgua = z
  .enum(AGUAS)
  .default("hay")
  .describe(
    "El agua: hay (odres llenos, ríos, pozos), poca (la mitad de lo que necesitan: salvación de Constitución CD 15) o nada (agotamiento seguro)",
  );

/**
 * Suma (o resta) niveles de agotamiento a un personaje (una fila de `personaje`). Con 4 o más, sus PV máximos
 * bajan a la mitad; con 6 muere (en el modo suave, queda caído y estable). Lo anota en la historia.
 */
export async function sumarAgotamiento(
  c: Contexto,
  p: Record<string, unknown>,
  niveles: number,
  por?: string,
) {
  const nivel = Math.min(6, Math.max(0, Number(p.agotamiento) + niveles));
  const [fila] = await c.tx`update personaje set agotamiento = ${nivel}, pv_actual = least(pv_actual,
      case when ${nivel} >= 4 then greatest(1, pv_max / 2) else pv_max end), updated_at = now()
    where id = ${p.id as string} returning *, (select modo_muerte from campania where id = campania_id)`;
  let muere = false;
  if (nivel === 6) {
    const v = vidaDe(fila!);
    const final =
      fila!.modo_muerte === "suave"
        ? estabilizar({ ...v, pv: 0, estado: "inconsciente", exitos: 0, fallos: 0 })
        : { ...v, pv: 0, estado: "muerto" as const };
    await guardarVida(c, p.id as string, final);
    muere = final.estado === "muerto";
  }
  const texto =
    nivel === 6
      ? `${p.nombre} ${muere ? "muere de agotamiento" : "cae rendido de agotamiento"}`
      : nivel === 0
        ? `${p.nombre} ya no está agotado`
        : `${p.nombre} queda con agotamiento ${nivel}`;
  await c.tx`insert into evento (campania_id, tipo, actor, datos) values (${c.campaniaId}, 'condicion',
    ${p.id as string}, ${c.tx.json({ texto: por ? `${texto} (${por})` : texto })})`;
  const fin = nivel === 6 && (await revisarFinDelCombate(c));
  return {
    personaje: p.nombre as string,
    agotamiento: nivel,
    ...(nivel > 0 && { efectos: textoAgotamiento(nivel) }),
    pv: `${nivel === 6 ? 0 : fila!.pv_actual}/${fila!.pv_tope}`,
    ...(fin && { fin_del_combate: fin }),
  };
}

/** Come una ración: de lo que recibió jugando o de su equipo (raciones o un paquete que las trae). */
async function comerRacion(c: Contexto, p: { id: string; equipo: string[] }) {
  const cosas = await c.tx`select i.objeto_id, o.nombre from inventario i join objeto o on o.id = i.objeto_id
    where i.personaje_id = ${p.id} order by i.cantidad`;
  const inv = cosas.find((x) => racionesEn(x.nombre) > 0);
  if (inv) {
    await sacarDeInventario(c.tx, p.id, inv.objeto_id);
    // Si traía para varios días, lo que sobra pasa a su equipo.
    const sobra = comerDe(inv.nombre);
    if (sobra !== null) {
      p.equipo = [...p.equipo, sobra];
      await c.tx`update personaje set equipo = ${p.equipo} where id = ${p.id}`;
    }
    return true;
  }
  const i = p.equipo.findIndex((l) => racionesEn(l) > 0);
  if (i < 0) return false;
  const queda = comerDe(p.equipo[i]!);
  p.equipo = queda === null ? p.equipo.filter((_, j) => j !== i) : p.equipo.with(i, queda);
  await c.tx`update personaje set equipo = ${p.equipo} where id = ${p.id}`;
  return true;
}

/**
 * Pasan `dias` días: avanza el calendario y cada personaje come y toma agua por día. Sin comer aguanta
 * 3 + su modificador de Constitución días; después, un nivel de agotamiento por día. Sin agua, uno por día (dos
 * si ya estaba agotado). Con poca agua, y con marcha forzada (`marcha`: la CD), le pide una salvación de
 * Constitución: si la falla, se agota (lo resuelve tiradas.ts).
 * shortcut: una sola salvación por personaje en todo el tramo (cada jugador tiene una tirada pendiente a la vez);
 * para un viaje largo con poca agua, el DM lo parte en tramos.
 */
export async function pasanDias(
  c: Contexto,
  dias: number,
  como: { comida: Comida; agua: Agua; marcha?: number | null },
) {
  await c.tx`update campania set dia = dia + ${dias} where id = ${c.campaniaId}`;
  const pjs = await c.tx`select * from personaje where campania_id = ${c.campaniaId} and estado <> 'muerto'
    order by created_at for update`;
  const resultado = [];
  for (const p of pjs) {
    let sinComer = Number(p.sin_comer);
    let agota = 0;
    let comidas = 0;
    const aguanta = diasSinComer(p.con);
    for (let d = 0; d < dias; d++) {
      if (como.comida === "del_lugar") sinComer = 0;
      else if (como.comida === "raciones" && (await comerRacion(c, p as never))) {
        sinComer = 0;
        comidas++;
      } else if (++sinComer > aguanta) agota++;
      if (como.agua === "nada") agota += p.agotamiento + agota > 0 ? 2 : 1;
    }
    await c.tx`update personaje set sin_comer = ${sinComer} where id = ${p.id}`;
    const quedan = (p.equipo as string[]).reduce((n, l) => n + racionesEn(l), 0);
    const r: Record<string, unknown> = {
      personaje: p.nombre,
      ...(como.comida === "raciones" && { raciones_comidas: comidas, raciones_en_el_equipo: quedan }),
      ...(sinComer > 0 && { dias_sin_comer: `${sinComer} (aguanta ${aguanta} sin agotarse)` }),
    };
    if (agota) {
      const a = await sumarAgotamiento(c, p, agota, como.agua === "nada" ? "sin agua" : "hambre");
      r.agotamiento = a.agotamiento;
      if (a.agotamiento === 6) {
        resultado.push(r);
        continue;
      }
    }
    // Poca agua y marcha forzada se aguantan con la misma salvación: la CD más alta, y si falla, se suman.
    const cds = [como.agua === "poca" ? CD_POCA_AGUA : 0, como.marcha ?? 0];
    if (Math.max(...cds) > 0) {
      const ya = Number(p.agotamiento) + agota > 0;
      const niveles = (como.agua === "poca" ? (ya ? 2 : 1) : 0) + (como.marcha ? 1 : 0);
      const { bono } = await bonoDe(c, p, { tipo: "salvacion", atributo: "con" });
      const por = [como.agua === "poca" && "con poca agua", como.marcha && "marcha forzada"].filter(Boolean);
      await pedirTirada(c, p.id, {
        tipo: "prueba",
        nombre: `Salvación de Constitución (${por.join(" y ")})`,
        bono,
        cd: Math.max(...cds),
        modo: modoPorRasgos(p, "con", "normal", true),
        agota: niveles,
      });
      r.salvacion = `Constitución CD ${Math.max(...cds)}: si la falla, +${niveles} de agotamiento`;
    }
    resultado.push(r);
  }
  const [{ dia }] = (await c.tx`select dia from campania where id = ${c.campaniaId}`) as never as [
    { dia: number },
  ];
  return { dia, personajes: resultado };
}

/**
 * Lo que recupera el grupo durmiendo `noches` noches seguidas (un descanso largo cada una). El agotamiento baja
 * un nivel por noche si comieron y `tomaronAgua`. Quien está a 0 PV y estable vuelve en sí con 1 PV (no le vale
 * como descanso: esa noche no recupera más); sin estabilizar, no recupera nada.
 */
export async function dormir(c: Contexto, noches: number, tomaronAgua = true) {
  const pjs = await c.tx`select * from personaje where campania_id = ${c.campaniaId} and estado <> 'muerto'
    order by created_at for update`;
  const resultado = [];
  for (const p of pjs) {
    // Si deja el agotamiento 4, ya recupera hasta su máximo entero.
    const agotamiento =
      p.sin_comer === 0 && tomaronAgua ? Math.max(0, p.agotamiento - noches) : p.agotamiento;
    const tope = agotamiento >= 4 ? Math.max(1, Math.floor(p.pv_max / 2)) : p.pv_max;
    let r = {
      vida: vidaDe({ ...p, pv_tope: tope }),
      dados: { caras: carasDe(p.clase), total: p.nivel, usados: p.dados_golpe_usados },
    };
    let duerme = noches;
    if (estaEstable(r.vida)) {
      r.vida = recuperarEstable(r.vida);
      duerme--;
    }
    if (duerme === 0) {
      await guardarVida(c, p.id, r.vida);
      resultado.push({ personaje: p.nombre, vuelve_en_si: "estaba estable: despierta con 1 PV" });
      continue;
    }
    if (r.vida.pv === 0) {
      resultado.push({ personaje: p.nombre, nada: "está a 0 PV: el descanso no le sirve" });
      continue;
    }
    // Cada noche vuelve la mitad de los dados de golpe: con 3 están todos.
    for (let i = 0; i < Math.min(duerme, 3); i++) r = descansoLargo(r.vida, r.dados);
    await guardarVida(c, p.id, r.vida);
    const dados = guardarDados(
      p as never,
      devolverDados(dadosDe(p as never), p.dados_golpe_usados - r.dados.usados),
    );
    // Su montura y su compañero también descansan: siguen con él y se curan. El adivino tira sus dados de Portento.
    const { montura: m, companero, luz, queda_luz } = efectosDe(p);
    // Lo que quedó encendido se consumió en la noche.
    const aMedias = Object.entries(queda_luz ?? {}).filter(([k, h]) => k !== luz && h > 0);
    const { siguen, sueltas } = criaturasTrasDormir(p);
    const efectos = {
      ...(siguen.length && { criaturas: siguen }),
      ...(aMedias.length && { queda_luz: Object.fromEntries(aMedias) }),
      ...(m && { montura: { ...m, pv: m.pvMax } }),
      ...(companero && { companero: { ...companero, pv: companero.pvMax } }),
      ...(tieneSubclase(p as never, "mago", "Escuela de Adivinación", 2) && {
        portento: tirarPortento(c, p as never),
      }),
    };
    await c.tx`update personaje set dados_golpe_usados = ${dados.dados_golpe_usados},
      otras_clases = ${c.tx.json(dados.otras_clases as never)}, condiciones = '{}', concentracion = null,
      recursos = '{}', efectos = ${c.tx.json(efectos as never)}, agotamiento = ${agotamiento},
      espacios_conjuro = ${c.tx.json(recuperarEspacios(p.espacios_conjuro))} where id = ${p.id}`;
    resultado.push({
      personaje: p.nombre,
      pv: `${r.vida.pv}/${r.vida.pvMax}`,
      dados_de_golpe: p.nivel - r.dados.usados,
      ...(p.agotamiento > 0 && { agotamiento }),
      ...(sueltas.length && {
        ya_no_controla: `${sueltas.join(", ")}: no les renovó el control y no obedecen`,
      }),
      ...(siguen.some((x) => x.vence) && {
        muertos_vivientes: `obedecen un día más: antes de la próxima noche tiene que renovar el control (lanzar_conjuro con renovar)`,
      }),
    });
  }
  // Un dado de golpe que quedó sin tirar ya no hace falta.
  await c.tx`update tirada set estado = 'cancelada', updated_at = now()
    where campania_id = ${c.campaniaId} and estado = 'pendiente' and tipo = 'dado_golpe'`;
  return resultado;
}

export const HERRAMIENTAS_VIAJE = [
  herramienta(
    "caer",
    "Alguien se cae (un pozo, un barranco, una trampa que se abre bajo los pies): 1d6 de daño contundente cada 10 pies, hasta 20d6, y queda derribado (salvo que caiga de menos de 10 pies). Lo tira el sistema. Sirve para un personaje jugador o, en combate, para un enemigo.",
    z.object({
      quien: z.string().min(1),
      pies: z.number().int().min(0).max(1000).describe("Desde qué altura cae"),
    }),
    async (c, e) => {
      const dados = danioDeCaida(e.pies);
      const co = await cargarCombate(c.tx, c.campaniaId, true);
      const enemigo =
        co &&
        [...co.participantes.values()].find(
          (p) => !p.personajeId && normalizar(p.nombre) === normalizar(e.quien),
        );
      const danio = dados ? tirar(dados, c.rng).total : 0;
      let quien: string;
      let resto: Record<string, unknown>;
      if (enemigo) {
        quien = enemigo.nombre;
        const r = danio ? await daniar(c, co!, enemigo, danio, "contundente", false) : null;
        if (enemigo.pv > 0 && dados)
          await c.tx`update participante set condiciones = array_append(condiciones, 'derribado')
            where id = ${enemigo.id} and not ('derribado' = any(condiciones))`;
        resto = { pv: enemigo.pv > 0 ? "sigue en pie" : "cae", ...(r && { danio: r.danio }) };
      } else {
        const p = await personaje(c, e.quien);
        quien = p.nombre;
        const r = danio ? await daniarPersonaje(c, p, danio, "contundente") : null;
        if (dados && (r?.vida.estado ?? p.estado) === "consciente")
          await c.tx`update personaje set condiciones = array_append(condiciones, 'derribado')
            where id = ${p.id} and not ('derribado' = any(condiciones))`;
        resto = { pv: r ? `${r.vida.pv}/${r.vida.pvMax}` : "sin daño", ...(r && { danio: r.danio }) };
      }
      const texto = dados
        ? `${quien} cae ${e.pies} pies: ${danio} de daño contundente (${dados})`
        : `${quien} cae ${e.pies} pies sin lastimarse`;
      await c.tx`insert into evento (campania_id, tipo, actor, datos) values (${c.campaniaId}, 'tiro', 'dm',
        ${c.tx.json({ texto })})`;
      const fin = await revisarFinDelCombate(c);
      return {
        cae: quien,
        pies: e.pies,
        ...resto,
        ...(dados && { queda: "derribado" }),
        ...(fin && { fin_del_combate: fin }),
      };
    },
  ),
  herramienta(
    "saltar",
    "Cuánto salta un personaje jugador: a lo largo, tantos pies como su Fuerza; a lo alto, 3 + su modificador de Fuerza (más lo que alcanza con los brazos, una vez y media su altura). Sin carrerilla de 10 pies, la mitad. Si pasás la distancia que quiere saltar, dice si llega; si no llega, podés dejarlo probar Fuerza (Atletismo) con pedir_tirada o que caiga (caer). En combate, cada pie saltado gasta un pie de movimiento.",
    z.object({
      personaje: z.string().min(1),
      tipo: z.enum(["largo", "alto"]),
      carrerilla: z.boolean().default(true).describe("Si corre 10 pies antes de saltar"),
      distancia: z.number().int().min(1).max(100).optional().describe("Los pies que quiere saltar"),
    }),
    async (c, e) => {
      const p = await personaje(c, e.personaje);
      const alcanza = salto(p.fue, e.tipo, e.carrerilla);
      return {
        personaje: p.nombre,
        alcanza_pies: alcanza,
        ...(e.distancia && { llega: e.distancia <= alcanza }),
      };
    },
  ),
];
