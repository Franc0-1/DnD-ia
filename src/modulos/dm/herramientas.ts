import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { db } from "@/modulos/db";
import { HERRAMIENTAS_ACERTIJOS } from "./acertijos";
import {
  ALCANCE_CUERPO_A_CUERPO,
  anotarEnElTurno,
  combateActivo,
  dejarDeSerInvisible,
  gastarAccion,
  HERRAMIENTAS_COMBATE,
  revisarFinDelCombate,
  sinMiedoLejano,
  usarAyuda,
  verTurno,
} from "./combate";
import { HERRAMIENTAS_MUNDO } from "./mundo";
import { HERRAMIENTAS_RASGOS } from "./rasgos";
import { HERRAMIENTAS_ACCIONES } from "./acciones";
import { HERRAMIENTAS_TRAMPAS } from "./trampas";
import { dormir, esquemaAgua, esquemaComida, HERRAMIENTAS_VIAJE, pasanDias, sumarAgotamiento } from "./viaje";
import { distingue, HERRAMIENTAS_TIEMPO, sabeUsar } from "./tiempo";
import { aplicarConjuro, cdDelConjuro, HERRAMIENTAS_AREA, usarLanzado } from "./area";
import { CON_CRIATURAS, HERRAMIENTAS_CRIATURAS, invocar } from "./criaturas";
import { DONDE, enSilencio, HERRAMIENTAS_ZONAS, ponerZona, sinMagia } from "./zonas";
import { alLanzar } from "./rasgos-de-subclase";
import {
  bonoDe,
  condicionesDePj,
  gastarUnidad,
  seGastanLasLuces,
  usarComponente,
  dados,
  daniarPersonaje,
  ErrorHerramienta,
  fallaSola,
  guardarMonedas,
  lleva,
  guardarVida,
  herramienta,
  nombrePersonaje,
  nivelReputacion,
  monedasDe,
  normalizar,
  objetoDeCampania,
  pedirTirada,
  personaje,
  efectosDe,
  guardarEfectos,
  modoDeSigilo,
  modoPorRasgos,
  ponerEnInventario,
  quienDe,
  sinCombate,
  TIPOS_OBJETO,
  vidaDe,
  type Resultado,
} from "./herramienta";
import { cerrarVotacion, votacionAbierta } from "./votaciones";
import { tiendasAbiertas } from "./tienda";
import { asegurarEscena } from "./sesiones";
import {
  ajustarCa,
  anotarPuesto,
  buscarConjuro,
  ErrorImportacion,
  nombreDeConjuro,
  ponerse,
  sintonizar,
  type Tirable,
} from "@/modulos/personajes";
import {
  armaduraEn,
  ATRIBUTOS,
  esEscudo,
  puedeActuar,
  puestoAjeno,
  rayosDe,
  SIN_PALABRAS,
  ZONAS,
  tieneRasgo,
  type Clase,
  type Puesto,
  combinarModos,
  darPvTemporales,
  distanciaPies,
  estabilizar,
  estaEstable,
  EFECTOS_DE_COMBATE,
  curar,
  dadoCancionDeDescanso,
  gastadosTrasDescanso,
  recursosDe,
  espaciosDe,
  modificador,
  ErrorReglas,
  esAtributo,
  esHabilidad,
  HABILIDADES,
  rngDelSistema,
  TIPOS_DANIO,
  NOMBRE_RAREZA,
  pagarMonedas,
  pcDeOro,
  sumarMonedas,
  textoMonedas,
  textoPrecio,
  tirar,
  tirarBotin,
  type Atributo,
  type Rng,
  dadosDe,
  clasesDe,
  enClase,
  gastarEspacio,
  mejorDado,
  bonoCompetencia,
  talentoConfiable,
  tieneSubclase,
  PERICIA_LADRON,
  recuperarPacto,
  UTILES_DE_SANADOR,
} from "@/modulos/reglas";

// La tirada en el formato que entiende la IA: habilidad ("sigilo"), atributo ("fue") o salvación ("salvacion_des").
const TIRABLES = [...Object.keys(HABILIDADES), ...ATRIBUTOS, ...ATRIBUTOS.map((a) => `salvacion_${a}`)];
function tirable(s: string): Tirable {
  if (esHabilidad(s)) return { tipo: "habilidad", habilidad: s };
  if (s.startsWith("salvacion_")) return { tipo: "salvacion", atributo: s.slice(10) as Atributo };
  if (esAtributo(s)) return { tipo: "atributo", atributo: s };
  throw new ErrorHerramienta(`Tirada desconocida: ${s}`);
}

export const ACTITUDES = ["hostil", "desconfiado", "neutral", "amistoso", "aliado"] as const;
// shortcut: guarda los últimos 8 recuerdos de cada PNJ; si se pierden cosas importantes, resumir los viejos con la IA.
const MAX_RECUERDOS = 8;
const MAX_MISIONES_PERSONALES = 3;

const HERRAMIENTAS = [
  herramienta(
    "tirar_dados",
    "Tira dados para algo que no es de un personaje jugador: ataques y daño de monstruos, tablas, azar. Devuelve el total; narrá a partir de ese número.",
    z.object({ expresion: dados, motivo: z.string().min(1).max(200).describe("Para qué es la tirada") }),
    async (c, e) => {
      const t = tirar(e.expresion, c.rng);
      return { motivo: e.motivo, expresion: e.expresion, dados: t.dados.map((d) => d.valor), total: t.total };
    },
  ),
  herramienta(
    "pedir_tirada",
    "Un personaje jugador intenta algo con resultado incierto: le pide una prueba de habilidad, de atributo o una salvación contra una CD, con su bono de la hoja. La tira el jugador desde su panel: pedíselo en tu narración y terminá ahí; el resultado (y si le salió) te llega como mensaje suyo.",
    z.object({
      personaje: nombrePersonaje,
      tirada: z
        .enum(TIRABLES as [string, ...string[]])
        .describe("Habilidad (ej. 'percepcion'), atributo (ej. 'fue') o salvación (ej. 'salvacion_des')"),
      cd: z
        .number()
        .int()
        .min(1)
        .max(30)
        .describe(
          "Dificultad: 5 muy fácil, 10 fácil, 15 media, 20 difícil, 25 muy difícil, 30 casi imposible",
        ),
      modo: z.enum(["normal", "ventaja", "desventaja"]).default("normal"),
      herramientas_de_ladron: z
        .boolean()
        .default(false)
        .describe(
          "Para abrir una cerradura o desarmar una trampa con sus herramientas de ladrón (tirada 'des')",
        ),
      herramienta: z
        .string()
        .min(1)
        .max(60)
        .optional()
        .describe(
          "Cualquier otra herramienta, instrumento o juego que usa y lleva ('laúd', 'herramientas de herrero', 'kit de disfraz'): la tirada es un atributo y el sistema suma su competencia si la sabe usar",
        ),
    }),
    async (c, e) => {
      const p = await personaje(c, e.personaje);
      const t = tirable(e.tirada);
      const suyo = await bonoDe(c, p, t);
      const { atributo } = suyo;
      let { competente } = suyo;
      let { nombre, bono } = suyo;
      if (e.herramientas_de_ladron) {
        if (e.tirada !== "des")
          throw new ErrorHerramienta("Con herramientas de ladrón la tirada es 'des' (Destreza).");
        if (!(await lleva(c, p, /herramientas de ladr|thieves'? tools/)))
          throw new ErrorHerramienta(`${p.nombre} no tiene herramientas de ladrón.`);
        nombre += " con herramientas de ladrón";
        // El pícaro, el criminal y el huérfano saben usarlas; con pericia, el doble.
        const sabe =
          enClase(p as never, "picaro").nivel > 0 ||
          /criminal|hu[eé]rfan/i.test((p.trasfondo as string) ?? "") ||
          sabeUsar(p as never, "herramientas de ladrón");
        const veces = ((p.rasgos ?? []) as string[]).includes(PERICIA_LADRON) ? 2 : sabe ? 1 : 0;
        bono += veces ? veces * bonoCompetencia(p.nivel) - suyo.medio : 0;
        competente = veces > 0;
      } else if (e.herramienta) {
        if (t.tipo !== "atributo")
          throw new ErrorHerramienta(
            "Con una herramienta la tirada es un atributo ('des', 'intel', 'car'…).",
          );
        const palabras = distingue(e.herramienta);
        if (!palabras.length || !(await lleva(c, p, new RegExp(palabras.join("|")))))
          throw new ErrorHerramienta(`${p.nombre} no lleva "${e.herramienta}": sin eso no puede hacerlo.`);
        nombre += ` con ${e.herramienta}`;
        competente = sabeUsar(p as never, e.herramienta);
        if (competente) bono += bonoCompetencia(p.nivel) - suyo.medio;
      }
      const porque = t.tipo === "salvacion" && fallaSola(p, atributo);
      if (porque)
        return { personaje: p.nombre, tirada: nombre, falla_sola: porque, nota: "No tira: narrá que falla." };
      // La ayuda de un aliado en combate da ventaja en la próxima prueba (no en salvaciones).
      const ayudado = t.tipo !== "salvacion" && (await usarAyuda(c, p.id, null));
      const pedido = [
        e.modo,
        ayudado ? "ventaja" : "normal",
        e.tirada === "sigilo" ? modoDeSigilo(p) : "normal",
      ] as const;
      const modo = modoPorRasgos(
        await sinMiedoLejano(c, p),
        atributo,
        combinarModos(...pedido),
        t.tipo === "salvacion",
      );
      await pedirTirada(c, p.id, {
        tipo: "prueba",
        nombre,
        bono,
        cd: e.cd,
        modo,
        ...(t.tipo === "salvacion" && { salvacion: atributo }),
        ...(t.tipo !== "salvacion" && competente && talentoConfiable(p as never) && { confiable: true }),
      });
      return { pendiente: true, personaje: p.nombre, tirada: nombre, bono, cd: e.cd };
    },
  ),
  herramienta(
    "aplicar_danio",
    "Le hace daño a un personaje jugador (a una criatura suya, con criaturas). Pasá los dados del daño; el servidor los tira y descuenta los PV (primero los temporales).",
    z.object({
      personaje: nombrePersonaje,
      dados,
      tipo: z.enum(TIPOS_DANIO),
      critico: z.boolean().default(false).describe("Golpe crítico: se duplican los dados"),
    }),
    async (c, e) => {
      const p = await personaje(c, e.personaje);
      const t = tirar(e.dados, c.rng, { critico: e.critico });
      const r = await daniarPersonaje(c, p, Math.max(0, t.total), e.tipo, e.critico);
      const v = r.vida;
      const fin = await revisarFinDelCombate(c);
      return {
        personaje: p.nombre,
        danio: r.danio,
        ...(r.forma && { forma: `${r.forma.nombre}: ${r.forma.pv}/${r.forma.pvMax} PV` }),
        ...(r.volvio && { vuelve_a_su_forma: `perdió la forma de ${r.volvio}` }),
        tipo: e.tipo,
        pv: v.pv,
        pvMax: v.pvMax,
        estado: v.estado,
        ...(fin && { fin_del_combate: fin }),
      };
    },
  ),
  herramienta(
    "curar",
    "Cura a un personaje jugador (poción, conjuro, descanso; a una criatura suya, con criaturas). Pasá los dados de la curación; a 0 PV lo despierta. Con temporales: le da PV temporales (Vida falsa, un rasgo): no curan ni se suman a los que tiene, queda el valor más alto, y el daño los gasta primero.",
    z.object({
      personaje: nombrePersonaje,
      dados,
      temporales: z.boolean().default(false).describe("PV temporales en vez de curación"),
    }),
    async (c, e) => {
      const p = await personaje(c, e.personaje);
      const total = Math.max(0, tirar(e.dados, c.rng).total);
      if (e.temporales) {
        const v = darPvTemporales(vidaDe(p), total);
        await guardarVida(c, p.id, v);
        return {
          personaje: p.nombre,
          temporales: total,
          tiene_temporales: v.pvTemp,
          pv: v.pv,
          pvMax: v.pvMax,
        };
      }
      const v = curar(vidaDe(p), total);
      await guardarVida(c, p.id, v);
      return { personaje: p.nombre, curado: total, pv: v.pv, pvMax: v.pvMax, estado: v.estado };
    },
  ),
  herramienta(
    "estabilizar",
    "Alguien atiende a un personaje jugador caído (a 0 PV) para que deje de hacer salvaciones de muerte. Con medicina, el que lo atiende tira Medicina CD 10 desde su panel (el resultado te llega como mensaje); con kit (útiles de sanador) o conjuro (el truco Perdonar la vida) queda estable sin tirar. En combate tiene que estar a su lado y es su acción (la cuenta el sistema: no hace falta lanzar_conjuro).",
    z.object({
      quien: nombrePersonaje.describe("El personaje que lo atiende"),
      caido: nombrePersonaje,
      como: z.enum(["medicina", "kit", "conjuro"]).default("medicina"),
    }),
    async (c, e) => {
      const cuida = await personaje(c, e.quien);
      const caido = await personaje(c, e.caido);
      if (cuida.id === caido.id) throw new ErrorHerramienta("Nadie se puede estabilizar a sí mismo.");
      if (cuida.estado !== "consciente")
        throw new ErrorHerramienta(`${cuida.nombre} no puede atender a nadie.`);
      const v = vidaDe(caido);
      if (v.estado !== "inconsciente") throw new ErrorHerramienta(`${caido.nombre} no está caído.`);
      if (estaEstable(v)) throw new ErrorHerramienta(`${caido.nombre} ya está estable.`);
      const co = await combateActivo(c);
      if (co) {
        const lugar = (id: string) => [...co.participantes.values()].find((x) => x.personajeId === id)?.pos;
        const [a, b] = [lugar(cuida.id), lugar(caido.id)];
        if (a && b && distanciaPies(a, b) > ALCANCE_CUERPO_A_CUERPO)
          throw new ErrorHerramienta(
            `${cuida.nombre} tiene que estar al lado de ${caido.nombre}: que se mueva primero.`,
          );
        await gastarAccion(c, cuida, "atender a un caído");
      }
      if (e.como === "medicina") {
        const { nombre, bono, atributo } = await bonoDe(c, cuida, {
          tipo: "habilidad",
          habilidad: "medicina",
        });
        const modo = modoPorRasgos(await sinMiedoLejano(c, cuida), atributo, "normal");
        await pedirTirada(c, cuida.id, {
          tipo: "prueba",
          nombre: `${nombre} para estabilizar a ${caido.nombre}`,
          bono,
          cd: 10,
          modo,
          estabiliza: caido.id,
        });
        return { pendiente: true, tira: cuida.nombre, tirada: `${nombre} CD 10` };
      }
      let usos: number | null = null;
      if (e.como === "kit") {
        usos = await gastarUnidad(c, cuida, UTILES_DE_SANADOR);
        if (usos === null)
          throw new ErrorHerramienta(`${cuida.nombre} no lleva útiles de sanador: que tire Medicina.`);
      } else if (
        !(cuida.conjuros as string[]).some(
          (x) => buscarConjuro(nombreDeConjuro(x))?.ingles === "Spare the Dying",
        )
      )
        throw new ErrorHerramienta(`${cuida.nombre} no conoce Perdonar la vida: que tire Medicina.`);
      await guardarVida(c, caido.id, estabilizar(v));
      const texto = `${cuida.nombre} estabiliza a ${caido.nombre} ${e.como === "kit" ? "con sus útiles de sanador" : "con el truco Perdonar la vida"}`;
      await c.tx`insert into evento (campania_id, tipo, actor, datos) values (${c.campaniaId}, 'tiro', ${cuida.id},
        ${c.tx.json({ texto, exito: true })})`;
      return {
        estable: caido.nombre,
        ...(usos !== null && { usos_que_le_quedan_al_kit: usos }),
        nota: "Ya no tira salvaciones de muerte; sigue a 0 PV hasta que lo curen, o vuelve en sí con 1 PV después de unas horas (un descanso largo o un viaje).",
      };
    },
  ),
  herramienta(
    "agotamiento",
    "Sube o baja el agotamiento de un personaje jugador (marcha forzada, hambre, sed, frío extremo, algún conjuro o veneno). Los niveles se acumulan y el sistema los aplica solos: 1 desventaja en las pruebas, 2 velocidad a la mitad, 3 desventaja en ataques y salvaciones, 4 PV máximos a la mitad, 5 velocidad 0, 6 muere. El descanso largo (con comida y agua) baja uno.",
    z.object({
      personaje: nombrePersonaje,
      niveles: z
        .number()
        .int()
        .min(-6)
        .max(6)
        .refine((n) => n !== 0)
        .describe("Cuántos niveles suma (en negativo, cuántos le saca); casi siempre 1"),
    }),
    async (c, e) => sumarAgotamiento(c, await personaje(c, e.personaje), e.niveles),
  ),
  herramienta(
    "dar_objeto",
    "Pone un objeto en el inventario de un personaje jugador (botín, regalo, compra).",
    z.object({
      personaje: nombrePersonaje,
      objeto: z.string().min(1).max(80).describe("Nombre del objeto, por ejemplo 'Poción de curación'"),
      tipo: z.enum(TIPOS_OBJETO),
      cantidad: z.number().int().min(1).max(99).default(1),
    }),
    async (c, e) => {
      const p = await personaje(c, e.personaje);
      const o = await objetoDeCampania(c.tx, c.campaniaId, e.objeto, e.tipo);
      const tiene = await ponerEnInventario(c.tx, p.id, o.id, e.cantidad);
      return { personaje: p.nombre, objeto: o.nombre, recibio: e.cantidad, tiene };
    },
  ),
  herramienta(
    "quitar_objeto",
    "Saca algo de lo que lleva un personaje jugador porque lo usó, gastó, vendió, regaló o perdió (una poción que tomó, flechas que se acabaron, la daga que le robaron).",
    z.object({
      personaje: nombrePersonaje,
      objeto: z
        .string()
        .min(1)
        .max(80)
        .describe("Como figura en lo que lleva, por ejemplo 'Poción de curación'"),
      cantidad: z.number().int().min(1).max(99).default(1),
    }),
    async (c, e) => {
      const p = await personaje(c, e.personaje);
      await anotarPuesto(c.tx, p.id);
      const clave = (s: string) =>
        normalizar(s)
          .replace(/[^a-z0-9ñ ]/g, "")
          .trim();
      const buscado = clave(e.objeto);
      // Primero lo que recibió jugando (con cantidad), después el equipo inicial de su hoja (una línea por cosa).
      const inv = await c.tx`select i.objeto_id, i.cantidad, o.nombre from inventario i
        join objeto o on o.id = i.objeto_id where i.personaje_id = ${p.id}`;
      const fila = inv.find((f) => clave(f.nombre) === buscado);
      if (fila) {
        const quedan = Math.max(0, fila.cantidad - e.cantidad);
        if (quedan === 0)
          await c.tx`delete from inventario where personaje_id = ${p.id} and objeto_id = ${fila.objeto_id}`;
        else
          await c.tx`update inventario set cantidad = ${quedan} where personaje_id = ${p.id} and objeto_id = ${fila.objeto_id}`;
        await ajustarCa(c.tx, p.id);
        return { personaje: p.nombre, objeto: fila.nombre, quedan };
      }
      const equipo: string[] = p.equipo;
      const i = equipo.findIndex((l) =>
        clave(l).replace(/^\d+ /, "").startsWith(buscado.replace(/^\d+ /, "")),
      );
      if (i < 0) {
        const lleva = [...equipo, ...inv.map((f) => f.nombre)].join("; ") || "nada";
        throw new ErrorHerramienta(`${p.nombre} no lleva "${e.objeto}". Lleva: ${lleva}.`);
      }
      // "Flechas (20)" o "4 jabalinas": baja el número; si no dice cuántas, se va la línea entera.
      const linea = equipo[i]!;
      const n = /^(\d+)(?= )|(?<=^[^()]+\()\d+(?=( días?)?\)$)/.exec(linea);
      const quedan = n ? Math.max(0, Number(n[0]) - e.cantidad) : 0;
      await c.tx`update personaje set equipo = ${
        quedan ? equipo.with(i, linea.replace(n![0], `${quedan}`)) : equipo.filter((_, j) => j !== i)
      } where id = ${p.id}`;
      await ajustarCa(c.tx, p.id);
      return { personaje: p.nombre, objeto: linea, quedan };
    },
  ),
  herramienta(
    "ponerse",
    "Un personaje jugador se pone o se saca una armadura o un escudo de los que lleva, o se sintoniza con un objeto mágico: el sistema calcula su CA. El jugador también lo hace solo desde su ficha. En combate no hay tiempo para la armadura; tomar o guardar el escudo es su acción.",
    z.object({
      personaje: nombrePersonaje,
      armadura: z
        .string()
        .max(80)
        .optional()
        .describe("Como figura en lo que lleva, o 'ninguna'. Sin el dato, no cambia"),
      escudo: z
        .string()
        .max(80)
        .optional()
        .describe("Como figura en lo que lleva, o 'ninguno'. Sin el dato, no cambia"),
      sintonizar: z
        .string()
        .max(80)
        .optional()
        .describe(
          "Un objeto mágico que lleva y pide sintonía: se sintoniza con él (hasta tres a la vez, fuera de la pelea)",
        ),
      dejar_sintonia: z.string().max(80).optional().describe("El objeto mágico con el que deja de estarlo"),
    }),
    async (c, e) => {
      const { id } = await personaje(c, e.personaje);
      const sintonias: string[] = [];
      for (const [cual, si] of [
        [e.dejar_sintonia, false],
        [e.sintonizar, true],
      ] as const) {
        if (!cual) continue;
        const o = (
          await c.tx`select o.id, o.nombre from inventario i join objeto o on o.id = i.objeto_id
            where i.personaje_id = ${id}`
        ).find((x) => normalizar(x.nombre).includes(normalizar(cual)));
        if (!o) throw new ErrorHerramienta(`No lleva "${cual}".`);
        const r = await sintonizar(c.tx, id, o.id, si);
        sintonias.push(`${si ? "sintonizado con" : "ya no está sintonizado con"} ${r.nombre} (CA ${r.ca})`);
      }
      if (sintonias.length && e.armadura === undefined && e.escudo === undefined) return { hecho: sintonias };
      await gastarAccion(c, await personaje(c, e.personaje), "cambiar de escudo");
      await anotarPuesto(c.tx, id);
      const p = await personaje(c, e.personaje);
      const inv = await c.tx`select o.nombre from inventario i join objeto o on o.id = i.objeto_id
        where i.personaje_id = ${id}`;
      const cosas = [...(p.equipo as string[]), ...inv.map((f) => f.nombre as string)];
      const antes = p.puesto as Puesto | null;
      const cual = (
        pedido: string | undefined,
        actual: string | null | undefined,
        sirve: (x: string) => unknown,
      ) => {
        if (pedido === undefined) return actual ?? null;
        const n = normalizar(pedido);
        if (/^(ningun|nada|sin )/.test(n)) return null;
        return cosas.find((x) => sirve(x) && normalizar(x).includes(n)) ?? pedido;
      };
      const r = await ponerse(c.tx, id, {
        armadura: cual(e.armadura, antes?.armadura, armaduraEn),
        escudo: cual(e.escudo, antes?.escudo, esEscudo),
      });
      return {
        personaje: p.nombre,
        ca: r.ca,
        ...(r.sinSaber && {
          no_sabe_usar: r.sinSaber,
          nota: "Desventaja en lo de Fuerza y Destreza, y no puede lanzar conjuros.",
        }),
      };
    },
  ),
  herramienta(
    "mensaje_secreto",
    "Le manda a un solo jugador algo que los demás no ven: lo que solo su personaje percibe o sabe (lo que vio con una buena tirada de Percepción, un sueño, una pista de su misión personal) o la respuesta a algo que te dijo en secreto. No lo repitas en la narración.",
    z.object({ personaje: nombrePersonaje, texto: z.string().min(1).max(1000) }),
    async (c, e) => {
      const p = await personaje(c, e.personaje);
      await c.tx`insert into mensaje (campania_id, autor_tipo, destinatario_id, contenido)
        values (${c.campaniaId}, 'dm', ${p.id}, ${e.texto})`;
      return { personaje: p.nombre, enviado: true };
    },
  ),
  herramienta(
    "dar_inspiracion",
    "Premia el buen rol de un personaje jugador (actuar según su personalidad, una idea valiente o graciosa, darle lugar a otro, cumplir su misión personal) con inspiración: la gasta para tirar una prueba o un ataque con ventaja. Tiene una como máximo.",
    z.object({
      personaje: nombrePersonaje,
      motivo: z
        .string()
        .min(1)
        .max(200)
        .describe("Qué hizo, para que la mesa lo vea, por ejemplo 'se quedó a cubrir a Beto'"),
    }),
    async (c, e) => {
      const p = await personaje(c, e.personaje);
      if (p.inspiracion)
        throw new ErrorHerramienta(`${p.nombre} ya tiene inspiración sin usar: se tiene una sola.`);
      await c.tx`update personaje set inspiracion = true, version = version + 1 where id = ${p.id}`;
      return { personaje: p.nombre, motivo: e.motivo };
    },
  ),
  herramienta(
    "registrar_hecho",
    "Anota algo que pasó y conviene recordar en sesiones futuras: una promesa, un enemigo nuevo, un secreto descubierto.",
    z.object({
      texto: z.string().min(1).max(500),
      importancia: z
        .number()
        .int()
        .min(1)
        .max(3)
        .default(1)
        .describe("1 detalle, 2 importante, 3 clave para la historia"),
    }),
    async (c, e) => {
      await c.tx`insert into hecho (campania_id, texto, importancia) values (${c.campaniaId}, ${e.texto}, ${e.importancia})`;
      return { anotado: true };
    },
  ),

  herramienta(
    "anotar_pnj",
    "Cada vez que el grupo conoce o trata con un personaje no jugador que importa: lo crea la primera vez, cambia su actitud hacia el grupo y anota qué pasó, para que la próxima vez se acuerde. Los jugadores ven su nombre, la descripción y la actitud.",
    z.object({
      nombre: z.string().min(1).max(80),
      descripcion: z
        .string()
        .min(1)
        .max(300)
        .optional()
        .describe("Quién es, lo que el grupo sabe de él, sin sus secretos. Obligatoria la primera vez"),
      actitud: z.enum(ACTITUDES).optional().describe("Cómo se siente ahora con el grupo"),
      recuerdo: z
        .string()
        .min(1)
        .max(300)
        .optional()
        .describe("Qué pasó con el grupo, por ejemplo 'Le prometieron recuperar su barco'"),
      vivo: z.boolean().optional().describe("false si murió"),
      faccion: z
        .string()
        .min(1)
        .max(80)
        .optional()
        .describe("A qué facción pertenece (anotada antes con anotar_faccion), o 'ninguna' para sacarlo"),
    }),
    async (c, e) => {
      let faccionId: string | null | undefined;
      if (e.faccion && normalizar(e.faccion) === "ninguna") faccionId = null;
      else if (e.faccion) {
        const facciones = await c.tx`select id, nombre from faccion where campania_id = ${c.campaniaId}`;
        const f = facciones.find((x) => normalizar(x.nombre) === normalizar(e.faccion!));
        if (!f)
          throw new ErrorHerramienta(
            `No hay ninguna facción "${e.faccion}": creala antes con anotar_faccion. Facciones: ${facciones.map((x) => x.nombre).join(", ") || "ninguna"}.`,
          );
        faccionId = f.id;
      }
      const filas = await c.tx`select id, nombre, descripcion, actitud, recuerdos, vivo from pnj
        where campania_id = ${c.campaniaId} for update`;
      const previo = filas.find((f) => normalizar(f.nombre) === normalizar(e.nombre));
      if (!previo && !e.descripcion)
        throw new ErrorHerramienta(`"${e.nombre}" es nuevo: pasá una descripción corta de quién es.`);
      const actual = previo ?? { recuerdos: [], vivo: true, actitud: "neutral" };
      const recuerdos = e.recuerdo
        ? [...actual.recuerdos, e.recuerdo].slice(-MAX_RECUERDOS)
        : actual.recuerdos;
      const datos = {
        descripcion: e.descripcion ?? previo?.descripcion,
        actitud: e.actitud ?? actual.actitud,
        recuerdos,
        vivo: e.vivo ?? actual.vivo,
        ...(faccionId !== undefined && { faccion_id: faccionId }),
      };
      if (previo) await c.tx`update pnj set ${c.tx(datos)}, updated_at = now() where id = ${previo.id}`;
      else await c.tx`insert into pnj ${c.tx({ ...datos, campania_id: c.campaniaId, nombre: e.nombre })}`;
      return {
        pnj: previo?.nombre ?? e.nombre,
        nuevo: !previo,
        antes: previo?.actitud ?? null,
        actitud: datos.actitud,
        vivo: datos.vivo,
        recuerdos: recuerdos.length,
      };
    },
  ),

  herramienta(
    "anotar_faccion",
    "Cuando el grupo conoce, ayuda o perjudica a un grupo organizado (un gremio, la guardia, un culto, un pueblo, una casa noble): la crea la primera vez y sube o baja su reputación con el grupo, de -100 (enemiga) a 100 (aliada). Los jugadores ven el nombre, la descripción y la reputación.",
    z.object({
      nombre: z.string().min(1).max(80),
      descripcion: z
        .string()
        .min(1)
        .max(300)
        .optional()
        .describe("Qué es, lo que el grupo sabe, sin sus secretos. Obligatoria la primera vez"),
      objetivo: z.string().min(1).max(300).optional().describe("Qué quiere de verdad (solo lo ves vos)"),
      cambio: z
        .number()
        .int()
        .min(-30)
        .max(30)
        .optional()
        .describe("Cuánto cambia la reputación: ±5 algo menor, ±15 importante, ±30 enorme"),
      motivo: z
        .string()
        .min(1)
        .max(200)
        .optional()
        .describe("Por qué cambia, por ejemplo 'les devolvieron el cargamento'"),
    }),
    async (c, e) => {
      if (e.cambio && !e.motivo) throw new ErrorHerramienta("Si cambia la reputación, pasá el motivo.");
      const filas = await c.tx`select id, nombre, reputacion from faccion
        where campania_id = ${c.campaniaId} for update`;
      const previa = filas.find((f) => normalizar(f.nombre) === normalizar(e.nombre));
      if (!previa && !e.descripcion)
        throw new ErrorHerramienta(`"${e.nombre}" es nueva: pasá una descripción corta de qué es.`);
      const antes: number = previa?.reputacion ?? 0;
      const reputacion = Math.max(-100, Math.min(100, antes + (e.cambio ?? 0)));
      const datos = {
        reputacion,
        ...(e.descripcion && { descripcion: e.descripcion }),
        ...(e.objetivo && { objetivo: e.objetivo }),
      };
      if (previa) await c.tx`update faccion set ${c.tx(datos)}, updated_at = now() where id = ${previa.id}`;
      else await c.tx`insert into faccion ${c.tx({ ...datos, campania_id: c.campaniaId, nombre: e.nombre })}`;
      return {
        faccion: previa?.nombre ?? e.nombre,
        nueva: !previa,
        cambio: reputacion - antes,
        reputacion,
        nivel: nivelReputacion(reputacion),
        motivo: e.motivo ?? null,
      };
    },
  ),
  herramienta(
    "fijar_mision",
    "Cambia la misión principal que ven los jugadores en la mesa. La anterior queda como completada o fallida.",
    z.object({
      titulo: z
        .string()
        .min(1)
        .max(120)
        .describe("lo que el grupo tiene que lograr, por ejemplo 'Encontrar al farero'"),
      descripcion: z.string().max(500).optional().describe("una o dos frases con lo que saben hasta ahora"),
      anterior: z.enum(["completada", "fallida"]).default("completada"),
    }),
    async (c, e) => {
      await c.tx`update mision set estado = ${e.anterior}, updated_at = now()
        where campania_id = ${c.campaniaId} and tipo = 'principal' and estado = 'activa'`;
      await c.tx`insert into mision (campania_id, titulo, descripcion, tipo)
        values (${c.campaniaId}, ${e.titulo}, ${e.descripcion ?? null}, 'principal')`;
      return { mision: e.titulo };
    },
  ),

  herramienta(
    "mision_personal",
    `Las misiones propias de un personaje jugador, salidas de su historia (encontrar a su hermana, vengar a su maestro, pagar una deuda). Solo las ve ese jugador; puede tener hasta ${MAX_MISIONES_PERSONALES} activas. Con un titulo nuevo crea otra; con el de una activa la actualiza; con estado 'completada' o 'fallida' la cierra. Sin titulo actualiza la única activa.`,
    z.object({
      personaje: nombrePersonaje,
      titulo: z
        .string()
        .min(1)
        .max(120)
        .optional()
        .describe("Lo que quiere lograr, por ejemplo 'Encontrar a su hermana Ilse'"),
      descripcion: z
        .string()
        .min(1)
        .max(500)
        .optional()
        .describe("Lo que sabe hasta ahora, en una o dos frases"),
      estado: z.enum(["activa", "completada", "fallida"]).default("activa"),
    }),
    async (c, e) => {
      const p = await personaje(c, e.personaje);
      const activas = await c.tx`select id, titulo from mision
        where personaje_id = ${p.id} and tipo = 'personal' and estado = 'activa'
        order by created_at for update`;
      const lista = activas.map((m) => `"${m.titulo}"`).join(", ") || "ninguna";
      const actual = e.titulo
        ? activas.find((m) => normalizar(m.titulo) === normalizar(e.titulo!))
        : activas.length === 1
          ? activas[0]
          : undefined;
      if (!actual && !e.titulo)
        throw new ErrorHerramienta(`Pasá el titulo de la misión. Activas de ${p.nombre}: ${lista}.`);
      if (!actual && e.estado !== "activa")
        throw new ErrorHerramienta(`${p.nombre} no tiene esa misión activa. Activas: ${lista}.`);
      if (!actual && activas.length >= MAX_MISIONES_PERSONALES)
        throw new ErrorHerramienta(
          `${p.nombre} ya tiene ${activas.length} misiones personales activas (${lista}): cerrá una antes de abrir otra.`,
        );
      const datos = { estado: e.estado, ...(e.descripcion && { descripcion: e.descripcion }) };
      if (actual) await c.tx`update mision set ${c.tx(datos)}, updated_at = now() where id = ${actual.id}`;
      else
        await c.tx`insert into mision ${c.tx({ titulo: e.titulo!, ...datos, campania_id: c.campaniaId, personaje_id: p.id, tipo: "personal" })}`;
      return { personaje: p.nombre, mision: actual?.titulo ?? e.titulo!, nueva: !actual, estado: e.estado };
    },
  ),
  herramienta(
    "abrir_votacion",
    "Cuando el grupo tiene que decidir algo entre todos (qué camino tomar, si pelear o negociar, a quién creerle) y no se ponen de acuerdo, abrí una votación y terminá tu narración ahí. Cada jugador vota desde su panel; cuando votan todos, el resultado te llega como mensaje.",
    z.object({
      pregunta: z.string().min(1).max(200).describe("Por ejemplo '¿Entramos a la cripta esta noche?'"),
      opciones: z.array(z.string().min(1).max(80)).min(2).max(6),
    }),
    async (c, e) => {
      const abierta = await votacionAbierta(c.tx, c.campaniaId);
      if (abierta)
        throw new ErrorHerramienta(
          `Ya hay una votación abierta: «${abierta.pregunta}». Esperá el resultado o cerrala con cerrar_votacion.`,
        );
      await c.tx`insert into votacion (campania_id, pregunta, opciones)
        values (${c.campaniaId}, ${e.pregunta}, ${e.opciones})`;
      return { pregunta: e.pregunta, opciones: e.opciones };
    },
  ),
  herramienta(
    "cerrar_votacion",
    "Cierra la votación abierta con los votos que hay (si alguien no vota o el grupo ya decidió hablando). Te devuelve el resultado.",
    z.object({}),
    async (c) => {
      const r = await cerrarVotacion(c.tx, c.campaniaId, false);
      if (!r) throw new ErrorHerramienta("No hay ninguna votación abierta.");
      return r;
    },
  ),
  herramienta(
    "dar_monedas",
    "Le da o le cobra monedas a un personaje jugador: una recompensa, lo que le pagan por vender algo (la mitad de su precio), la cuenta de la posada, un soborno. Con po negativo cobra; si no le alcanza, falla y te dice cuánto tiene. Con una tienda abierta, el jugador compra y vende (lo que tiene precio) solo, desde su panel.",
    z.object({
      personaje: nombrePersonaje,
      po: z
        .number()
        .min(-100000)
        .max(100000)
        .refine((n) => pcDeOro(n) !== 0, "Tiene que ser distinto de 0")
        .describe("Piezas de oro; 0.1 = 1 pieza de plata. Negativo para cobrar"),
      motivo: z.string().min(1).max(120),
    }),
    async (c, e) => {
      const p = await personaje(c, e.personaje);
      const pc = pcDeOro(e.po);
      const quedan = pc > 0 ? sumarMonedas(monedasDe(p), pc) : pagarMonedas(monedasDe(p), -pc);
      await guardarMonedas(c.tx, p.id, quedan);
      return {
        personaje: p.nombre,
        cambio: textoPrecio(Math.abs(pc)),
        cobro: pc < 0,
        motivo: e.motivo,
        tiene: textoMonedas(quedan),
      };
    },
  ),
  herramienta(
    "tirar_botin",
    "Lo que encuentran al revisar enemigos vencidos, un cofre o un escondite: el servidor tira las monedas (según el nivel del grupo) y a veces un objeto mágico, y se lo da al personaje que lo agarra. Narrá lo que salió; los efectos mágicos los aplicás vos cuando corresponda. Para un objeto puntual de la historia, usá dar_objeto.",
    z.object({
      personaje: nombrePersonaje.describe("Quién lo agarra"),
      importancia: z
        .enum(["menor", "normal", "mayor"])
        .describe(
          "menor: un enemigo común; normal: un grupo o un cofre; mayor: un jefe o un tesoro escondido (siempre trae magia)",
        ),
    }),
    async (c, e) => {
      const p = await personaje(c, e.personaje);
      const [g] = await c.tx`select round(avg(nivel))::int as nivel from personaje
        where campania_id = ${c.campaniaId} and estado <> 'muerto'`;
      const b = tirarBotin(g!.nivel, e.importancia, c.rng);
      await guardarMonedas(c.tx, p.id, sumarMonedas(monedasDe(p), pcDeOro(b.po)));
      if (b.objeto) {
        const o = await objetoDeCampania(c.tx, c.campaniaId, b.objeto.nombre, b.objeto.tipo);
        await ponerEnInventario(c.tx, p.id, o.id, 1);
      }
      return {
        personaje: p.nombre,
        monedas: `${b.po} po`,
        ...(b.objeto && {
          objeto: b.objeto.nombre,
          rareza: NOMBRE_RAREZA[b.objeto.rareza],
          efecto: b.objeto.efecto,
        }),
      };
    },
  ),
  herramienta(
    "abrir_tienda",
    "Un mercader muestra lo que vende: los jugadores ven la lista con precios y compran solos desde su panel (se les descuenta y lo reciben). Usá precios del Manual (espada larga 15 po, poción de curación 50 po, cuerda 1 po). Reemplaza lo que vendía antes ese mercader; las tiendas se cierran al cambiar de escena.",
    z.object({
      mercader: z.string().min(1).max(80).describe("Nombre del PNJ que vende; si no existe, se crea"),
      objetos: z
        .array(
          z.object({
            nombre: z.string().min(1).max(80),
            tipo: z.enum(TIPOS_OBJETO),
            precio_po: z.number().min(0.01).max(100000),
            stock: z.number().int().min(1).max(99).default(5),
          }),
        )
        .min(1)
        .max(20),
    }),
    async (c, e) => {
      const pnjs = await c.tx`select id, nombre from pnj where campania_id = ${c.campaniaId}`;
      let pnj = pnjs.find((n) => normalizar(n.nombre) === normalizar(e.mercader));
      if (!pnj)
        [pnj] = await c.tx`insert into pnj (campania_id, nombre, descripcion)
          values (${c.campaniaId}, ${e.mercader}, 'Comerciante') returning id, nombre`;
      await c.tx`delete from mercancia where pnj_id = ${pnj!.id}`;
      for (const o of e.objetos) {
        const objeto = await objetoDeCampania(c.tx, c.campaniaId, o.nombre, o.tipo, {
          precio_pc: pcDeOro(o.precio_po),
        });
        await c.tx`insert into mercancia (pnj_id, objeto_id, precio_pc, stock)
          values (${pnj!.id}, ${objeto.id}, ${pcDeOro(o.precio_po)}, ${o.stock})
          on conflict (pnj_id, objeto_id) do update set precio_pc = excluded.precio_pc, stock = excluded.stock`;
      }
      return { mercader: pnj!.nombre, objetos: e.objetos.length };
    },
  ),
  herramienta(
    "cerrar_tienda",
    "El mercader deja de vender (se fue, cerró, el grupo lo ofendió).",
    z.object({ mercader: z.string().min(1).max(80) }),
    async (c, e) => {
      const tienda = (await tiendasAbiertas(c.tx, c.campaniaId)).find(
        (t) => normalizar(t.mercader) === normalizar(e.mercader),
      );
      if (!tienda) throw new ErrorHerramienta(`${e.mercader} no tiene la tienda abierta.`);
      await c.tx`delete from mercancia where pnj_id = ${tienda.pnjId}`;
      return { mercader: tienda.mercader, cerrada: true };
    },
  ),
  herramienta(
    "cambiar_escena",
    "Cierra la escena actual y abre otra. Usala cuando el grupo se va a otro lugar o pasa bastante tiempo; la escena que se cierra queda resumida en tu memoria y las tiendas abiertas se cierran.",
    z.object({
      titulo: z
        .string()
        .min(1)
        .max(120)
        .describe("título corto de la escena nueva, por ejemplo 'El faro de noche'"),
    }),
    async (c, e) => {
      const { sesion, escena } = await asegurarEscena(c.tx, c.campaniaId);
      const orden = escena.orden + 1;
      await c.tx`insert into escena (sesion_id, orden, titulo) values (${sesion.id}, ${orden}, ${e.titulo})`;
      // En otro lugar las tiendas de antes ya no están a mano.
      await c.tx`delete from mercancia where pnj_id in (select id from pnj where campania_id = ${c.campaniaId})`;
      return { escena: orden, titulo: e.titulo };
    },
  ),
  herramienta(
    "descanso_corto",
    "El grupo descansa una hora (fuera de combate). A cada personaje herido que tiene dados de golpe le pide que tire uno desde su panel: se cura lo que sale más su Constitución. Si después alguno quiere gastar otro, volvé a llamarla.",
    z.object({}),
    async (c) => {
      await sinCombate(c);
      const pjs =
        await c.tx`select * from personaje where campania_id = ${c.campaniaId} and estado <> 'muerto'
        order by created_at for update`;
      const tiran: string[] = [];
      const no: string[] = [];
      const brujos: string[] = [];
      const recuperan: string[] = [];
      // Canción de descanso: con un bardo despierto, quien se cura con dados de golpe suma uno más.
      const bardo = pjs
        .filter((p) => p.pv_actual > 0)
        .reduce((m, p) => Math.max(m, enClase(p as never, "bardo").nivel), 0);
      const cancion = dadoCancionDeDescanso(bardo);
      const luces = await seGastanLasLuces(c, 1);
      for (const p of pjs) {
        if (p.pv_actual > 0) {
          // Vuelven los rasgos de descanso corto; lo que dura minutos (furia, inspiración bárdica) ya pasó.
          const q = quienDe(p);
          const antes = recursosDe(q, p.recursos);
          const despues = gastadosTrasDescanso(q, p.recursos, "corto");
          const vuelven = Object.entries(antes)
            .filter(([id, r]) => r.usados > 0 && !(id in despues))
            .map(([, r]) => r.nombre);
          if (vuelven.length) recuperan.push(`${p.nombre}: ${vuelven.join(", ")}`);
          await c.tx`update personaje set recursos = ${c.tx.json(despues)},
            efectos = efectos - ${[...EFECTOS_DE_COMBATE, "inspiracion_bardica", "inspiracion_valor", "proxima", "dado_fijo", "saber", "sigilo", "sanado"]}::text[] where id = ${p.id}`;
        }
        // La magia del pacto: el brujo recupera sus espacios de conjuro con el descanso corto.
        if (enClase(p as never, "brujo").nivel > 0 && p.pv_actual > 0) {
          const espacios = recuperarPacto(espaciosDe(p as never, p.espacios_conjuro));
          await c.tx`update personaje set espacios_conjuro = ${c.tx.json(espacios)} where id = ${p.id}`;
          brujos.push(p.nombre);
        }
        const caras = mejorDado(dadosDe(p as never));
        if (p.pv_actual === 0 || p.pv_actual >= p.pv_tope || caras === null) {
          no.push(
            `${p.nombre} (${p.pv_actual === 0 ? "está a 0 PV" : p.pv_actual >= p.pv_tope ? "no está herido" : "no le quedan dados de golpe"})`,
          );
          continue;
        }
        await pedirTirada(c, p.id, {
          tipo: "dado_golpe",
          caras,
          bono: modificador(p.con),
          ...(cancion && { cancion }),
        });
        tiran.push(p.nombre);
      }
      return {
        tiran_dado_de_golpe: tiran,
        ...(luces.length && { luces }),
        no_tiran: no,
        ...(brujos.length && { recuperan_espacios_de_conjuro: brujos }),
        ...(recuperan.length && { recuperan_rasgos: recuperan }),
        ...(cancion && { cancion_de_descanso: `el bardo suma 1d${cancion} a quien se cure` }),
        ...(pjs.some((p) => enClase(p as never, "mago").nivel || enClase(p as never, "druida").nivel) && {
          recuperacion_de_espacios:
            "El mago (recuperación arcana) y el druida del Círculo de la Tierra (recuperación natural) pueden recuperar espacios ahora con usar_rasgo.",
        }),
        nota: tiran.length ? "Lo tiran los jugadores desde su panel; no hace falta que esperes." : undefined,
      };
    },
  ),
  herramienta(
    "descanso_largo",
    "El grupo duerme o descansa 8 horas (fuera de combate): pasa un día (comen y toman agua), recuperan todos los PV, la mitad de sus dados de golpe y los espacios de conjuro, se les van las condiciones y, si comieron y tomaron agua, baja un nivel de agotamiento. Quien está a 0 PV y estable vuelve en sí con 1 PV; sin estabilizar no recupera nada. Después de un viaje de un día o más no hace falta: viajar ya cuenta las noches del camino.",
    z.object({ comida: esquemaComida, agua: esquemaAgua }),
    async (c, e) => {
      await sinCombate(c);
      const dia = await pasanDias(c, 1, { comida: e.comida, agua: e.agua });
      const resultado = await dormir(c, 1, e.agua === "hay");
      await c.tx`insert into evento (campania_id, tipo, actor, datos) values (${c.campaniaId}, 'descanso', 'dm',
        ${c.tx.json({ texto: "El grupo hizo un descanso largo: recuperan PV, dados de golpe y conjuros." })})`;
      return { descansaron: resultado, dia: dia.dia, comida_y_agua: dia.personajes };
    },
  ),
  herramienta(
    "lanzar_conjuro",
    "Un personaje jugador lanza un conjuro de su hoja: gasta el espacio (los trucos y los rituales no gastan) y, si es de concentración, suelta el que sostenía. Llamala antes de resolver el efecto; después, si ataca seguí con atacar, y si en combate hace tirar una salvación (Bola de fuego, Manos ardientes, Inmovilizar persona), con hacer_salvar. Los que se quedan en el mapa (Telaraña, Grasa, Enmarañar, Nube brumosa, Oscuridad, Rayo de luna, Espíritus guardianes, los muros…) llevan 'donde' y los maneja el sistema de punta a punta: no uses hacer_salvar. Los que cambian números los aplica acá mismo el sistema, a quienes pases en 'sobre': Bendecir, Perdición, Orientación divina, Resistencia, Armadura de mago, Escudo de la fe, Piel robliza, Acelerar, Ralentizar, Contorno borroso, Protección contra el bien y el mal, Favor divino y Arma mágica (los enemigos salvan solos). Los que traen criaturas (Conjurar animales, Reanimar a los muertos, Encontrar familiar, Animar los objetos…) llevan 'criaturas'. A nivel superior pasá `nivel` y subí vos los dados según el conjuro. Si pide un material con precio (Revivir, 300 po en diamantes), el sistema se fija que lo lleve y lo gasta. Si no le quedan espacios, no lo puede lanzar: decíselo.",
    z.object({
      personaje: nombrePersonaje,
      conjuro: z.string().min(1).max(80).describe("Nombre del conjuro, como figura en su hoja"),
      nivel: z
        .number()
        .int()
        .min(1)
        .max(9)
        .optional()
        .describe("Nivel del espacio que gasta, si lo sube; si no, el más bajo que le quede"),
      ritual: z
        .boolean()
        .default(false)
        .describe(
          "Como ritual: tarda 10 minutos más y no gasta espacio (solo conjuros ritual, fuera de combate)",
        ),
      sobre: z
        .array(z.string().min(1))
        .max(12)
        .optional()
        .describe("A quiénes les cambia los números: los nombres de los aliados o de los enemigos"),
      ...DONDE,
      ...CON_CRIATURAS,
    }),
    async (c, e) => {
      const p = await personaje(c, e.personaje);
      const cj = buscarConjuro(nombreDeConjuro(e.conjuro));
      if (!cj)
        throw new ErrorHerramienta(
          `"${e.conjuro}" no está en el Manual del Jugador: no existe y no pasa nada. Decíselo y ofrecele un conjuro de su hoja.`,
        );
      const sabe = (p.conjuros as string[]).flatMap((x) => buscarConjuro(nombreDeConjuro(x))?.nombre ?? []);
      const soloRitual = !sabe.includes(cj.nombre) && (p.rituales as string[]).includes(cj.nombre);
      if (soloRitual && !e.ritual)
        throw new ErrorHerramienta(
          `${p.nombre} no tiene ${cj.nombre} preparado: solo lo puede lanzar como ritual (ritual: true, tarda 10 minutos más).`,
        );
      if (!sabe.includes(cj.nombre) && !soloRitual)
        throw new ErrorHerramienta(
          `${p.nombre} no tiene ${cj.nombre} en su hoja. ${sabe.length ? `Tiene: ${sabe.join(", ")}` : "No sabe ningún conjuro"}. ` +
            "Si es de un pergamino, una varita u otro objeto que lleva, resolvelo sin esta herramienta y sacale el objeto o la carga.",
        );
      if (p.estado !== "consciente")
        throw new ErrorHerramienta(`${p.nombre} está ${p.estado}: no puede lanzar conjuros.`);
      if (!puedeActuar(condicionesDePj(p)))
        throw new ErrorHerramienta(`${p.nombre} está ${p.condiciones.join(", ")}: no puede lanzar conjuros.`);
      if (e.ritual && !cj.ritual) throw new ErrorHerramienta(`${cj.nombre} no se puede lanzar como ritual.`);
      if (
        e.ritual &&
        !soloRitual &&
        !["bardo", "clerigo", "druida", "mago"].some((k) => enClase(p as never, k as Clase).nivel) &&
        !tieneRasgo(p as never, /lanzador ritual|libro de los secretos ancestrales|ritual caster/)
      )
        throw new ErrorHerramienta(
          `${p.nombre} no puede lanzar rituales (son del bardo, el clérigo, el druida y el mago): que gaste el espacio.`,
        );
      if (e.ritual) await sinCombate(c, "lanzar un ritual");
      let ef = efectosDe(p);
      if (ef.furia) throw new ErrorHerramienta(`${p.nombre} está en furia: no puede lanzar conjuros.`);
      if (ef.forma)
        throw new ErrorHerramienta(
          `${p.nombre} está en forma de ${ef.forma.nombre}: no puede lanzar conjuros.`,
        );

      const ajeno = puestoAjeno(p as never, p.puesto);
      if (ajeno)
        throw new ErrorHerramienta(
          `${p.nombre} lleva puesto algo que no sabe usar (${ajeno}): así no puede lanzar conjuros. Que se lo saque.`,
        );

      const conReaccion = await verTurno(c, p, `lanzar ${cj.nombre}`, /reacci/i.test(cj.tiempo));

      // Los trucos y conjuros de su turno gastan la acción (o la adicional): lo que le queda para atacar cambia.
      const co = conReaccion || /reacci/i.test(cj.tiempo) ? null : await combateActivo(c);
      if (/minuto|hora/i.test(cj.tiempo)) await sinCombate(c, `lanzar ${cj.nombre} (tarda ${cj.tiempo})`);
      const enElla = await combateActivo(c);
      const suyo = enElla && [...enElla.participantes.values()].find((x) => x.personajeId === p.id);
      if (suyo && enSilencio(enElla, suyo) && !SIN_PALABRAS.includes(cj.nombre))
        throw new ErrorHerramienta(
          `${p.nombre} está en medio de un Silencio: no puede decir las palabras de ${cj.nombre}. Que salga primero.`,
        );
      if (suyo && sinMagia(enElla, suyo))
        throw new ErrorHerramienta(
          `${p.nombre} está en un Campo antimagia: ahí ningún conjuro funciona. Que salga primero.`,
        );
      const espacios = espaciosDe(p as never, p.espacios_conjuro);
      let gasta: number | null = null;
      // El Arcano místico del brujo: una vez por descanso largo, sin gastar espacio.
      const arcano = (p.conjuros as string[]).some(
        (x) => /arcano m[ií]stico/i.test(x) && buscarConjuro(nombreDeConjuro(x))?.nombre === cj.nombre,
      );
      // El de Iniciado en la magia: una vez por descanso largo sin espacio; más veces, solo si es de una clase suya.
      const deIniciado = (p.rasgos as string[]).includes(`Conjuro de iniciado: ${cj.nombre}`);
      const deSuClase = clasesDe(p as never).some((x) => x.id && cj.clases.includes(x.id));
      const gratis = deIniciado && !e.ritual && !e.nivel && !p.recursos.iniciado;
      if (deIniciado && !gratis && !deSuClase && !e.ritual)
        throw new ErrorHerramienta(
          `${p.nombre} ya usó ${cj.nombre} (Iniciado en la magia, siempre a nivel 1): vuelve con el descanso largo.`,
        );
      if (gratis)
        await c.tx`update personaje set recursos = ${c.tx.json({ ...p.recursos, iniciado: 1 })} where id = ${p.id}`;
      else if (arcano) {
        const id = `arcano_${cj.nivel}`;
        if (p.recursos[id])
          throw new ErrorHerramienta(
            `${p.nombre} ya usó su Arcano místico de nivel ${cj.nivel}: vuelve con el descanso largo.`,
          );
        await c.tx`update personaje set recursos = ${c.tx.json({ ...p.recursos, [id]: 1 })} where id = ${p.id}`;
      } else if (cj.nivel > 0 && !e.ritual) {
        if (e.nivel !== undefined && e.nivel < cj.nivel)
          throw new ErrorHerramienta(
            `${cj.nombre} es de nivel ${cj.nivel}: no se lanza con un espacio menor.`,
          );
        const libres = Object.entries(espacios)
          .filter(([n, x]) => Number(n) >= (e.nivel ?? cj.nivel) && x.usados < x.max)
          .map(([n]) => Number(n));
        gasta = e.nivel === undefined ? (libres[0] ?? null) : libres.includes(e.nivel) ? e.nivel : null;
        if (gasta === null) {
          const quedan = Object.entries(espacios).filter(([, x]) => x.usados < x.max);
          throw new ErrorHerramienta(
            `${p.nombre} no tiene espacios libres de nivel ${e.nivel ?? cj.nivel}${e.nivel ? "" : " o más"}. ` +
              (quedan.length
                ? `Le quedan: ${quedan.map(([n, x]) => `nivel ${n}: ${x.max - x.usados}`).join(", ")}.`
                : "No le queda ninguno: los recupera con un descanso largo."),
          );
        }
        gastarEspacio(espacios[gasta]!);
        await c.tx`update personaje set espacios_conjuro = ${c.tx.json(espacios)} where id = ${p.id}`;
      }
      // Emboscada mágica (bribón arcano 9): si lo lanza escondido, salvan con desventaja.
      const emboscada = !!ef.escondido && tieneSubclase(p as never, "picaro", "Bribón arcano", 9);
      if (co)
        await anotarEnElTurno(c, co, p, (t) => ({
          conjuros: [
            ...(t.conjuros ?? []),
            {
              nombre: cj.nombre,
              rayos: rayosDe(cj.nombre, p.nivel, gasta ?? 0),
              adicional: /adicional/i.test(cj.tiempo),
              nivel: cj.nivel,
              ...(gasta && { espacio: gasta }),
              ...(emboscada && { emboscada }),
            },
          ],
        }));
      // Lanzar un conjuro delata al que estaba escondido.
      ef = efectosDe(p);
      const sale = !!ef.escondido;
      const pelea = await combateActivo(c);
      const yo = pelea && [...pelea.participantes.values()].find((x) => x.personajeId === p.id);
      const levanta = cj.nombre === "Escudo" && !!yo;
      if (sale || levanta) {
        ef = { ...ef, ...(levanta && { escudo: true }) };
        delete ef.escondido;
        await guardarEfectos(c, p.id, ef);
      }
      if (pelea && yo) await dejarDeSerInvisible(c, pelea, yo);
      const suelta = cj.concentracion && p.concentracion !== cj.nombre ? p.concentracion : null;
      if (cj.concentracion) {
        // Primero suelta el que sostenía, aunque sea el mismo: la base saca lo que les hacía a los demás.
        await c.tx`update personaje set concentracion = null where id = ${p.id}`;
        await c.tx`update personaje set concentracion = ${cj.nombre} where id = ${p.id}`;
      }
      const material = await usarComponente(c, p, cj.nombre);
      const efecto = await aplicarConjuro(c, p, cj, gasta ?? cj.nivel, e.sobre);
      const notas = await alLanzar(c, p, cj, gasta);
      const trae = await invocar(c, p.nombre, cj, gasta ?? cj.nivel, e);
      // Los que se quedan en el mapa. Se vuelve a leer la pelea: soltar el anterior se llevó lo suyo.
      let mapa = null;
      const enMapa = yo && ZONAS[cj.nombre] ? await combateActivo(c) : null;
      if (enMapa) {
        const pj = await personaje(c, p.nombre);
        const de = enMapa.participantes.get(yo!.id)!;
        if (ZONAS[cj.nombre]!.lanzar && co) await usarLanzado(c, enMapa, de, pj, cj);
        mapa = await ponerZona(c, enMapa, de, cj, e, {
          mas: Math.max(0, (gasta ?? cj.nivel) - cj.nivel),
          cd: cdDelConjuro(pj, cj),
          pj,
        });
      }
      const como = gasta
        ? `con un espacio de nivel ${gasta}`
        : cj.nivel === 0
          ? "(truco)"
          : arcano
            ? "con su Arcano místico"
            : gratis
              ? "sin gastar espacio (Iniciado en la magia)"
              : "como ritual";
      await c.tx`insert into evento (campania_id, tipo, actor, datos) values (${c.campaniaId}, 'conjuro', ${p.id},
        ${c.tx.json({ texto: `${p.nombre} lanza ${cj.nombre} ${como}${suelta ? ` y suelta ${suelta}` : ""}` })})`;
      return {
        personaje: p.nombre,
        conjuro: cj.nombre,
        nivel_del_conjuro: cj.nivel,
        ...(gasta && { espacio_gastado: gasta, a_nivel_superior: gasta > cj.nivel }),
        le_quedan: Object.entries(espacios).map(([n, x]) => `nivel ${n}: ${x.max - x.usados}/${x.max}`),
        ...(cj.concentracion && { concentracion: cj.nombre }),
        ...(suelta && { deja_de_concentrarse_en: suelta }),
        ...(sale && { deja_de_estar_escondido: true }),
        ...(material && { material }),
        ...(efecto && { ...efecto, nota: "Los números ya los lleva el sistema: no los sumes." }),
        ...(levanta && { efecto: "+5 a la CA hasta que empiece su próximo turno (lo aplica el sistema)" }),
        ...(mapa && mapa),
        ...(trae && trae),
        ...(notas.length && { ademas: notas }),
        ...(conReaccion && { usa_su_reaccion: "si hace daño, seguí con atacar y reaccion" }),
        tiempo: cj.tiempo,
        alcance: cj.alcance,
        duracion: cj.duracion,
      };
    },
  ),
  herramienta(
    "terminar_concentracion",
    "El conjuro de concentración de un personaje se termina: se acabó su duración, lo soltó o algo lo interrumpió.",
    z.object({ personaje: nombrePersonaje }),
    async (c, e) => {
      const p = await personaje(c, e.personaje);
      if (!p.concentracion) throw new ErrorHerramienta(`${p.nombre} no se está concentrando en nada.`);
      await c.tx`update personaje set concentracion = null where id = ${p.id}`;
      return { personaje: p.nombre, termino: p.concentracion };
    },
  ),
  ...HERRAMIENTAS_RASGOS,
  ...HERRAMIENTAS_COMBATE,
  ...HERRAMIENTAS_AREA,
  ...HERRAMIENTAS_ZONAS,
  ...HERRAMIENTAS_CRIATURAS,
  ...HERRAMIENTAS_ACCIONES,
  ...HERRAMIENTAS_TRAMPAS,
  ...HERRAMIENTAS_ACERTIJOS,
  ...HERRAMIENTAS_MUNDO,
  ...HERRAMIENTAS_VIAJE,
  ...HERRAMIENTAS_TIEMPO,
];

/** Las definiciones que se le pasan a Claude en `tools`. Orden fijo, para no romper la caché del prompt. */
export const definicionesHerramientas: Anthropic.Tool[] = HERRAMIENTAS.map((h) => h.definicion);
const POR_NOMBRE = new Map(HERRAMIENTAS.map((h) => [h.definicion.name, h]));

const fallo = (uso: Anthropic.ToolUseBlock, mensaje: string): Anthropic.ToolResultBlockParam => ({
  type: "tool_result",
  tool_use_id: uso.id,
  content: mensaje,
  is_error: true,
});

/**
 * Ejecuta un pedido de herramienta de la IA en una transacción, junto con su evento en el registro.
 * Un reintento con el mismo tool_use_id devuelve el resultado guardado sin volver a aplicar nada.
 * Lo que la IA puede corregir (entrada inválida, nombre inexistente, dados mal escritos) vuelve como error.
 */
export async function ejecutarHerramienta(
  campaniaId: string,
  uso: Anthropic.ToolUseBlock,
  rng: Rng = rngDelSistema,
  privado: string | null = null,
): Promise<Anthropic.ToolResultBlockParam> {
  const h = POR_NOMBRE.get(uso.name);
  if (!h) return fallo(uso, `No existe la herramienta "${uso.name}".`);
  const entrada = h.esquema.safeParse(uso.input);
  if (!entrada.success) return fallo(uso, `Entrada inválida:\n${z.prettifyError(entrada.error)}`);
  try {
    const resultado = await db().begin(async (tx) => {
      const [previo] =
        await tx`select datos from evento where campania_id = ${campaniaId} and tool_use_id = ${uso.id}`;
      if (previo) return previo.datos.resultado as Resultado;
      const r = await h.ejecutar({ tx, campaniaId, rng, privado }, entrada.data);
      // `para`: en un turno privado el registro solo se lo muestra a ese jugador.
      const datos = { entrada: entrada.data, resultado: r, ...(privado && { para: privado }) };
      await tx`insert into evento (campania_id, tipo, actor, tool_use_id, datos)
        values (${campaniaId}, ${uso.name}, 'dm', ${uso.id}, ${tx.json(datos as never)})`;
      return r;
    });
    return { type: "tool_result", tool_use_id: uso.id, content: JSON.stringify(resultado) };
  } catch (e) {
    if (e instanceof ErrorHerramienta || e instanceof ErrorReglas || e instanceof ErrorImportacion)
      return fallo(uso, e.message);
    throw e;
  }
}
