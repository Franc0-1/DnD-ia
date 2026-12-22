import "server-only";
import { z } from "zod";
import {
  cdDe,
  COSTO_ESPACIO,
  curar,
  deEsteTurno,
  dadoArtesMarciales,
  dadoInspiracionBardica,
  distanciaPies,
  espaciosDe,
  limiteFormaSalvaje,
  METAMAGIA,
  modificador,
  recursosDe,
  ELEMENTALES,
  IDS_ACTIVOS,
  tieneSubclase,
  type IdActivo,
  topeRecuperacion,
  vdDestruirMuertos,
  type IdRecurso,
  devolverEspacio,
  enClase,
  gastarEspacio,
  type Clase,
} from "@/modulos/reglas";
import {
  activo,
  anotarEnElTurno,
  gastarAccion,
  buscar,
  claveTurno,
  combateActivo,
  verTurno,
  daniar,
  enPie,
  esEnemigo,
  esMaldito,
  gastarReaccion,
  guardarExpiran,
  verFin,
  type Combate,
  type Participante,
} from "./combate";
import {
  efectosDe,
  ErrorHerramienta,
  guardarEfectos,
  guardarVida,
  herramienta,
  nombrePersonaje,
  normalizar,
  pedirTirada,
  personaje,
  quienDe,
  sinCombate,
  vidaDe,
  type Contexto,
  type Efectos,
  type Resultado,
} from "./herramienta";

import { salvaEnemigo } from "./area";
import { ESPECIALES, usarActivo, usarEspecial, type Especial } from "./rasgos-de-subclase";

const ACCIONES = [
  "furia",
  "terminar_furia",
  "segundo_aliento",
  "oleada_de_accion",
  "indomable",
  "inspiracion_bardica",
  "palabras_cortantes",
  "expulsar",
  "preservar_la_vida",
  "arma_sagrada",
  "imposicion_de_manos",
  "sentido_divino",
  "forma_salvaje",
  "terminar_forma",
  "crear_espacio",
  "convertir_espacio",
  "metamagia",
  "rafaga_de_golpes",
  "defensa_paciente",
  "paso_del_viento",
  "golpe_aturdidor",
  "recuperacion_arcana",
  "recuperacion_natural",
  "golpe_de_suerte",
  "suerte_del_oscuro",
  "cambiaformas",
] as const;
type Accion = (typeof ACCIONES)[number];

/** Lo que gasta su acción y lo que gasta la adicional (la ráfaga se cuenta aparte). */
const CON_ACCION: Accion[] = [
  "expulsar",
  "preservar_la_vida",
  "arma_sagrada",
  "imposicion_de_manos",
  "sentido_divino",
  "forma_salvaje",
  "cambiaformas",
];
const CON_ADICIONAL: Accion[] = [
  "furia",
  "segundo_aliento",
  "inspiracion_bardica",
  "terminar_forma",
  "crear_espacio",
  "convertir_espacio",
  "defensa_paciente",
  "paso_del_viento",
];

/** Lo que se usa cuando pasa algo (una tirada, un golpe), no en el turno propio. */
const FUERA_DE_TURNO: Accion[] = [
  "terminar_furia",
  "indomable",
  "palabras_cortantes",
  "golpe_aturdidor",
  "golpe_de_suerte",
  "suerte_del_oscuro",
];

/** Qué recurso gasta cada acción (las que no gastan nada, no están). */
const RECURSO: Partial<Record<Accion, IdRecurso>> = {
  furia: "furia",
  segundo_aliento: "segundo_aliento",
  oleada_de_accion: "oleada_de_accion",
  indomable: "indomable",
  inspiracion_bardica: "inspiracion_bardica",
  palabras_cortantes: "inspiracion_bardica",
  expulsar: "canalizar_divinidad",
  preservar_la_vida: "canalizar_divinidad",
  arma_sagrada: "canalizar_divinidad",
  imposicion_de_manos: "imposicion_de_manos",
  sentido_divino: "sentido_divino",
  forma_salvaje: "forma_salvaje",
  cambiaformas: "cambiaformas",
  crear_espacio: "puntos_de_hechiceria",
  metamagia: "puntos_de_hechiceria",
  rafaga_de_golpes: "ki",
  defensa_paciente: "ki",
  paso_del_viento: "ki",
  golpe_aturdidor: "ki",
  recuperacion_arcana: "recuperacion_arcana",
  recuperacion_natural: "recuperacion_natural",
  golpe_de_suerte: "golpe_de_suerte",
  suerte_del_oscuro: "suerte_del_oscuro",
};

interface DatosBestia {
  pv: number;
  ca: number;
  velocidad?: number;
  velocidad_vuelo?: number;
  velocidad_nado?: number;
  ataque: { nombre: string; bono: number; danio: string; tipo: string };
}

const esActivo = (r: string): r is IdActivo => (IDS_ACTIVOS as string[]).includes(r);
const esEspecial = (r: string): r is Especial => (ESPECIALES as readonly string[]).includes(r);

async function ponerCondicion(c: Contexto, p: Participante, condicion: string) {
  if (p.condiciones.includes(condicion)) return;
  p.condiciones = [...p.condiciones, condicion];
  await c.tx`update participante set condiciones = ${p.condiciones} where id = ${p.id}`;
}

/** El participante del combate que es este personaje. */
const yoEn = (co: Combate, id: string) => {
  const yo = [...co.participantes.values()].find((x) => x.personajeId === id);
  if (!yo) throw new ErrorHerramienta("Ese personaje no está en el combate.");
  return yo;
};

/**
 * Herramientas de los rasgos de clase. Los usos se guardan gastados en `personaje.recursos` (el máximo sale de
 * la clase y el nivel) y vuelven con el descanso que les toca; lo activo (furia, forma salvaje…) va en `efectos`.
 */
export const HERRAMIENTAS_RASGOS = [
  herramienta(
    "usar_rasgo",
    "Un personaje jugador usa un rasgo de su clase: gasta el uso y aplica lo que hace. Los dados los tira el jugador desde su panel (segundo aliento, suerte del oscuro, palabras cortantes) y los de los enemigos el sistema. " +
      "furia (bárbaro: +daño cuerpo a cuerpo y resistencia al daño físico, lo suma el sistema; terminar_furia la corta) · segundo_aliento, oleada_de_accion, indomable (guerrero) · " +
      "inspiracion_bardica (bardo: a un aliado en 'objetivo', que la suma a una tirada desde su panel) y palabras_cortantes (Colegio del Conocimiento) · " +
      "expulsar (clérigo, o paladín de la Devoción: muertos vivientes —e infernales, el paladín— a 30 pies tiran Sabiduría o huyen; el clérigo de nivel 5+ destruye a los débiles) · preservar_la_vida (clérigo de la Vida: 'reparto') · arma_sagrada (paladín de la Devoción) · " +
      "imposicion_de_manos (paladín: 'cantidad' de PV a 'objetivo', o curar_veneno) · sentido_divino · forma_salvaje (druida: 'bestia' del catálogo; terminar_forma) · " +
      "crear_espacio y convertir_espacio (hechicero, 'nivel') · metamagia (hechicero, 'metamagia'; duplicado con el 'nivel' del conjuro) · " +
      "rafaga_de_golpes, defensa_paciente, paso_del_viento, golpe_aturdidor (monje, con 'objetivo' después de pegar cuerpo a cuerpo) · " +
      "recuperacion_arcana (mago) y recuperacion_natural (druida de la Tierra) en un descanso corto, con 'niveles' · golpe_de_suerte (pícaro 20) · suerte_del_oscuro (brujo infernal). " +
      "Rasgos de subclase y dotes (el estado dice cuáles tiene cada uno en 'Puede usar'): todos gastan lo suyo, tiran las salvaciones de los enemigos y aplican lo que hacen; pasá 'objetivo' si es a uno. " +
      "Los que hacen elegir: presencia_feerica y delirio_oscuro ('condicion'), los que lo teletransportan ('casilla'), conocimiento_de_las_edades ('habilidad'), curvar_la_suerte ('resta' para restar). " +
      "portento (mago adivino: sin 'cantidad' muestra sus dados del día; con 'cantidad' y 'objetivo' hace que ese dado salga en su próxima tirada) · maniobra (Alentar, Ataque en finta, Juego de piernas evasivo, Ordenar ataque, Contraataque; las demás se las ofrece el sistema) · disciplina (monje de los Cuatro Elementos; 'cantidad' de ki si gasta más) · " +
      "companero (explorador Señor de las Bestias: 'bestia' para conseguirlo, 'cantidad' para el daño que recibe) · curar_forma (druida de la Luna, transformado: 'nivel' del espacio) · cambiaformas (mago transmutador: 'bestia') · proteger (con su reacción cuida a 'objetivo' del último golpe que recibió: estilo Protección, Fulgor protector, Amortiguar elementos, Guardián arcano). " +
      "El ataque furtivo, el castigo divino, el asesino de colosos, el golpe divino, las maniobras de golpe y las reacciones al recibir un golpe (Esquiva asombrosa, Escudo, Desviar proyectiles…) no van acá: se los ofrece al jugador el sistema.",
    z.object({
      personaje: nombrePersonaje,
      rasgo: z.enum([...ACCIONES, ...IDS_ACTIVOS, ...ESPECIALES]),
      objetivo: z
        .string()
        .min(1)
        .optional()
        .describe(
          "A quién: un personaje (inspiración bárdica, imposición de manos) o un enemigo del combate (golpe aturdidor)",
        ),
      cantidad: z
        .number()
        .int()
        .min(1)
        .max(100)
        .optional()
        .describe(
          "PV de la imposición de manos, el dado del portento, el ki de una disciplina o el daño al compañero",
        ),
      curar_veneno: z
        .boolean()
        .default(false)
        .describe("Imposición de manos: cura un veneno o enfermedad (5 PV del total)"),
      nivel: z
        .number()
        .int()
        .min(1)
        .max(9)
        .optional()
        .describe("Nivel del espacio (crear_espacio, convertir_espacio) o del conjuro (metamagia duplicado)"),
      niveles: z
        .array(z.number().int().min(1).max(5))
        .max(10)
        .optional()
        .describe("Recuperación arcana o natural: los niveles de los espacios que recupera, ej. [2, 1]"),
      bestia: z
        .string()
        .min(1)
        .max(60)
        .optional()
        .describe("Forma salvaje, cambiaformas o compañero: qué bestia del catálogo"),
      condicion: z
        .enum(["asustado", "hechizado"])
        .optional()
        .describe("Lo que deja, en los que dejan elegir"),
      casilla: z
        .string()
        .regex(/^[A-Za-z]\d{1,2}$/, "Una casilla como 'C4'")
        .optional()
        .describe("A dónde se teletransporta"),
      habilidad: z
        .string()
        .min(1)
        .max(40)
        .optional()
        .describe("Conocimiento de las edades: cuál, ej. 'arcanos'"),
      resta: z.boolean().optional().describe("Curvar la suerte: resta en vez de sumar"),
      maniobra: z.string().min(1).max(40).optional().describe("Cuál, como figura en su hoja"),
      disciplina: z.string().min(1).max(60).optional().describe("Cuál, como figura en su hoja"),
      excepto: z
        .array(z.string().min(1))
        .max(10)
        .optional()
        .describe("Enemigos a los que no quiere alcanzar"),
      metamagia: z.enum(Object.keys(METAMAGIA) as [keyof typeof METAMAGIA]).optional(),
      como: z
        .enum(["correr", "destrabarse"])
        .default("correr")
        .describe("Paso del viento: corre (más movimiento) o se destraba (sin ataques de oportunidad)"),
      reparto: z
        .array(z.object({ personaje: nombrePersonaje, pv: z.number().int().min(1).max(200) }))
        .max(8)
        .optional()
        .describe("Preservar la vida: cuántos PV le da a cada uno"),
    }),
    async (c, e) => {
      const p = await personaje(c, e.personaje);
      if (esActivo(e.rasgo)) return usarActivo(c, p, e.rasgo, e);
      if (esEspecial(e.rasgo)) return usarEspecial(c, p, e.rasgo, e);
      const q = quienDe(p);
      const en = (k: Clase) => enClase(q, k);
      const luna = /luna|moon/i.test(en("druida").subclase ?? "");
      const adicional = CON_ADICIONAL.includes(e.rasgo) || (e.rasgo === "forma_salvaje" && luna);
      const usarlo = `usar ${e.rasgo.replaceAll("_", " ")}`;
      if (adicional || CON_ACCION.includes(e.rasgo)) await gastarAccion(c, p, usarlo, adicional);
      else if (!FUERA_DE_TURNO.includes(e.rasgo)) await verTurno(c, p, usarlo);
      const ef: Efectos = { ...efectosDe(p) };
      const recursos = recursosDe(q, p.recursos);
      const gastados: Record<string, number> = { ...p.recursos };
      const id = RECURSO[e.rasgo];
      let costo = id ? 1 : 0;
      const r: Resultado = { personaje: p.nombre, rasgo: e.rasgo };
      let texto = "";
      const no: (por: string) => never = (por) => {
        throw new ErrorHerramienta(`${p.nombre} no puede usar ${e.rasgo.replaceAll("_", " ")}: ${por}.`);
      };
      const sub = (k: Clase) => en(k).srd;
      switch (e.rasgo) {
        case "furia": {
          if (ef.furia) no("ya está en furia");
          const co = await combateActivo(c);
          ef.furia = { ronda: co?.ronda ?? null };
          // Instinto salvaje: así se sacude la sorpresa.
          delete ef.sorprendido;
          // En furia no puede lanzar conjuros ni concentrarse.
          if (p.concentracion) {
            await c.tx`update personaje set concentracion = null where id = ${p.id}`;
            r.deja_de_concentrarse_en = p.concentracion;
            ef.conjuros = ef.conjuros?.filter((x) => !(x.concentracion && x.de === p.id));
          }
          r.efecto =
            "Ventaja en pruebas y salvaciones de Fuerza, resistencia a daño contundente, perforante y cortante, y suma al daño cuerpo a cuerpo (lo hace el sistema). Dura 1 minuto (10 rondas); se corta si cae inconsciente.";
          texto = `${p.nombre} entra en furia`;
          break;
        }
        case "terminar_furia":
          if (!ef.furia) no("no está en furia");
          delete ef.furia;
          texto = `A ${p.nombre} se le pasa la furia`;
          break;
        case "segundo_aliento":
          await pedirTirada(c, p.id, {
            tipo: "dado",
            motivo: "Segundo aliento",
            dados: `1d10+${en("guerrero").nivel}`,
            cura: p.id,
          });
          r.pendiente = "Lo tira el jugador desde su panel: se cura lo que sale.";
          texto = `${p.nombre} recupera el aliento`;
          break;
        case "oleada_de_accion": {
          const co = await combateActivo(c);
          if (co) ef.este_turno = { ...deEsteTurno(ef.este_turno, claveTurno(co)), oleada: true };
          r.efecto = "Tiene una acción más en este turno.";
          texto = `${p.nombre} saca fuerzas de donde no tiene: una acción más`;
          break;
        }
        case "indomable":
          r.efecto = "Repite la salvación que falló: pedísela de nuevo con pedir_tirada y vale la nueva.";
          texto = `${p.nombre} se niega a ceder`;
          break;
        case "inspiracion_bardica": {
          const o = await personaje(c, e.objetivo ?? no("falta el objetivo"));
          if (o.id === p.id && !(sub("bardo") && en("bardo").nivel >= 14))
            no("se la da a otro, no a sí mismo");
          if (efectosDe(o).inspiracion_bardica) no(`${o.nombre} ya tiene un dado de inspiración bárdica`);
          const caras = dadoInspiracionBardica(en("bardo").nivel);
          await guardarEfectos(c, o.id, {
            ...efectosDe(o),
            inspiracion_bardica: caras,
            ...(tieneSubclase(q, "bardo", "Colegio del Valor", 3) && { inspiracion_valor: true }),
          });
          r.efecto = `${o.nombre} tiene un d${caras} para sumar a una prueba, ataque o salvación: lo elige él al tirar (dura 10 minutos).`;
          texto = `${p.nombre} inspira a ${o.nombre} (d${caras})`;
          break;
        }
        case "palabras_cortantes": {
          if (!sub("bardo") || en("bardo").nivel < 3) no("es del Colegio del Conocimiento, desde el nivel 3");
          // Es su reacción: en combate, una por ronda.
          const co = await combateActivo(c);
          const yo = co && [...co.participantes.values()].find((x) => x.personajeId === p.id);
          if (yo) {
            if (yo.reaccion) no("ya usó su reacción en esta ronda");
            await gastarReaccion(c, yo);
          }
          const caras = dadoInspiracionBardica(en("bardo").nivel);
          const contra = e.objetivo ? ` contra ${e.objetivo}` : "";
          await pedirTirada(c, p.id, {
            tipo: "dado",
            motivo: `Palabras cortantes${contra}`,
            dados: `1d${caras}`,
          });
          r.pendiente = "Lo tira el jugador; lo que salga se le resta a la tirada de ese enemigo.";
          texto = `${p.nombre} se burla${contra}`;
          break;
        }
        case "expulsar": {
          // Con las dos clases, el del clérigo: es el que además destruye.
          const paladin = en("clerigo").nivel < 2;
          if (paladin && !sub("paladin"))
            no("es del clérigo o del paladín de la Devoción (Expulsar a los impíos)");
          const co = await activo(c);
          const yo = yoEn(co, p.id);
          const cd = cdDe(q, paladin ? "car" : "sab");
          const destruye = paladin ? null : vdDestruirMuertos(en("clerigo").nivel);
          const afectados = [...co.participantes.values()].filter(
            (x) =>
              esEnemigo(x) &&
              enPie(x) &&
              (paladin ? esMaldito(x) : /muerto viviente/.test(x.tipo)) &&
              (!x.pos || !yo.pos || distanciaPies(x.pos, yo.pos) <= 30),
          );
          if (!afectados.length)
            no("no hay muertos vivientes" + (paladin ? " ni infernales" : "") + " a 30 pies");
          const resultados = [];
          for (const x of afectados) {
            const s = await salvaEnemigo(c, x, "sab", cd);
            if (s.pasa) {
              resultados.push(s.texto);
            } else if (destruye !== null && x.vd <= destruye) {
              await daniar(c, co, x, x.pv, "destruido", false); // sin tipo de daño: ninguna defensa lo frena
              resultados.push(`${s.texto}, queda destruido`);
            } else {
              await ponerCondicion(c, x, "asustado");
              co.expiran = [
                ...co.expiran.filter((k) => !(k.tipo === "expulsado" && k.quien === x.id)),
                { tipo: "expulsado", quien: x.id, hasta: co.ronda + 10 },
              ];
              resultados.push(`${s.texto}, huye (1 minuto, o hasta que lo lastimen)`);
            }
          }
          await guardarExpiran(c, co);
          const fin = await verFin(c, co);
          r.salvaciones = resultados;
          if (fin) r.fin = fin;
          texto = `${p.nombre} alza su símbolo sagrado: ${resultados.join("; ")}`;
          break;
        }
        case "preservar_la_vida": {
          if (!sub("clerigo")) no("es del clérigo del Dominio de la Vida");
          if (!e.reparto?.length) no("falta el reparto: a quién y cuántos PV");
          const total = e.reparto.reduce((s, x) => s + x.pv, 0);
          const maximo = 5 * en("clerigo").nivel;
          if (total > maximo) no(`reparte hasta ${maximo} PV y pediste ${total}`);
          const curados = [];
          for (const x of e.reparto) {
            const o = await personaje(c, x.personaje);
            // No sube a nadie por encima de la mitad de su vida.
            const tope = Math.max(0, Math.floor(o.pv_tope / 2) - o.pv_actual);
            const v = curar(vidaDe(o), Math.min(x.pv, tope));
            await guardarVida(c, o.id, v);
            curados.push(`${o.nombre} +${v.pv - o.pv_actual} (${v.pv}/${v.pvMax})`);
          }
          r.curados = curados;
          texto = `${p.nombre} reparte vida: ${curados.join(", ")}`;
          break;
        }
        case "arma_sagrada": {
          if (!sub("paladin")) no("es del paladín de la Devoción");
          const co = await combateActivo(c);
          ef.arma_sagrada = { bono: Math.max(1, modificador(p.car)), ronda: co?.ronda ?? null };
          r.efecto = `+${ef.arma_sagrada.bono} a sus tiradas de ataque durante 1 minuto (lo suma el sistema); el arma da luz.`;
          texto = `El arma de ${p.nombre} brilla con luz sagrada`;
          break;
        }
        case "imposicion_de_manos": {
          const o = e.objetivo ? await personaje(c, e.objetivo) : p;
          if (e.curar_veneno) {
            costo = 5;
            const condiciones = (o.condiciones as string[]).filter((x) => x !== "envenenado");
            await c.tx`update personaje set condiciones = ${condiciones} where id = ${o.id}`;
            texto = `${p.nombre} cura el veneno de ${o.nombre}`;
          } else {
            const falta = o.pv_tope - o.pv_actual;
            if (!e.cantidad) no("falta la cantidad de PV");
            if (falta === 0) no(`${o.nombre} no está herido`);
            costo = Math.min(e.cantidad, falta);
            const v = curar(vidaDe(o), costo);
            await guardarVida(c, o.id, v);
            r.cura = `${o.nombre} +${costo} (${v.pv}/${v.pvMax})`;
            texto = `${p.nombre} impone las manos sobre ${o.nombre}: +${costo} PV`;
          }
          break;
        }
        case "sentido_divino":
          r.efecto =
            "Hasta el final de su próximo turno sabe dónde hay celestiales, infernales y muertos vivientes a 60 pies que no estén tras una cobertura total, y lugares consagrados o profanados.";
          texto = `${p.nombre} abre sus sentidos a lo divino`;
          break;
        case "cambiaformas":
        case "forma_salvaje": {
          const mago = e.rasgo === "cambiaformas";
          if (ef.forma) no(`ya está en forma de ${ef.forma.nombre}`);
          if (ef.montura?.montado) no("está montado: primero se baja (montura, desmontar)");
          const lim = mago
            ? { vd: 1, vuela: true, nada: true }
            : (limiteFormaSalvaje(en("druida").nivel, luna) ?? no("es del druida de nivel 2 o más"));
          const bestias = (
            await c.tx`select nombre, slug, vd, datos from monstruo where tipo = 'bestia' order by vd, nombre`
          )
            .map((b) => ({
              nombre: b.nombre as string,
              slug: b.slug as string,
              vd: Number(b.vd),
              datos: b.datos as DatosBestia,
            }))
            .filter(
              (b) =>
                b.vd <= lim.vd &&
                (lim.vuela || !b.datos.velocidad_vuelo) &&
                (lim.nada || !b.datos.velocidad_nado),
            );
          const n = normalizar(e.bestia ?? "");
          // La Luna, desde el nivel 10: un elemental, con dos usos.
          const elemental =
            !mago && luna && en("druida").nivel >= 10
              ? ELEMENTALES.find((x) => normalizar(x.nombre) === n)
              : undefined;
          if (elemental) {
            costo = 2;
            ef.forma = { ...elemental, pvMax: elemental.pv };
            r.forma = ef.forma;
            r.efecto =
              "Se transforma en elemental: usa sus números hasta que caiga o vuelva. No puede lanzar conjuros.";
            texto = `${p.nombre} se transforma en ${elemental.nombre}`;
            break;
          }
          const b =
            bestias.find((x) => normalizar(x.nombre) === n || x.slug === n) ??
            no(`a su nivel puede ser: ${bestias.map((x) => x.nombre).join(", ")}`);
          const d = b.datos;
          ef.forma = {
            nombre: b.nombre,
            pv: d.pv,
            pvMax: d.pv,
            ca: d.ca,
            velocidad: d.velocidad ?? 30,
            ...(d.velocidad_nado && { nado: d.velocidad_nado }),
            ataque: d.ataque,
          };
          r.forma = ef.forma;
          r.efecto = `Hasta ${mago ? "1 hora" : `${Math.floor(en("druida").nivel / 2)} horas`}. Usa los PV, la CA, la velocidad y el ataque de la bestia (atacar con ${d.ataque.nombre}: +${d.ataque.bono}, ${d.ataque.danio}); si la bestia cae, vuelve a su forma con el daño que sobra. No puede lanzar conjuros.`;
          texto = `${p.nombre} se transforma en ${b.nombre}`;
          break;
        }
        case "terminar_forma":
          if (!ef.forma) no("no está transformado");
          texto = `${p.nombre} deja la forma de ${ef.forma.nombre}`;
          delete ef.forma;
          break;
        case "crear_espacio": {
          const nivel = e.nivel ?? no("falta el nivel del espacio");
          if (!COSTO_ESPACIO[nivel]) no("crea espacios de nivel 1 a 5");
          costo = COSTO_ESPACIO[nivel]!;
          const espacios = espaciosDe(q, p.espacios_conjuro);
          const x = espacios[nivel] ?? { max: 0, usados: 0 };
          espacios[nivel] = { ...x, max: x.max + 1, extra: (x.extra ?? 0) + 1 };
          await c.tx`update personaje set espacios_conjuro = ${c.tx.json(espacios)} where id = ${p.id}`;
          r.efecto = `Un espacio de nivel ${nivel} más hasta el próximo descanso largo (${costo} puntos).`;
          texto = `${p.nombre} convierte su hechicería en un espacio de nivel ${nivel}`;
          break;
        }
        case "convertir_espacio": {
          if (en("hechicero").nivel < 2) no("es del hechicero de nivel 2 o más");
          const nivel = e.nivel ?? no("falta el nivel del espacio");
          const espacios = espaciosDe(q, p.espacios_conjuro);
          const x = espacios[nivel];
          if (!x || x.usados >= x.max) no(`no le quedan espacios de nivel ${nivel}`);
          const puntos = recursos.puntos_de_hechiceria!;
          const gana = Math.min(nivel, puntos.usados);
          if (!gana) no("ya tiene todos sus puntos de hechicería");
          gastarEspacio(x);
          await c.tx`update personaje set espacios_conjuro = ${c.tx.json(espacios)} where id = ${p.id}`;
          gastados.puntos_de_hechiceria = puntos.usados - gana;
          costo = 0;
          r.efecto = `Gasta un espacio de nivel ${nivel} y recupera ${gana} puntos de hechicería.`;
          texto = `${p.nombre} deshace un espacio de nivel ${nivel} en ${gana} puntos de hechicería`;
          break;
        }
        case "metamagia": {
          if (en("hechicero").nivel < 3) no("es del hechicero de nivel 3 o más");
          const m = e.metamagia ?? no("falta cuál metamagia");
          const elegidas = ((p.rasgos ?? []) as unknown[]).filter(
            (x): x is string => typeof x === "string" && normalizar(x).startsWith("metamagia:"),
          );
          if (elegidas.length && !elegidas.some((x) => normalizar(x).includes(m)))
            no(`no aprendió esa; tiene ${elegidas.join(", ")}`);
          costo = m === "duplicado" ? Math.max(1, e.nivel ?? 1) : METAMAGIA[m];
          r.efecto = `Conjuro ${m} (${costo} ${costo === 1 ? "punto" : "puntos"}). Lanzá el conjuro con lanzar_conjuro si gasta espacio.`;
          const co = m === "acelerado" ? await combateActivo(c) : null;
          if (co) ef.este_turno = { ...deEsteTurno(ef.este_turno, claveTurno(co)), acelerado: true };
          texto = `${p.nombre} retuerce su conjuro: conjuro ${m}`;
          break;
        }
        case "rafaga_de_golpes": {
          const co = await combateActivo(c);
          if (co) {
            await anotarEnElTurno(c, co, p, () => ({ rafaga: true }));
            ef.este_turno = efectosDe(p).este_turno;
          }
          r.efecto = `Dos golpes desarmados como acción adicional: usá atacar dos veces (1d${dadoArtesMarciales(en("monje").nivel)} + Destreza o Fuerza).`;
          texto = `${p.nombre} desata una ráfaga de golpes`;
          break;
        }
        case "defensa_paciente":
          ef.esquiva = true;
          r.efecto =
            "Esquiva hasta su próximo turno: los ataques contra él tienen desventaja (lo aplica el sistema).";
          texto = `${p.nombre} se pone a la defensiva`;
          break;
        case "paso_del_viento": {
          const co = await activo(c);
          const turno = claveTurno(co);
          if (e.como === "destrabarse") {
            ef.destrabado = turno;
            r.efecto =
              "Se destraba como acción adicional: este turno se mueve sin provocar ataques de oportunidad, y salta el doble.";
          } else {
            ef.carrera = { ...(ef.carrera?.turno === turno ? ef.carrera : {}), turno, adicional: true };
            r.efecto =
              "Corre como acción adicional: este turno tiene una velocidad más de movimiento, y salta el doble.";
          }
          texto = `${p.nombre} se mueve como el viento`;
          break;
        }
        case "golpe_aturdidor": {
          if (en("monje").nivel < 5) no("es del monje de nivel 5 o más");
          const co = await activo(c);
          const yo = yoEn(co, p.id);
          const o = buscar(co, e.objetivo ?? no("falta el objetivo"));
          if (!esEnemigo(o) || !enPie(o)) no(`${o.nombre} no es un enemigo en pie`);
          const cd = cdDe(q, "sab");
          const s = await salvaEnemigo(c, o, "con", cd);
          if (s.pasa) r.salvacion = s.texto;
          else {
            await ponerCondicion(c, o, "aturdido");
            // Hasta el final del próximo turno del monje.
            co.expiran = [
              ...co.expiran,
              { tipo: "condicion", quien: o.id, condicion: "aturdido", de: yo.id, ronda: co.ronda },
            ];
            await guardarExpiran(c, co);
            r.salvacion = `${s.texto}, queda aturdido hasta el final del próximo turno de ${p.nombre}`;
          }
          texto = `${p.nombre} golpea un punto vital de ${o.nombre}: ${r.salvacion}`;
          break;
        }
        case "recuperacion_arcana":
        case "recuperacion_natural": {
          await sinCombate(c, "recuperar espacios");
          const niveles = e.niveles?.length ? e.niveles : no("faltan los niveles de los espacios");
          const suma = niveles.reduce((s, n) => s + n, 0);
          const tope = topeRecuperacion(en(e.rasgo === "recuperacion_arcana" ? "mago" : "druida").nivel);
          if (suma > tope) no(`recupera espacios que sumen hasta ${tope} niveles y pediste ${suma}`);
          const espacios = espaciosDe(q, p.espacios_conjuro);
          for (const n of niveles) {
            const x = espacios[n];
            if (!x || x.usados === 0) no(`no tiene espacios de nivel ${n} gastados`);
            devolverEspacio(x);
          }
          await c.tx`update personaje set espacios_conjuro = ${c.tx.json(espacios)} where id = ${p.id}`;
          r.efecto = `Recupera espacios de nivel ${niveles.join(", ")}.`;
          texto = `${p.nombre} recupera espacios de conjuro (nivel ${niveles.join(", ")})`;
          break;
        }
        case "golpe_de_suerte":
          r.efecto = "Un ataque que falló pega, o una prueba de característica cuenta como un 20.";
          texto = `La suerte acompaña a ${p.nombre}`;
          break;
        case "suerte_del_oscuro":
          await pedirTirada(c, p.id, { tipo: "dado", motivo: "Suerte del oscuro", dados: "1d10" });
          r.pendiente = "Lo tira el jugador: lo que salga se suma a su prueba o salvación.";
          texto = `${p.nombre} invoca la suerte del oscuro`;
          break;
      }

      // Gasta el uso. Si no tiene ese rasgo o no le quedan, no hace nada (la transacción se deshace).
      if (id && costo > 0) {
        const rec = recursos[id];
        if (!rec) no("su clase o su nivel no lo tienen");
        if (rec.max !== null && rec.usados + costo > rec.max)
          no(
            `le quedan ${rec.max - rec.usados} de ${rec.max} (${rec.nombre}); vuelven con el descanso ${rec.recupera}`,
          );
        gastados[id] = rec.usados + costo;
        r.le_quedan = rec.max === null ? "sin límite" : `${rec.max - gastados[id]} de ${rec.max}`;
      } else if (id && !recursos[id]) no("su clase o su nivel no lo tienen");
      await c.tx`update personaje set recursos = ${c.tx.json(gastados)} where id = ${p.id}`;
      if (JSON.stringify(ef) !== JSON.stringify(efectosDe(p))) await guardarEfectos(c, p.id, ef);
      await c.tx`insert into evento (campania_id, tipo, actor, datos)
        values (${c.campaniaId}, 'rasgo', ${p.id}, ${c.tx.json({ texto })})`;
      return r;
    },
  ),
];
