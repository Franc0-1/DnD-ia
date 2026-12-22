import "server-only";
import { z } from "zod";
import {
  ARTESANIA_POR_DIA,
  avanzar,
  buscarObjetoMagico,
  CD_RECUPERARSE,
  costoDeVida,
  COSTO_DE_ESTUDIO,
  COSTO_DE_VIDA,
  DIAS_DE_ENTRENAMIENTO,
  DIAS_PARA_RECUPERARSE,
  enCobre,
  estaEstable,
  pagarMonedas,
  pcDeOro,
  textoMonedas,
  textoPrecio,
  textoProyecto,
  VIDA_DEL_ARTESANO,
  VIDA_DEL_OFICIO,
  type Oficio,
  type Proyecto,
  type Vida_Diaria,
} from "@/modulos/reglas";
import {
  bonoDe,
  ErrorHerramienta,
  guardarMonedas,
  herramienta,
  modoPorRasgos,
  monedasDe,
  nombrePersonaje,
  normalizar,
  objetoDeCampania,
  pedirTirada,
  ponerEnInventario,
  sinCombate,
  TIPOS_OBJETO,
  vidaDe,
} from "./herramienta";
import { dormir, pasanDias } from "./viaje";

const VIDAS = Object.keys(COSTO_DE_VIDA) as [Vida_Diaria, ...Vida_Diaria[]];
const OFICIOS = Object.keys(VIDA_DEL_OFICIO) as [Oficio, ...Oficio[]];
const GENERICAS = ["herramientas", "herramienta", "utiles", "suministros", "instrumento", "juego", "para"];

/** Las palabras que distinguen a una herramienta: "herrero", "laud". */
export const distingue = (cual: string) =>
  normalizar(cual)
    .split(/[^a-zñ]+/)
    .filter((x) => x.length > 3 && !GENERICAS.includes(x));

/** Si en su hoja figura que sabe usar esa herramienta. */
export function sabeUsar(p: { rasgos: string[]; competencias: string[] }, cual: string) {
  const palabras = distingue(cual);
  return [...p.rasgos, ...p.competencias].some((l) => palabras.some((x) => normalizar(l).includes(x)));
}

const actividad = z.object({
  personaje: nombrePersonaje,
  que_hace: z
    .enum(["fabricar", "ayudar_a_fabricar", "oficio", "recuperarse", "investigar", "entrenar", "descansar"])
    .describe(
      "fabricar: un objeto común, 5 po de su precio por día; ayudar_a_fabricar: suma sus 5 po por día al objeto de otro; oficio: trabaja y no paga su vida; recuperarse: 3 días o más, salvación contra una enfermedad, un veneno o un efecto que no lo deja curarse; investigar: 1 po por día; entrenar: 250 días a 1 po por día para aprender un idioma o una herramienta; descansar: nada en especial",
    ),
  objeto: z
    .string()
    .min(1)
    .max(80)
    .optional()
    .describe("fabricar: qué hace. Con el mismo nombre, sigue el que tenía empezado"),
  tipo_objeto: z.enum(TIPOS_OBJETO).default("equipo").describe("fabricar: qué tipo de objeto es"),
  precio_po: z
    .number()
    .min(0.01)
    .max(100000)
    .optional()
    .describe(
      "fabricar algo nuevo: su precio de lista en po. Los materiales salen la mitad y se pagan ahora",
    ),
  herramienta: z
    .string()
    .min(4)
    .max(60)
    .optional()
    .describe("fabricar y ayudar: la herramienta que usa, por ejemplo 'herramientas de herrero'"),
  sabe_usarla: z
    .boolean()
    .default(false)
    .describe("true solo si el sistema no la encontró en su hoja pero le corresponde por su historia"),
  ayuda_a: z.string().min(1).optional().describe("ayudar_a_fabricar: a qué personaje"),
  oficio: z
    .enum(OFICIOS)
    .default("comun")
    .describe(
      "oficio: comun paga vida modesta; gremio (si es miembro), cómoda; espectaculo (competente en Interpretación), rica",
    ),
  aprende: z
    .enum(["idioma", "herramienta"])
    .optional()
    .describe("entrenar: si es un idioma o una herramienta"),
  tema: z
    .string()
    .min(1)
    .max(80)
    .optional()
    .describe("entrenar: qué idioma o herramienta; investigar: qué busca; recuperarse: de qué"),
  vida: z.enum(VIDAS).optional().describe("Si vive distinto que el resto del grupo"),
});

function exigir<T>(valor: T | undefined, quien: string, campo: string): T {
  if (valor === undefined) throw new ErrorHerramienta(`Falta \`${campo}\` para ${quien}.`);
  return valor;
}

export const HERRAMIENTAS_TIEMPO = [
  herramienta(
    "tiempo_libre",
    "Pasan días o semanas en un lugar seguro, entre una aventura y otra: cada personaje hace algo y paga su vida por día (miserable 0, escuálido 1 pp, pobre 2 pp, modesto 1 po, cómodo 2 po, rico 4 po, aristocrático 10 po; incluye la comida). El sistema avanza el calendario, cobra, lleva lo que fabrican y aprenden de una vez a la otra, y todos descansan. Preguntales antes qué quiere hacer cada uno y cuántos días. El que no figure en actividades solo descansa, y también paga. Si a alguien no le alcanza, no pasa nada y te lo dice.",
    z.object({
      dias: z.number().int().min(1).max(365),
      vida: z.enum(VIDAS).default("modesto").describe("Cómo vive el grupo esos días"),
      actividades: z.array(actividad).max(12).default([]),
    }),
    async (c, e) => {
      await sinCombate(c, "pasar días de tiempo libre");
      const pjs =
        await c.tx`select * from personaje where campania_id = ${c.campaniaId} and estado <> 'muerto'
        order by created_at for update`;
      if (pjs.length === 0) throw new ErrorHerramienta("No hay personajes en la mesa.");
      const caido = pjs.find((p) => p.pv_actual === 0 && !estaEstable(vidaDe(p)));
      if (caido)
        throw new ErrorHerramienta(`${caido.nombre} está a 0 PV: primero hay que curarlo o estabilizarlo.`);

      const hace = new Map<string, z.output<typeof actividad>>();
      for (const a of e.actividades) {
        const p = pjs.find((x) => normalizar(x.nombre) === normalizar(a.personaje));
        if (!p)
          throw new ErrorHerramienta(
            `No hay ningún personaje llamado "${a.personaje}". Personajes en la mesa: ${pjs.map((x) => x.nombre).join(", ")}.`,
          );
        if (hace.has(p.id))
          throw new ErrorHerramienta(`${p.nombre} figura dos veces: una actividad por tramo.`);
        hace.set(p.id, a);
      }
      const fabrica = (nombre: string) =>
        pjs.find(
          (x) => normalizar(x.nombre) === normalizar(nombre) && hace.get(x.id)?.que_hace === "fabricar",
        );

      const resultado: Record<string, unknown>[] = [];
      const lineas: string[] = [];
      const seRecuperan: { id: string; de: string }[] = [];
      for (const p of pjs) {
        const a = hace.get(p.id);
        const que = a?.que_hace ?? "descansar";
        const r: Record<string, unknown> = { personaje: p.nombre, hace: que };
        const proyectos = [...(p.proyectos as Proyecto[])];
        let cubierto = 0;
        let cuesta = 0;
        let linea = "descansa";

        if (a && (que === "fabricar" || que === "ayudar_a_fabricar")) {
          const cual = exigir(a.herramienta, p.nombre, "herramienta");
          if (!a.sabe_usarla && !sabeUsar(p as never, cual))
            throw new ErrorHerramienta(
              `En la hoja de ${p.nombre} no figura que sepa usar "${cual}", y sin eso no puede fabricar. Puede aprenderlo entrenando; si le corresponde por su historia, pasá sabe_usarla.`,
            );
          cubierto = VIDA_DEL_ARTESANO;
        }
        if (a && que === "fabricar") {
          const objeto = exigir(a.objeto, p.nombre, "objeto");
          const magico = buscarObjetoMagico(objeto);
          // La única magia que se fabrica con herramientas comunes es la poción de curación (kit de herboristería).
          if (magico && !(magico.cura && magico.rareza === "comun"))
            throw new ErrorHerramienta(`${magico.nombre} es mágico: no se fabrica con herramientas comunes.`);
          let i = proyectos.findIndex(
            (x) => x.tipo === "artesania" && normalizar(x.que) === normalizar(objeto),
          );
          if (i < 0) {
            const total = pcDeOro(exigir(a.precio_po, p.nombre, "precio_po"));
            const materiales = Math.ceil(total / 2);
            cuesta += materiales;
            r.materiales = textoPrecio(materiales);
            i =
              proyectos.push({ tipo: "artesania", que: objeto, objeto: a.tipo_objeto, total, hecho: 0 }) - 1;
          }
          const ayudantes = [...hace.values()].filter(
            (x) => x.que_hace === "ayudar_a_fabricar" && normalizar(x.ayuda_a ?? "") === normalizar(p.nombre),
          ).length;
          const v = avanzar(proyectos[i]!, e.dias, 1 + ayudantes);
          if (v.listo) {
            const o = await objetoDeCampania(
              c.tx,
              c.campaniaId,
              objeto,
              (v.proyecto.objeto ?? "equipo") as (typeof TIPOS_OBJETO)[number],
              { precio_pc: v.proyecto.total },
            );
            await ponerEnInventario(c.tx, p.id, o.id, 1);
            proyectos.splice(i, 1);
            r.termino = `${o.nombre}, en ${v.usados} días: ya lo tiene`;
            linea = `terminó de fabricar ${o.nombre}`;
          } else {
            proyectos[i] = v.proyecto;
            r.avance = textoProyecto(v.proyecto);
            linea = textoProyecto(v.proyecto).replace(/^F/, "f");
          }
        } else if (a && que === "ayudar_a_fabricar") {
          const otro = fabrica(exigir(a.ayuda_a, p.nombre, "ayuda_a"));
          if (!otro || otro.id === p.id)
            throw new ErrorHerramienta(`${p.nombre} ayuda a "${a.ayuda_a}", que no está fabricando nada.`);
          r.ayuda_a = otro.nombre;
          r.suma_por_dia = textoPrecio(ARTESANIA_POR_DIA);
          linea = `ayuda a ${otro.nombre}`;
        } else if (a && que === "oficio") {
          const c_ = p.competencias as string[];
          if (
            a.oficio === "espectaculo" &&
            !c_.includes("habilidad:interpretacion") &&
            !c_.includes("pericia:interpretacion")
          )
            throw new ErrorHerramienta(
              `${p.nombre} no es competente en Interpretación: no puede vivir del espectáculo. Usá oficio comun.`,
            );
          cubierto = VIDA_DEL_OFICIO[a.oficio];
          linea = "trabaja de lo suyo";
        } else if (a && que === "recuperarse") {
          if (e.dias < DIAS_PARA_RECUPERARSE)
            throw new ErrorHerramienta(
              `Para recuperarse hacen falta al menos ${DIAS_PARA_RECUPERARSE} días.`,
            );
          seRecuperan.push({ id: p.id, de: a.tema ?? "lo que lo aqueja" });
          r.salvacion = `Constitución CD ${CD_RECUPERARSE}, la tira ahora: si la pasa, termina un efecto que no lo deja recuperar PV, o tiene ventaja 24 horas contra una enfermedad o un veneno (sacale la condición si corresponde)`;
          linea = `se recupera de ${a.tema ?? "lo que lo aqueja"}`;
        } else if (a && que === "investigar") {
          const tema = exigir(a.tema, p.nombre, "tema");
          cuesta += COSTO_DE_ESTUDIO * e.dias;
          r.investiga = `${tema}: contale lo que averigua según los días que le dedicó, o pedile una tirada si es difícil, y anotalo con registrar_hecho`;
          linea = `investiga ${tema}`;
        } else if (a && que === "entrenar") {
          const tema = exigir(a.tema, p.nombre, "tema");
          const tipo = exigir(a.aprende, p.nombre, "aprende");
          const rasgo = `${tipo === "idioma" ? "Idioma" : "Competencia"}: ${tema}`;
          if ((p.rasgos as string[]).some((x) => normalizar(x) === normalizar(rasgo)))
            throw new ErrorHerramienta(`${p.nombre} ya aprendió eso (${rasgo}).`);
          let i = proyectos.findIndex((x) => x.tipo === tipo && normalizar(x.que) === normalizar(tema));
          if (i < 0) i = proyectos.push({ tipo, que: tema, total: DIAS_DE_ENTRENAMIENTO, hecho: 0 }) - 1;
          const v = avanzar(proyectos[i]!, e.dias);
          cuesta += COSTO_DE_ESTUDIO * v.usados;
          if (v.listo) {
            proyectos.splice(i, 1);
            await c.tx`update personaje set rasgos = rasgos || ${c.tx.json([rasgo])} where id = ${p.id}`;
            r.termino = `aprendió: ${rasgo} (ya figura en su hoja)`;
            linea = `aprendió ${tema}`;
          } else {
            proyectos[i] = v.proyecto;
            r.avance = textoProyecto(v.proyecto);
            linea = textoProyecto(v.proyecto).replace(/^A/, "a");
          }
        }

        const vida = a?.vida ?? e.vida;
        cuesta += costoDeVida(vida, e.dias, cubierto);
        const monedas = monedasDe(p);
        if (cuesta > enCobre(monedas))
          throw new ErrorHerramienta(
            `A ${p.nombre} no le alcanza: ${e.dias} días de vida ${vida} y lo que hace cuestan ${textoPrecio(cuesta)}, y tiene ${textoMonedas(monedas)}. Puede vivir más barato, trabajar de un oficio o quedarse menos días.`,
          );
        const quedan = cuesta ? pagarMonedas(monedas, cuesta) : monedas;
        if (cuesta) await guardarMonedas(c.tx, p.id, quedan);
        await c.tx`update personaje set proyectos = ${c.tx.json(proyectos as never)} where id = ${p.id}`;
        resultado.push({ ...r, vida, pago: textoPrecio(cuesta), tiene: textoMonedas(quedan) });
        lineas.push(`${p.nombre} ${linea}${cuesta ? ` (gastó ${textoPrecio(cuesta)})` : ""}`);
      }

      const { dia } = await pasanDias(c, e.dias, { comida: "del_lugar", agua: "hay" });
      await dormir(c, e.dias);
      // Después de dormir: la salvación va sin las condiciones ni el agotamiento que ya se fueron.
      for (const { id, de } of seRecuperan) {
        const [p] = await c.tx`select * from personaje where id = ${id}`;
        const { bono } = await bonoDe(c, p!, { tipo: "salvacion", atributo: "con" });
        await pedirTirada(c, id, {
          tipo: "prueba",
          nombre: `Salvación de Constitución (recuperarse de ${de})`,
          bono,
          cd: CD_RECUPERARSE,
          modo: modoPorRasgos(p!, "con", "normal", true),
        });
      }
      await c.tx`insert into evento (campania_id, tipo, actor, datos) values (${c.campaniaId}, 'descanso', 'dm',
        ${c.tx.json({ texto: `Pasan ${e.dias} ${e.dias === 1 ? "día" : "días"} de tiempo libre. ${lineas.join(" · ")}` })})`;
      return {
        pasaron_dias: e.dias,
        dia,
        personajes: resultado,
        descansaron: "todos, como un descanso largo por noche",
      };
    },
  ),
];
