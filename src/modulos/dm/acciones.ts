import "server-only";
import { z } from "zod";
import {
  distanciaPies,
  entero,
  esPared,
  nombreCasilla,
  puedeActuar,
  eligio,
  talentoConfiable,
  tamanio,
  type Casilla,
  type Modo,
  deEsteTurno,
  reconocerMontura,
  sinVelocidad,
  type Montura,
  enClase,
} from "@/modulos/reglas";
import { buscarConjuro, nombreDeConjuro } from "@/modulos/personajes";
import {
  activo,
  ALCANCE_CUERPO_A_CUERPO,
  buscar,
  claveTurno,
  combateActivo,
  condicionesDe,
  contarGolpe,
  gastarAccion,
  golpearMontura,
  restantes,
  tamanioDeRaza,
  turnoActual,
  enPie,
  esEnemigo,
  guardarCondiciones,
  guardarExpiran,
  indiceTamanio,
  moverA,
  ocupadas,
  pararse,
  revisarAgarres,
  sinMiedoLejano,
  ve,
  type Combate,
  type Participante,
} from "./combate";
import {
  bonoDe,
  daniarMontura,
  efectosDe,
  ErrorHerramienta,
  guardarEfectos,
  herramienta,
  modoDeSigilo,
  modoPorRasgos,
  nombrePersonaje,
  normalizar,
  pedirTirada,
  personaje,
  textoPedido,
  type Contexto,
  type Pedido,
} from "./herramienta";
import { sacarCondicion } from "./area";
import { conQueZafa, loAtrapa } from "./zonas";

const ACCIONES = [
  "esquivar",
  "destrabarse",
  "correr",
  "levantarse",
  "ayudar",
  "esconderse",
  "preparar",
  "agarrar",
  "empujar",
  "escapar",
  "soltar",
  "usar_objeto",
] as const;

type Concurso = Extract<Pedido, { tipo: "concurso" }>;

/** El participante del combate que es este personaje. */
function yoEn(co: Combate, personajeId: string) {
  const yo = [...co.participantes.values()].find((x) => x.personajeId === personajeId);
  if (!yo) throw new ErrorHerramienta("Ese personaje no está en el combate.");
  return yo;
}

const pegados = (a: Participante, b: Participante) =>
  !a.pos || !b.pos || distanciaPies(a.pos, b.pos) <= ALCANCE_CUERPO_A_CUERPO;

/** La tirada enfrentada de un monstruo: d20 más su modificador. */
function tiradaDe(c: Contexto, o: Participante, mod: number, que: string) {
  const d = entero(c.rng, 1, 20);
  return {
    total: d + mod,
    texto: `${o.nombre} sacó ${d + mod} en ${que} (dado ${d}, ${mod < 0 ? mod : `+${mod}`})`,
  };
}

/**
 * Las acciones de combate de un personaje jugador en su turno. Las que cambian tiradas las aplica el sistema;
 * las que se enfrentan a un monstruo (agarrar, empujar, escapar) o a su vista (esconderse) las tira el jugador.
 */
export const HERRAMIENTAS_ACCIONES = [
  herramienta(
    "accion_de_combate",
    "Un personaje jugador hace una acción de combate en su turno (las de ataque van por atacar; moverse, por mover). " +
      "esquivar (lo atacan con desventaja y tiene ventaja en salvaciones de Destreza hasta su próximo turno) · " +
      "destrabarse (este turno se mueve sin provocar ataques de oportunidad) · correr (una velocidad más de movimiento este turno) · " +
      "levantarse (el derribado se para sin caminar: le cuesta la mitad de su velocidad, no la acción; mover ya lo para solo) · " +
      "ayudar ('aliado': ventaja en su próximo ataque contra 'objetivo', que tiene que estar a 5 pies del que ayuda; sin objetivo, en su próxima prueba) · " +
      "esconderse (tira Sigilo contra la Percepción pasiva de los enemigos; tiene que estar fuera de su vista: si algo lo tapa que el mapa no muestra, pasá tapado) · " +
      "preparar ('que': qué hace y ante qué; cuando pase, usá atacar con reaccion) · " +
      "agarrar y empujar ('objetivo' a 5 pies, de hasta un tamaño más; tira Atletismo contra el monstruo; empujar: 'empujon' derribar o alejar) · " +
      "escapar (de quien lo agarra, en 'objetivo'; o de la Telaraña, los tentáculos o las raíces que lo atraparon, sin objetivo) · soltar (suelta a quien tenía agarrado) · " +
      "usar_objeto ('que': darle una poción a otro, prender una antorcha con yesca, cualquier cosa que le lleve la acción). " +
      "Cada uno tiene una acción por turno (atacar, lanzar un conjuro o una de estas): la cuenta el sistema. " +
      "adicional: con la acción astuta del pícaro (nivel 2+), correr, destrabarse o esconderse como acción adicional.",
    z.object({
      personaje: nombrePersonaje,
      accion: z.enum(ACCIONES),
      objetivo: z
        .string()
        .min(1)
        .optional()
        .describe("El enemigo: a quién agarra o empuja, de quién escapa, o contra quién ayuda"),
      aliado: z.string().min(1).optional().describe("Ayudar: a qué personaje ayuda"),
      empujon: z
        .enum(["derribar", "alejar"])
        .default("derribar")
        .describe("Empujar: lo tira al piso o lo aleja 5 pies"),
      que: z
        .string()
        .min(1)
        .max(200)
        .optional()
        .describe("Preparar: qué hace y ante qué. Usar un objeto: cuál y para qué"),
      tapado: z
        .boolean()
        .default(false)
        .describe("Esconderse: algo lo tapa aunque el mapa no lo muestre (niebla, oscuridad, follaje denso)"),
      adicional: z
        .boolean()
        .default(false)
        .describe("Con la acción astuta del pícaro: como acción adicional"),
      de_la_montura: z
        .boolean()
        .default(false)
        .describe("Montado: esquiva su montura y no él (correr y destrabarse ya los hace la montura sola)"),
    }),
    async (c, e) => {
      const co = await activo(c);
      const pj = await personaje(c, e.personaje);
      const yo = yoEn(co, pj.id);
      const turno = co.participantes.get(co.orden[co.indice]!)!;
      if (turno.id !== yo.id)
        throw new ErrorHerramienta(
          `Es el turno de ${turno.nombre}: las acciones se hacen en el turno propio.`,
        );
      if (!enPie(yo) || !puedeActuar(condicionesDe(yo)))
        throw new ErrorHerramienta(`${yo.nombre} no está en condiciones de actuar.`);
      if (e.adicional) {
        if (!["correr", "destrabarse", "esconderse"].includes(e.accion))
          throw new ErrorHerramienta("Como acción adicional solo se puede correr, destrabarse o esconderse.");
        // En furia, el Tótem del Águila también corre con la adicional.
        const aguila =
          e.accion === "correr" && !!efectosDe(pj).furia && eligio(pj as never, "Tótem", "Águila");
        if (enClase(pj as never, "picaro").nivel < 2 && !aguila)
          throw new ErrorHerramienta(
            "Eso como acción adicional es la acción astuta del pícaro (nivel 2+), o correr en furia con el Tótem del Águila.",
          );
      }
      const animal = efectosDe(pj).montura?.montado ? efectosDe(pj).montura : null;
      // Lo que no es su acción: soltar, lo que hace su montura, y agarrar y empujar (van en vez de un ataque).
      const gratuita =
        ["soltar", "agarrar", "empujar", "levantarse"].includes(e.accion) ||
        (!!animal && (e.accion === "correr" || e.accion === "destrabarse" || e.de_la_montura));
      if (!gratuita) await gastarAccion(c, pj, e.accion.replaceAll("_", " "), e.adicional);
      const ef = { ...efectosDe(pj) };
      const clave = claveTurno(co);
      const objetivo = () => {
        const o = buscar(co, e.objetivo ?? "");
        if (!esEnemigo(o) || !enPie(o)) throw new ErrorHerramienta(`${o.nombre} no es un enemigo en pie.`);
        if (!pegados(yo, o))
          throw new ErrorHerramienta(`${o.nombre} no está al lado de ${yo.nombre} (a 5 pies).`);
        return o;
      };
      const guardar = async (texto: string) => {
        await guardarEfectos(c, pj.id, ef);
        yo.efectos = ef;
        await c.tx`insert into evento (campania_id, tipo, actor, datos) values (${c.campaniaId}, 'rasgo', ${pj.id},
          ${c.tx.json({ texto })})`;
      };
      const confiable = (competente: boolean) =>
        competente && talentoConfiable(pj as never) ? { confiable: true } : {};
      const concurso = async (p: Omit<Concurso, "tipo" | "modo"> & { modo?: Modo }) => {
        const pedido: Concurso = { tipo: "concurso", modo: "normal", ...p };
        await pedirTirada(c, pj.id, pedido);
        return {
          pendiente: true,
          tirada: textoPedido(pedido),
          nota: "Lo tira el jugador desde su panel; el resultado (y si le salió) te llega como mensaje suyo.",
        };
      };

      // La montura corre, se destraba o esquiva por él, sin gastar la acción del jinete: una de las tres por turno.
      const m = ef.montura?.montado ? ef.montura : null;
      const conMontura = !!m && (e.accion === "correr" || e.accion === "destrabarse" || e.de_la_montura);
      if (e.de_la_montura && (!m || !["correr", "destrabarse", "esquivar"].includes(e.accion)))
        throw new ErrorHerramienta(
          m ? "La montura solo puede correr, destrabarse o esquivar." : `${yo.nombre} no está montado.`,
        );
      if (conMontura) {
        const t = deEsteTurno(ef.este_turno, clave);
        if (t.montura) throw new ErrorHerramienta(`${m.nombre} ya hizo su acción en este turno.`);
        ef.este_turno = { ...t, montura: true };
      }
      const gratis = conMontura ? ` Lo hace ${m.nombre}: ${yo.nombre} conserva su acción.` : "";

      switch (e.accion) {
        case "esquivar":
          if (conMontura) {
            ef.montura = { ...m, esquiva: true };
            await guardar(`${m.nombre} de ${yo.nombre} se pone a esquivar`);
            return { efecto: `Hasta su próximo turno atacan a ${m.nombre} con desventaja.${gratis}` };
          }
          ef.esquiva = true;
          await guardar(`${yo.nombre} se pone a esquivar`);
          return {
            efecto:
              "Hasta su próximo turno lo atacan con desventaja y tiene ventaja en las salvaciones de Destreza.",
          };
        case "destrabarse":
          ef.destrabado = clave;
          await guardar(`${yo.nombre} se destraba`);
          return { efecto: `Este turno se mueve sin provocar ataques de oportunidad.${gratis}` };
        case "correr": {
          const antes: NonNullable<typeof ef.carrera> | Record<string, never> =
            ef.carrera?.turno === clave ? ef.carrera : {};
          const como = e.adicional ? "adicional" : "accion";
          if ("turno" in antes && antes[como])
            throw new ErrorHerramienta(`${yo.nombre} ya corrió así en este turno.`);
          ef.carrera = { ...antes, turno: clave, [como]: true };
          await guardar(`${yo.nombre} corre`);
          return { efecto: `Una velocidad más de movimiento este turno (+${yo.velocidad} pies).${gratis}` };
        }
        case "levantarse": {
          const pies = await pararse(c, co, yo);
          await guardar(`${yo.nombre} se levanta (${pies} pies)`);
          return { efecto: `Se paró: le costó ${pies} pies de movimiento. Conserva su acción.` };
        }
        case "usar_objeto":
          if (!e.que) throw new ErrorHerramienta("Decí qué usa y para qué, en 'que'.");
          await guardar(`${yo.nombre} usa: ${e.que}`);
          return { efecto: "Gastó su acción. Aplicá lo que haga con la herramienta que toque." };
        case "preparar":
          if (!e.que) throw new ErrorHerramienta("Decí qué prepara y ante qué, en 'que'.");
          ef.preparada = e.que;
          await guardar(`${yo.nombre} prepara: ${e.que}`);
          return {
            efecto:
              "Hasta su próximo turno. Cuando pase, usá atacar con reaccion (o lanzar_conjuro): gasta su reacción.",
          };
        case "ayudar": {
          const aliado = buscar(co, e.aliado ?? "");
          if (!aliado.personajeId || aliado === yo || !enPie(aliado))
            throw new ErrorHerramienta("Se ayuda a otro personaje en pie.");
          const contra = e.objetivo ? objetivo() : null;
          co.expiran = [
            ...co.expiran.filter((x) => !(x.tipo === "ayuda" && x.de === yo.id)),
            { tipo: "ayuda", quien: aliado.id, contra: contra?.id ?? null, de: yo.id },
          ];
          await guardarExpiran(c, co);
          await guardar(`${yo.nombre} ayuda a ${aliado.nombre}`);
          return {
            efecto: contra
              ? `${aliado.nombre} ataca a ${contra.nombre} con ventaja la próxima vez, antes del próximo turno de ${yo.nombre} (lo aplica el sistema).`
              : `${aliado.nombre} hace su próxima prueba con ventaja, antes del próximo turno de ${yo.nombre} (lo aplica el sistema).`,
          };
        }
        case "esconderse": {
          const enemigos = [...co.participantes.values()].filter(
            (x) => esEnemigo(x) && enPie(x) && puedeActuar(condicionesDe(x)),
          );
          // A oscuras, el que no ve en la oscuridad tampoco lo ve.
          const loVen = enemigos.filter((x) => ve(co, x, yo.pos));
          if (loVen.length && !e.tapado)
            throw new ErrorHerramienta(
              `Lo ven ${loVen.map((x) => x.nombre).join(", ")}: para esconderse tiene que salir de su vista (detrás de una pared, roca o árbol, o a oscuras). Si algo lo tapa que el mapa no muestra, pasá tapado.`,
            );
          const pasiva = enemigos.length
            ? Math.max(...enemigos.map((x) => 10 + (x.stats?.percepcion ?? 0)))
            : 10;
          const { nombre, bono, atributo, competente } = await bonoDe(c, pj, {
            tipo: "habilidad",
            habilidad: "sigilo",
          });
          return concurso({
            accion: "esconderse",
            ...confiable(competente),
            tapado: e.tapado,
            nombre: `${nombre} para esconderse`,
            bono,
            modo: modoPorRasgos(await sinMiedoLejano(c, pj), atributo, modoDeSigilo(pj)),
            contra: pasiva,
            contraTexto: `la Percepción pasiva de los enemigos (${pasiva})`,
          });
        }
        case "agarrar":
        case "empujar": {
          const o = objetivo();
          if (indiceTamanio(o.tamanio) > indiceTamanio(yo.tamanio) + 1)
            throw new ErrorHerramienta(
              `${o.nombre} es demasiado grande para ${yo.nombre}: a lo sumo un tamaño más.`,
            );
          if (
            e.accion === "agarrar" &&
            co.expiran.some((x) => x.tipo === "agarre" && x.de === yo.id && x.quien === o.id)
          )
            throw new ErrorHerramienta(`${yo.nombre} ya tiene agarrado a ${o.nombre}.`);
          // El monstruo elige lo mejor que tiene: Atletismo (Fuerza) o Acrobacias (Destreza).
          const s = o.stats ?? { fue: 0, des: 0 };
          const t = s.fue >= s.des ? tiradaDe(c, o, s.fue, "Atletismo") : tiradaDe(c, o, s.des, "Acrobacias");
          const { nombre, bono, atributo, competente } = await bonoDe(c, pj, {
            tipo: "habilidad",
            habilidad: "atletismo",
          });
          // Agarrar y empujar reemplazan un ataque de los de su acción.
          const cuenta = await contarGolpe(c, co, pj, { nombre: `${e.accion} a ${o.nombre}`, danio: "" });
          const accion = e.accion === "agarrar" ? "agarrar" : e.empujon;
          return concurso({
            accion,
            ...confiable(competente),
            ...(cuenta.golpe && { golpe: cuenta.golpe }),
            nombre: `${nombre} para ${accion === "agarrar" ? "agarrar" : accion === "derribar" ? "derribar" : "alejar"} a ${o.nombre}`,
            bono,
            modo: modoPorRasgos(await sinMiedoLejano(c, pj), atributo, "normal"),
            contra: t.total,
            contraTexto: t.texto,
            objetivoId: o.id,
          });
        }
        case "escapar": {
          const atrapa = loAtrapa(co, yo);
          if (atrapa && !yo.condiciones.includes("agarrado")) {
            const atributo = conQueZafa(atrapa, pj);
            const { nombre, bono } = await bonoDe(c, pj, { tipo: "atributo", atributo });
            return concurso({
              accion: "escapar",
              zona: atrapa.zona,
              nombre: `${nombre} para zafarte de ${atrapa.zona}`,
              bono,
              modo: modoPorRasgos(await sinMiedoLejano(c, pj), atributo, "normal"),
              // En los concursos el empate no alcanza; contra una CD, sí.
              contra: atrapa.cd - 1,
              contraTexto: `CD ${atrapa.cd}`,
            });
          }
          if (!yo.condiciones.includes("agarrado"))
            throw new ErrorHerramienta(`${yo.nombre} no está agarrado.`);
          const o = objetivo();
          const t = tiradaDe(c, o, o.stats?.fue ?? 0, "Atletismo");
          // Elige lo que mejor le sale: Atletismo o Acrobacias.
          const [a, b] = await Promise.all(
            (["atletismo", "acrobacias"] as const).map((h) =>
              bonoDe(c, pj, { tipo: "habilidad", habilidad: h }),
            ),
          );
          const mejor = a!.bono >= b!.bono ? a! : b!;
          return concurso({
            accion: "escapar",
            ...confiable(mejor.competente),
            nombre: `${mejor.nombre} para escapar de ${o.nombre}`,
            bono: mejor.bono,
            modo: modoPorRasgos(await sinMiedoLejano(c, pj), mejor.atributo, "normal"),
            contra: t.total,
            contraTexto: t.texto,
            objetivoId: o.id,
          });
        }
        case "soltar": {
          const suyos = co.expiran.flatMap((x) => (x.tipo === "agarre" && x.de === yo.id ? [x] : []));
          if (!suyos.length) throw new ErrorHerramienta(`${yo.nombre} no tiene a nadie agarrado.`);
          co.expiran = co.expiran.filter((x) => !suyos.includes(x as never));
          for (const x of suyos) {
            const t = co.participantes.get(x.quien);
            if (t && !co.expiran.some((y) => y.tipo === "agarre" && y.quien === t.id))
              await guardarCondiciones(
                c,
                t,
                t.condiciones.filter((k) => k !== "agarrado"),
              );
          }
          await guardarExpiran(c, co);
          await guardar(`${yo.nombre} suelta a quien tenía agarrado`);
          return { suelta: suyos.map((x) => co.participantes.get(x.quien)?.nombre) };
        }
      }
    },
  ),
  herramienta(
    "montura",
    "Un personaje jugador monta o desmonta un animal que tiene (caballo, poni, mula, mastín… en lo que lleva, o el de Encontrar corcel o Corcel fantasmal). Tiene que ser al menos un tamaño más grande que él. En combate se hace una vez en su turno y cuesta la mitad de su velocidad; montado se mueve con la velocidad del animal, y los enemigos pueden pegarle a uno o al otro (lo decide el sistema). daniar y curar: a la montura, por algo que no es un ataque (una bola de fuego, una poción).",
    z.object({
      personaje: nombrePersonaje,
      accion: z.enum(["montar", "desmontar", "daniar", "curar"]),
      animal: z.string().min(1).max(80).optional().describe("Montar: cuál, como figura en lo que lleva"),
      cantidad: z.number().int().min(1).max(200).optional().describe("Daniar o curar: cuántos PV"),
    }),
    async (c, e) => {
      const pj = await personaje(c, e.personaje);
      const co = await combateActivo(c);
      const yo = co ? yoEn(co, pj.id) : null;
      const ef = { ...efectosDe(pj) };
      const contar = (texto: string) =>
        c.tx`insert into evento (campania_id, tipo, actor, datos) values (${c.campaniaId}, 'rasgo', ${pj.id},
          ${c.tx.json({ texto })})`;
      if (e.accion === "daniar" || e.accion === "curar") {
        const m = ef.montura;
        if (!m) throw new ErrorHerramienta(`${pj.nombre} no tiene una montura con él.`);
        if (!e.cantidad) throw new ErrorHerramienta("Decí cuántos PV, en 'cantidad'.");
        if (e.accion === "curar") {
          ef.montura = { ...m, pv: Math.min(m.pvMax, m.pv + e.cantidad) };
          await guardarEfectos(c, pj.id, ef);
          return { montura: `${m.nombre}: PV ${ef.montura.pv}/${m.pvMax}` };
        }
        if (co && yo) return { montura: await golpearMontura(c, co, yo, e.cantidad, "") };
        const r = await daniarMontura(c, pj.id, ef, e.cantidad);
        return { montura: r.pv ? `${r.nombre}: PV ${r.pv}/${r.pvMax}` : `${r.nombre} cae` };
      }

      const t = co && deEsteTurno(ef.este_turno, claveTurno(co));
      if (co && yo) {
        const turno = turnoActual(co);
        if (turno.id !== yo.id)
          throw new ErrorHerramienta(`Es el turno de ${turno.nombre}: se monta y se baja en el propio.`);
        if (t!.monto) throw new ErrorHerramienta(`${pj.nombre} ya subió o bajó en este turno.`);
        if (!enPie(yo) || sinVelocidad(condicionesDe(yo)))
          throw new ErrorHerramienta(`${pj.nombre} no se puede mover: así no sube ni baja.`);
      }
      const mitad = Math.floor(pj.velocidad / 2);
      if (e.accion === "desmontar") {
        if (!ef.montura?.montado) throw new ErrorHerramienta(`${pj.nombre} no está montado.`);
        ef.montura = { ...ef.montura, montado: false };
      } else {
        if (ef.montura?.montado) throw new ErrorHerramienta(`${pj.nombre} ya está montado.`);
        if (ef.forma) throw new ErrorHerramienta(`${pj.nombre} está en forma de ${ef.forma.nombre}.`);
        if (yo?.condiciones.includes("derribado"))
          throw new ErrorHerramienta(`${pj.nombre} está derribado: primero se tiene que parar (mover).`);
        const inv = await c.tx`select o.nombre from inventario i join objeto o on o.id = i.objeto_id
          where i.personaje_id = ${pj.id}`;
        const suyos: { de?: string; m: Montura }[] = [
          ...(pj.equipo as string[]),
          ...inv.map((f) => f.nombre as string),
        ].flatMap((de) => {
          const m = reconocerMontura(de);
          return m ? [{ de, m }] : [];
        });
        for (const x of pj.conjuros as string[]) {
          const cj = buscarConjuro(nombreDeConjuro(x))?.nombre;
          if (cj === "Encontrar corcel")
            suyos.push({ m: { ...reconocerMontura("caballo de guerra")!, nombre: "Corcel" } });
          // Se desvanece con cualquier daño.
          if (cj === "Corcel fantasmal")
            suyos.push({
              m: { nombre: "Corcel fantasmal", ca: 10, pv: 1, velocidad: 100, tamanio: "grande" },
            });
        }
        const n = normalizar(e.animal ?? "");
        const tipo = e.animal ? reconocerMontura(e.animal)?.nombre : undefined;
        const elegido =
          suyos.find((x) => n && (normalizar(x.de ?? "") === n || normalizar(x.m.nombre) === n)) ??
          suyos.find((x) => n && normalizar(x.de ?? x.m.nombre).includes(n)) ??
          suyos.find((x) => tipo && x.m.nombre === tipo) ??
          (n ? undefined : suyos[0]);
        if (!elegido)
          throw new ErrorHerramienta(
            `${pj.nombre} no tiene ${e.animal ? `"${e.animal}"` : "un animal"} para montar. ` +
              (suyos.length
                ? `Tiene: ${suyos.map((x) => x.de ?? x.m.nombre).join(", ")}.`
                : "Lo puede comprar en un establo o conseguir jugando (dar_objeto)."),
          );
        if (indiceTamanio(elegido.m.tamanio) <= indiceTamanio(tamanioDeRaza(pj.raza ?? "")))
          throw new ErrorHerramienta(`${elegido.m.nombre} es muy chico para ${pj.nombre}.`);
        if (co && yo && restantes(co, yo) < mitad)
          throw new ErrorHerramienta(
            `Montar cuesta ${mitad} pies de movimiento y a ${pj.nombre} le quedan ${restantes(co, yo)}.`,
          );
        const mismo = ef.montura && ef.montura.nombre === elegido.m.nombre && ef.montura.de === elegido.de;
        ef.montura = mismo
          ? { ...ef.montura!, montado: true }
          : { ...elegido.m, pvMax: elegido.m.pv, montado: true, ...(elegido.de && { de: elegido.de }) };
      }
      if (t) ef.este_turno = { ...t, monto: true };
      await guardarEfectos(c, pj.id, ef);
      // Al subir empieza a contar el movimiento del animal; al bajar, le queda la otra mitad del suyo.
      if (yo)
        await c.tx`update participante set movido = ${e.accion === "montar" ? 0 : mitad} where id = ${yo.id}`;
      const m = ef.montura!;
      await contar(`${pj.nombre} ${e.accion === "montar" ? "monta en" : "se baja de"} ${m.nombre}`);
      return {
        personaje: pj.nombre,
        montura: `${m.nombre}: PV ${m.pv}/${m.pvMax}, CA ${m.ca}, ${m.velocidad} pies`,
        montado: m.montado,
      };
    },
  ),
];

/**
 * El jugador tiró su parte de un concurso: aplica lo que gana. En los enfrentados, el empate deja todo como
 * estaba (el que intenta no lo logra). Devuelve si le salió y cómo quedó, en palabras.
 */
export async function resolverConcurso(c: Contexto, pj: Record<string, unknown>, p: Concurso, total: number) {
  const co = await activo(c);
  const yo = yoEn(co, pj.id as string);
  if (p.accion === "esconderse") {
    const exito = total >= p.contra;
    if (exito) {
      const ef = { ...efectosDe(pj), escondido: total, tapado: !!p.tapado };
      await guardarEfectos(c, pj.id as string, ef);
    }
    return { exito, texto: exito ? "queda escondido" : "lo ven: no se puede esconder" };
  }
  if (p.zona) {
    const a = loAtrapa(co, yo);
    const exito = total > p.contra;
    if (exito && a) await sacarCondicion(c, co, yo, a.condicion);
    return { exito, texto: exito ? `se zafa de ${p.zona}` : `sigue atrapado en ${p.zona}` };
  }
  const o = co.participantes.get(p.objetivoId!);
  if (!o || !enPie(o)) throw new ErrorHerramienta("ese enemigo ya no está en pie");
  if (!pegados(yo, o)) throw new ErrorHerramienta(`${o.nombre} ya no está al lado`);
  const exito = total > p.contra;
  if (!exito) {
    const fallo = {
      agarrar: "se le escapa",
      derribar: "no lo mueve",
      alejar: "no lo mueve",
      escapar: "no se suelta",
    };
    return { exito, texto: fallo[p.accion] };
  }
  switch (p.accion) {
    case "agarrar":
      await guardarCondiciones(c, o, [...new Set([...o.condiciones, "agarrado"])]);
      co.expiran = [...co.expiran, { tipo: "agarre", quien: o.id, de: yo.id }];
      await guardarExpiran(c, co);
      return {
        exito,
        texto: `${o.nombre} queda agarrado: no se puede mover (si ${yo.nombre} se mueve, lo arrastra)`,
      };
    case "derribar":
      await guardarCondiciones(c, o, [...new Set([...o.condiciones, "derribado"])]);
      return { exito, texto: `${o.nombre} cae derribado` };
    case "alejar": {
      // Cinco pies en la dirección del empujón, si hay lugar.
      const paso = (d: number) => Math.sign(d);
      const a: Casilla = {
        x: o.pos!.x + paso(o.pos!.x - yo.pos!.x),
        y: o.pos!.y + paso(o.pos!.y - yo.pos!.y),
      };
      const { ancho, alto } = tamanio(co.mapa);
      const libre =
        a.x >= 0 &&
        a.y >= 0 &&
        a.x < ancho &&
        a.y < alto &&
        !esPared(co.mapa, a) &&
        !ocupadas(co, o).some((x) => x.x === a.x && x.y === a.y);
      if (!libre) return { exito, texto: `no hay lugar detrás de ${o.nombre}: queda donde está` };
      await moverA(c, co, o, a, 0);
      await revisarAgarres(c, co);
      return { exito, texto: `${o.nombre} retrocede a ${nombreCasilla(a)}` };
    }
    case "escapar": {
      co.expiran = co.expiran.filter((x) => !(x.tipo === "agarre" && x.quien === yo.id));
      await guardarExpiran(c, co);
      await guardarCondiciones(
        c,
        yo,
        yo.condiciones.filter((k) => k !== "agarrado"),
      );
      return { exito, texto: `se suelta de ${o.nombre}` };
    }
  }
}
