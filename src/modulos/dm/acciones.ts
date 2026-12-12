import "server-only";
import { z } from "zod";
import {
  distanciaPies,
  entero,
  esPared,
  nombreCasilla,
  puedeActuar,
  reconocerClase,
  tamanio,
  type Casilla,
  type Modo,
} from "@/modulos/reglas";
import {
  activo,
  ALCANCE_CUERPO_A_CUERPO,
  buscar,
  claveTurno,
  condicionesDe,
  enPie,
  esEnemigo,
  guardarCondiciones,
  guardarExpiran,
  indiceTamanio,
  moverA,
  ocupadas,
  revisarAgarres,
  ve,
  type Combate,
  type Participante,
} from "./combate";
import {
  bonoDe,
  efectosDe,
  ErrorHerramienta,
  guardarEfectos,
  herramienta,
  modoPorRasgos,
  nombrePersonaje,
  pedirTirada,
  personaje,
  textoPedido,
  type Contexto,
  type Pedido,
} from "./herramienta";

const ACCIONES = [
  "esquivar",
  "destrabarse",
  "correr",
  "ayudar",
  "esconderse",
  "preparar",
  "agarrar",
  "empujar",
  "escapar",
  "soltar",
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
      "ayudar ('aliado': ventaja en su próximo ataque contra 'objetivo', que tiene que estar a 5 pies del que ayuda; sin objetivo, en su próxima prueba) · " +
      "esconderse (tira Sigilo contra la Percepción pasiva de los enemigos; tiene que estar fuera de su vista: si algo lo tapa que el mapa no muestra, pasá tapado) · " +
      "preparar ('que': qué hace y ante qué; cuando pase, usá atacar con reaccion) · " +
      "agarrar y empujar ('objetivo' a 5 pies, de hasta un tamaño más; tira Atletismo contra el monstruo; empujar: 'empujon' derribar o alejar) · " +
      "escapar (de quien lo agarra, en 'objetivo') · soltar (suelta a quien tenía agarrado). " +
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
      que: z.string().min(1).max(200).optional().describe("Preparar: qué hace y ante qué"),
      tapado: z
        .boolean()
        .default(false)
        .describe("Esconderse: algo lo tapa aunque el mapa no lo muestre (niebla, oscuridad, follaje denso)"),
      adicional: z
        .boolean()
        .default(false)
        .describe("Con la acción astuta del pícaro: como acción adicional"),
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
        if (reconocerClase(pj.clase) !== "picaro" || pj.nivel < 2)
          throw new ErrorHerramienta("Eso como acción adicional es la acción astuta del pícaro (nivel 2+).");
      }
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
      const concurso = async (p: Omit<Concurso, "tipo" | "modo"> & { modo?: Modo }) => {
        const pedido: Concurso = { tipo: "concurso", modo: "normal", ...p };
        await pedirTirada(c, pj.id, pedido);
        return {
          pendiente: true,
          tirada: textoPedido(pedido),
          nota: "Lo tira el jugador desde su panel; el resultado (y si le salió) te llega como mensaje suyo.",
        };
      };

      switch (e.accion) {
        case "esquivar":
          ef.esquiva = true;
          await guardar(`${yo.nombre} se pone a esquivar`);
          return {
            efecto:
              "Hasta su próximo turno lo atacan con desventaja y tiene ventaja en las salvaciones de Destreza.",
          };
        case "destrabarse":
          ef.destrabado = clave;
          await guardar(`${yo.nombre} se destraba`);
          return { efecto: "Este turno se mueve sin provocar ataques de oportunidad." };
        case "correr": {
          const antes: NonNullable<typeof ef.carrera> | Record<string, never> =
            ef.carrera?.turno === clave ? ef.carrera : {};
          const como = e.adicional ? "adicional" : "accion";
          if ("turno" in antes && antes[como])
            throw new ErrorHerramienta(`${yo.nombre} ya corrió así en este turno.`);
          ef.carrera = { ...antes, turno: clave, [como]: true };
          await guardar(`${yo.nombre} corre`);
          return { efecto: `Una velocidad más de movimiento este turno (+${yo.velocidad} pies).` };
        }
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
          if (esEnemigo(aliado) || aliado === yo || !enPie(aliado))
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
          const pasiva = Math.max(10, ...enemigos.map((x) => 10 + (x.stats?.percepcion ?? 0)));
          const { nombre, bono, atributo } = await bonoDe(c, pj, { tipo: "habilidad", habilidad: "sigilo" });
          return concurso({
            accion: "esconderse",
            nombre: `${nombre} para esconderse`,
            bono,
            modo: modoPorRasgos(pj, atributo, "normal"),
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
          const { nombre, bono, atributo } = await bonoDe(c, pj, {
            tipo: "habilidad",
            habilidad: "atletismo",
          });
          const accion = e.accion === "agarrar" ? "agarrar" : e.empujon;
          return concurso({
            accion,
            nombre: `${nombre} para ${accion === "agarrar" ? "agarrar" : accion === "derribar" ? "derribar" : "alejar"} a ${o.nombre}`,
            bono,
            modo: modoPorRasgos(pj, atributo, "normal"),
            contra: t.total,
            contraTexto: t.texto,
            objetivoId: o.id,
          });
        }
        case "escapar": {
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
            nombre: `${mejor.nombre} para escapar de ${o.nombre}`,
            bono: mejor.bono,
            modo: modoPorRasgos(pj, mejor.atributo, "normal"),
            contra: t.total,
            contraTexto: t.texto,
            objetivoId: o.id,
          });
        }
        case "soltar": {
          const suyos = co.expiran.filter((x) => x.tipo === "agarre" && x.de === yo.id);
          if (!suyos.length) throw new ErrorHerramienta(`${yo.nombre} no tiene a nadie agarrado.`);
          co.expiran = co.expiran.filter((x) => !suyos.includes(x));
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
      const ef = { ...efectosDe(pj), escondido: total };
      await guardarEfectos(c, pj.id as string, ef);
    }
    return { exito, texto: exito ? "queda escondido" : "lo ven: no se puede esconder" };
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
