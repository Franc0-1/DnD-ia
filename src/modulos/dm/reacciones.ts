import "server-only";
import { buscarConjuro, nombreDeConjuro } from "@/modulos/personajes";
import {
  bonoCompetencia,
  cdDe,
  dadoArtesMarciales,
  darPvTemporales,
  distanciaPies,
  eligio,
  enClase,
  entero,
  espaciosDe,
  gastarEspacio,
  modificador,
  reconocerArma,
  superioridad,
  tieneDote,
  tieneSubclase,
  type Efectos,
  type GolpeRecibido,
  type IdRecurso,
} from "@/modulos/reglas";
import { salvaEnemigo } from "./area";
import {
  activo,
  ALCANCE_CUERPO_A_CUERPO,
  condicionesDe,
  daniar,
  enPie,
  gastarReaccion,
  gastarRecurso,
  guardarCondiciones,
  guardarEfectosDe,
  guardarExpiran,
  puedeReaccionar,
  quedan,
  type Combate,
  type Participante,
} from "./combate";
import {
  bonoDe,
  efectosDe,
  ErrorHerramienta,
  guardarEfectos,
  guardarVida,
  modoDeConcentracion,
  modoPorRasgos,
  normalizar,
  pedirTirada,
  personaje,
  quienDe,
  signo,
  vidaDe,
  type Contexto,
  type Extra,
  type Pedido,
} from "./herramienta";

// Las reacciones que cambian un golpe que ya pegó (Esquiva asombrosa, Escudo, Desviar proyectiles…). Los enemigos
// juegan todos seguidos, así que se ofrecen después: si el jugador la usa, el golpe se vuelve a contar y recupera lo
// que sobró. La pelea solo lo espera si ese golpe lo dejó a 0 PV.

type PedidoReaccion = Extract<Pedido, { tipo: "reaccion" }>;
type Fila = Record<string, unknown>;

const FISICO = ["contundente", "perforante", "cortante"];
const ELEMENTOS = ["acido", "frio", "fuego", "relampago", "trueno"];

const deQuien = (co: Combate, id: unknown) =>
  [...co.participantes.values()].find((x) => x.personajeId === id);

/** Hay alguien a 0 PV que todavía puede cambiar ese golpe. */
export async function hayReaccionQueEspera(c: Contexto, personajeId: string | null = null) {
  const [f] = await c.tx`select 1 from tirada where campania_id = ${c.campaniaId} and tipo = 'reaccion'
    and estado in ('pendiente', 'espera') and (datos->'golpe'->>'cayo')::boolean
    and (${personajeId}::uuid is null or personaje_id = ${personajeId}) limit 1`;
  return !!f;
}

/** El espacio más bajo que le queda para lanzar un conjuro de nivel 1. */
function espacioLibre(pj: Fila) {
  const espacios = espaciosDe(pj as never, pj.espacios_conjuro as never);
  const nivel = Object.keys(espacios)
    .map(Number)
    .sort((a, b) => a - b)
    .find((n) => espacios[n]!.usados < espacios[n]!.max);
  return nivel === undefined ? null : { espacios, nivel };
}

/** Qué puede hacer contra ese golpe, con su reacción. */
async function opcionesDe(c: Contexto, co: Combate, yo: Participante, pj: Fila, g: GolpeRecibido) {
  const p = pj as never;
  const q = quienDe(pj);
  const de = co.participantes.get(g.deId);
  const ef = efectosDe(pj);
  const r: Extra[] = [];
  const op = (id: string, texto: string, recurso?: IdRecurso) =>
    r.push({ id, texto, dados: "0", ...(recurso && { recurso }) });
  const loVe =
    !condicionesDe(yo).includes("cegado") && !de?.efectos.escondido && !de?.condiciones.includes("invisible");
  const lejos = de?.pos && yo.pos ? distanciaPies(de.pos, yo.pos) : 0;
  const elude = g.natural !== 20;
  const dex = signo(modificador(pj.des as number));

  if (
    loVe &&
    (enClase(p, "picaro").nivel >= 5 || eligio(p, "Defensa superior", "Esquiva asombrosa")) &&
    g.danio > 0
  )
    op("esquiva_asombrosa", "Esquiva asombrosa: recibís la mitad del daño");
  const monje = enClase(p, "monje").nivel;
  if (monje >= 3 && g.lejos && FISICO.includes(g.tipo)) {
    op("desviar", `Desviar proyectiles: 1d10${dex}+${monje} menos de daño`);
    if (quedan(pj, "ki")) op("devolver", "Desviarlo y, si lo frenás del todo, devolvérselo (1 ki)", "ki");
  }
  const sabeEscudo = (pj.conjuros as string[]).some(
    (x) => buscarConjuro(nombreDeConjuro(x))?.nombre === "Escudo",
  );
  if (sabeEscudo && !ef.furia && !ef.escudo && elude && g.total < g.ca + 5) {
    const libre = espacioLibre(pj);
    if (libre) op("escudo", `Escudo: +5 a la CA y no te pega (espacio de nivel ${libre.nivel})`);
  }
  const prof = bonoCompetencia(pj.nivel as number);
  if (!g.lejos && elude && g.total < g.ca + prof && tieneDote(p, "Duelista defensivo")) {
    const inv = await c.tx`select o.nombre from inventario i join objeto o on o.id = i.objeto_id
      where i.personaje_id = ${pj.id as string}`;
    if (
      [...(pj.equipo as string[]), ...inv.map((x) => x.nombre as string)].some(
        (x) => reconocerArma(x)?.atributo === "fino",
      )
    )
      op("duelista", `Duelista defensivo: +${prof} a la CA y no te pega`);
  }
  const dado = superioridad(p);
  if (!g.lejos && dado && eligio(p, "Maniobra", "Parada") && quedan(pj, "superioridad"))
    op("parada", `Parada: 1d${dado.caras}${dex} menos de daño`, "superioridad");
  // Con desventaja el dado se tira de nuevo: si ya la tenía, no cambia nada.
  if (g.modo !== "desventaja") {
    if (loVe && lejos <= 30 && quedan(pj, "fulgor_protector"))
      op("fulgor_protector", "Fulgor protector: el golpe se tira con desventaja", "fulgor_protector");
    if (quedan(pj, "guardia_entropica"))
      op(
        "guardia_entropica",
        "Guardia entrópica: el golpe se tira con desventaja; si falla, tu próximo ataque es con ventaja",
        "guardia_entropica",
      );
  }
  if (quedan(pj, "ser_ilusorio"))
    op("ser_ilusorio", "Ser ilusorio: le pegó a tu doble y no te hace nada", "ser_ilusorio");
  if (loVe && lejos <= ALCANCE_CUERPO_A_CUERPO && quedan(pj, "ira_de_la_tormenta"))
    op(
      "ira_de_la_tormenta",
      "Ira de la tormenta: 2d8 de relámpago al que te pegó (la mitad si salva)",
      "ira_de_la_tormenta",
    );
  if (tieneSubclase(p, "clerigo", "Dominio de la Naturaleza", 6) && ELEMENTOS.includes(g.tipo) && g.danio > 0)
    op("amortiguar", "Amortiguar elementos: recibís la mitad del daño");
  if (ef.inspiracion_valor && ef.inspiracion_bardica && elude && g.total < g.ca + ef.inspiracion_bardica)
    op("valor", `Inspiración del valor: sumás 1d${ef.inspiracion_bardica} a tu CA contra ese golpe`);
  if (loVe && lejos <= 30 && tieneSubclase(p, "mago", "Escuela de Encantamiento", 6))
    op(
      "encanto",
      `Encanto instintivo: si falla Sabiduría (CD ${cdDe(q, "intel")}), le pega al que tenga más cerca`,
    );
  return r;
}

/**
 * Le pegaron a un personaje: anota el golpe y, si tiene con qué reaccionar, le aparece el botón. `antes`: su fila de
 * antes del golpe; `podia`: si tenía la reacción libre. Devuelve quién puede reaccionar, para que el DM lo sepa.
 */
export async function ofrecerReaccion(
  c: Contexto,
  co: Combate,
  o: Participante,
  atacante: Participante,
  antes: Fila,
  podia: boolean,
  golpe: Omit<GolpeRecibido, "antes" | "quedo" | "cayo">,
): Promise<string | null> {
  if (o.estado === "muerto") return null;
  const pj = await personaje(c, o.nombre);
  const g: GolpeRecibido = {
    ...golpe,
    antes: {
      pv: antes.pv_actual as number,
      temp: antes.pv_temp as number,
      condiciones: antes.condiciones as string[],
      concentracion: antes.concentracion as string | null,
      ...(efectosDe(antes).furia && { furia: efectosDe(antes).furia }),
      // En memoria siguen los conjuros que la base ya sacó si perdió la concentración.
      sostiene: [...co.participantes.values()].flatMap((x) =>
        (x.efectos.conjuros ?? [])
          .filter((y) => y.concentracion && y.de === antes.id)
          .map((conjuro) => ({ quien: x.id, conjuro })),
      ),
    },
    quedo: pj.pv_actual,
    cayo: antes.estado === "consciente" && o.estado !== "consciente",
  };
  await guardarEfectosDe(c, o, { ...efectosDe(pj), golpe_recibido: g });
  // En forma salvaje el golpe lo recibió la bestia.
  if (!podia || efectosDe(antes).forma || antes.estado !== "consciente") return null;
  const opciones = await opcionesDe(c, co, o, antes, g);
  if (!opciones.length || !enPie(atacante)) return null;
  await pedirTirada({ ...c, privado: null }, pj.id, { tipo: "reaccion", golpe: g, opciones });
  return `${o.nombre} (${opciones.map((x) => x.texto.split(":")[0]).join(", ")}): ya le apareció el botón y lo resuelve el sistema`;
}

/** El mismo golpe con desventaja: vuelve a tirar (o pierde la ventaja que tenía). */
function conDesventaja(c: Contexto, g: GolpeRecibido) {
  const otro = entero(c.rng, 1, 20);
  // Con ventaja y desventaja vale el primer dado solo.
  const natural = g.modo === "ventaja" ? g.d20[0]! : Math.min(g.natural, otro);
  const total = g.total - g.natural + natural;
  const pega = natural === 20 || (natural !== 1 && total >= g.ca);
  return {
    pega,
    nuevo: !pega ? 0 : g.critico && natural !== 20 ? g.sinCritico : g.danio,
    texto: `con desventaja saca ${total} contra CA ${g.ca} (dado ${natural})`,
  };
}

/**
 * Ese golpe le hizo `nuevo` de daño y no `g.danio`: le devuelve los PV de más. Si con eso no llegaba a caer, vuelve
 * a estar como antes (en pie, en furia, concentrado).
 */
async function recontar(c: Contexto, co: Combate, nombre: string, g: GolpeRecibido, nuevo: number) {
  const pj = await personaje(c, nombre);
  const yo = deQuien(co, pj.id)!;
  const v = vidaDe(pj);
  const temp = (n: number) => Math.min(g.antes.temp, n);
  const devuelveTemp = temp(g.danio) - temp(nuevo);
  const devuelve = g.danio - temp(g.danio) - (nuevo - temp(nuevo));
  const ef = efectosDe(pj);
  // Si está a 0 PV, cuenta lo que se pasó el golpe que lo tiró (este, o uno que vino después).
  const cayo =
    v.estado === "inconsciente" ? (g.cayo ? g : ef.golpe_recibido?.cayo ? ef.golpe_recibido : null) : null;
  const pv = Math.min(
    v.pvMax,
    (cayo ? Math.min(0, cayo.antes.pv + cayo.antes.temp - cayo.danio) : v.pv) + devuelve,
  );
  const seLevanta = !!cayo && pv > 0;
  // Lo que traía el golpe que al final no le pegó: el veneno, el agarre.
  if (nuevo === 0) {
    await c.tx`update tirada set estado = 'cancelada', updated_at = now() where personaje_id = ${pj.id}
      and tipo = 'salvacion' and estado in ('pendiente', 'espera')
      and datos->>'porGolpe' = ${`${g.turno}:${g.deId}:${g.total}`}`;
    if (!g.antes.condiciones.includes("agarrado") && yo.condiciones.includes("agarrado")) {
      co.expiran = co.expiran.filter((x) => !(x.tipo === "agarre" && x.quien === yo.id && x.de === g.deId));
      await guardarExpiran(c, co);
      if (!co.expiran.some((x) => x.tipo === "agarre" && x.quien === yo.id))
        await guardarCondiciones(
          c,
          yo,
          yo.condiciones.filter((x) => x !== "agarrado"),
        );
    }
  }
  if (v.estado === "consciente" || seLevanta) {
    let vida = { ...v, pv, estado: "consciente" as const, exitos: 0, fallos: 0 };
    if (devuelveTemp > 0)
      vida = { ...vida, ...darPvTemporales(vida, vida.pvTemp + devuelveTemp) } as typeof vida;
    await guardarVida(c, pj.id, vida);
    Object.assign(yo, { pv: vida.pv, estado: vida.estado });
  }
  if (seLevanta) {
    const a = cayo.antes;
    await c.tx`update personaje set condiciones = ${a.condiciones}, concentracion = ${a.concentracion} where id = ${pj.id}`;
    yo.condiciones = a.condiciones;
    await guardarEfectosDe(c, yo, { ...ef, ...(a.furia && { furia: a.furia }) });
    // Lo que sostenía vuelve a valer.
    for (const { quien, conjuro } of a.sostiene) {
      const x = co.participantes.get(quien);
      if (x)
        await guardarEfectosDe(c, x, {
          ...x.efectos,
          conjuros: [...(x.efectos.conjuros ?? []).filter((y) => y.nombre !== conjuro.nombre), conjuro],
        });
    }
    if (a.concentracion && nuevo > 0) {
      const { bono } = await bonoDe(c, pj, { tipo: "salvacion", atributo: "con" });
      const pedido = concentracionPor(nuevo);
      await pedirTirada(c, pj.id, {
        tipo: "concentracion",
        conjuro: a.concentracion,
        bono,
        cd: pedido,
        modo: modoPorRasgos(pj, "con", modoDeConcentracion(pj), true),
      });
    }
  } else if (g.antes.concentracion) {
    // La salvación que ya le pidió ese golpe: con el daño nuevo, o ninguna.
    const [t] = await c.tx`select id from tirada where personaje_id = ${pj.id} and tipo = 'concentracion'
      and estado in ('pendiente', 'espera') and (datos->>'cd')::int = ${concentracionPor(g.danio)}
      order by created_at desc limit 1`;
    if (t && nuevo === 0)
      await c.tx`update tirada set estado = 'cancelada', updated_at = now() where id = ${t.id}`;
    else if (t)
      await c.tx`update tirada set datos = datos || ${c.tx.json({ cd: concentracionPor(nuevo) })} where id = ${t.id}`;
  }
  return { sigueCaido: v.estado !== "consciente" && !seLevanta, seLevanta, pv: Math.max(0, pv) };
}
const concentracionPor = (danio: number) => Math.max(10, Math.floor(danio / 2));

/** El jugador contesta si usa su reacción contra ese golpe, y con qué. */
export async function resolverReaccion(c: Contexto, pj: Fila, p: PedidoReaccion, elegida: Extra | undefined) {
  const co = await activo(c);
  const g = p.golpe;
  const yo = deQuien(co, pj.id);
  if (!yo) throw new ErrorHerramienta("ya no estás en la pelea");
  // Si estaba caído, el DM tiene que seguir la pelea con lo que decida.
  const esperaba = !enPie(yo) && g.cayo;
  if (!elegida) return { texto: `deja pasar el golpe de ${g.de}`, uso: false, avisa: esperaba, dados: [] };
  if (yo.reaccion && !p.pasada) throw new ErrorHerramienta("ya usaste tu reacción en esta ronda");
  yo.reaccion = true;
  if (!p.pasada) await c.tx`update participante set reaccion = true where id = ${yo.id}`;

  const de = co.participantes.get(g.deId);
  const dados: { caras: number; valor: number }[] = [];
  const dado = (caras: number) => {
    const valor = entero(c.rng, 1, caras);
    dados.push({ caras, valor });
    return valor;
  };
  if (elegida.recurso && elegida.id !== "devolver") await gastarRecurso(c, pj, elegida.recurso);
  const golpeDe = `el golpe de ${g.de}`;
  let nuevo = g.danio;
  let texto: string;
  switch (elegida.id) {
    case "esquiva_asombrosa":
    case "amortiguar":
      nuevo = Math.floor(g.danio / 2);
      texto = elegida.id === "amortiguar" ? `amortigua ${golpeDe}` : `esquiva a medias ${golpeDe}`;
      break;
    case "desviar":
    case "devolver": {
      const frena = dado(10) + modificador(pj.des as number) + enClase(pj as never, "monje").nivel;
      nuevo = Math.max(0, g.danio - frena);
      texto = `desvía ${golpeDe} (${frena} menos)`;
      if (elegida.id === "devolver" && nuevo === 0 && de && enPie(de)) {
        await gastarRecurso(c, pj, "ki");
        const natural = dado(20);
        const mod = modificador(pj.des as number);
        const total = natural + mod + bonoCompetencia(pj.nivel as number);
        if (natural === 20 || (natural !== 1 && total >= de.ca)) {
          const caras = dadoArtesMarciales(enClase(pj as never, "monje").nivel);
          const golpe = dado(caras) + (natural === 20 ? dado(caras) : 0) + mod;
          const r = await daniar(c, co, de, Math.max(0, golpe), g.tipo, natural === 20);
          texto += ` y se lo devuelve: ${total} contra CA ${de.ca}, ${r.danio} de daño${enPie(de) ? "" : `, ${de.nombre} cae`}`;
        } else texto += ` y se lo devuelve, pero falla (${total} contra CA ${de.ca})`;
      }
      break;
    }
    case "escudo": {
      const libre = espacioLibre(pj);
      if (!libre) throw new ErrorHerramienta("ya no te quedan espacios de conjuro");
      gastarEspacio(libre.espacios[libre.nivel]!);
      await c.tx`update personaje set espacios_conjuro = ${c.tx.json(libre.espacios as never)} where id = ${pj.id as string}`;
      nuevo = 0;
      texto = `levanta un Escudo: ${golpeDe} no le pega, y tiene +5 a la CA hasta su próximo turno`;
      break;
    }
    case "duelista":
      nuevo = 0;
      texto = `para ${golpeDe} con su arma`;
      break;
    case "parada": {
      const frena = dado(superioridad(pj as never)!.caras) + modificador(pj.des as number);
      nuevo = Math.max(0, g.danio - Math.max(0, frena));
      texto = `para ${golpeDe} (${frena} menos)`;
      break;
    }
    case "fulgor_protector":
    case "guardia_entropica": {
      const r = conDesventaja(c, g);
      nuevo = r.nuevo;
      texto = `${elegida.id === "fulgor_protector" ? "encandila a" : "tuerce la suerte de"} ${g.de}: ${r.texto}, ${r.pega ? "le pega igual" : "falla"}`;
      if (!r.pega && elegida.id === "guardia_entropica" && de) {
        const ef = efectosDe(await personaje(c, pj.nombre as string));
        await guardarEfectosDe(c, yo, {
          ...ef,
          contra: [...(ef.contra ?? []), { quien: de.id, por: "Guardia entrópica", una_vez: true }],
        });
      }
      break;
    }
    case "ser_ilusorio":
      nuevo = 0;
      texto = `era una ilusión: ${golpeDe} pasa de largo`;
      break;
    case "ira_de_la_tormenta": {
      if (!de || !enPie(de)) throw new ErrorHerramienta(`${g.de} ya no está en pie`);
      const s = await salvaEnemigo(c, de, "des", cdDe(quienDe(pj), "sab"));
      const total = dado(8) + dado(8);
      const r = await daniar(c, co, de, s.pasa ? Math.floor(total / 2) : total, "relampago", false);
      texto = `le devuelve la tormenta a ${g.de}: ${s.texto}, ${r.danio} de daño de relámpago${enPie(de) ? "" : ", cae"}`;
      break;
    }
    case "valor": {
      const ef = { ...efectosDe(pj) };
      const suma = dado(ef.inspiracion_bardica!);
      delete ef.inspiracion_bardica;
      delete ef.inspiracion_valor;
      await guardarEfectosDe(c, yo, ef);
      if (g.total < g.ca + suma) nuevo = 0;
      texto = `suma ${suma} a su CA: ${golpeDe} ${nuevo ? "le pega igual" : "falla"}`;
      break;
    }
    default: {
      // Encanto instintivo.
      if (!de || !enPie(de)) throw new ErrorHerramienta(`${g.de} ya no está en pie`);
      const s = await salvaEnemigo(c, de, "sab", cdDe(quienDe(pj), "intel"));
      texto = `quiere torcer ${golpeDe}: ${s.texto}`;
      if (s.pasa) break;
      const otro = [...co.participantes.values()]
        .filter((x) => x !== de && x !== yo && enPie(x) && x.pos && de.pos)
        .sort((a, b) => distanciaPies(a.pos!, de.pos!) - distanciaPies(b.pos!, de.pos!))[0];
      nuevo = 0;
      if (!otro || (!g.lejos && distanciaPies(otro.pos!, de.pos!) > ALCANCE_CUERPO_A_CUERPO))
        texto += " y no tiene a nadie más cerca: el golpe se pierde";
      else if (g.total < otro.ca) texto += ` y el golpe va a ${otro.nombre}, que lo aguanta`;
      else {
        const r = await daniar(c, co, otro, g.danio, g.tipo, g.critico);
        texto += ` y le pega a ${otro.nombre}: ${r.danio} de daño${enPie(otro) ? "" : ", cae"}`;
      }
    }
  }
  let queda: Awaited<ReturnType<typeof recontar>> | null = null;
  if (nuevo < g.danio) queda = await recontar(c, co, pj.nombre as string, g, nuevo);
  // Escudo también para los otros golpes que esperaban su respuesta; a los demás ya no puede reaccionar.
  const otras = await c.tx<{ id: string; datos: PedidoReaccion }[]>`select id, datos from tirada
    where personaje_id = ${pj.id as string} and tipo = 'reaccion' and estado in ('pendiente', 'espera') order by created_at`;
  if (elegida.id === "escudo") {
    for (const x of otras)
      if (x.datos.opciones.some((y) => y.id === "escudo"))
        queda = await recontar(c, co, pj.nombre as string, x.datos.golpe, 0);
    if (!p.pasada)
      await guardarEfectosDe(c, yo, { ...efectosDe(await personaje(c, pj.nombre as string)), escudo: true });
  }
  await c.tx`update tirada set estado = 'cancelada', updated_at = now()
    where id = any(${otras.map((x) => x.id)}::uuid[])`;
  if (nuevo > 0 && nuevo < g.danio) texto += ` · recibe ${nuevo} en vez de ${g.danio}`;
  if (queda?.seLevanta) texto += ` · no llegó a caer: queda con ${queda.pv} PV`;
  else if (queda?.sigueCaido) texto += " · pero cae igual";
  return { texto, uso: true, avisa: esperaba || !!(de && !enPie(de)), dados };
}

/** Cómo protege a otro con su reacción (usar_rasgo proteger). */
export async function proteger(c: Contexto, pj: Fila, aQuien: string): Promise<string> {
  const co = await activo(c);
  const yo = deQuien(co, pj.id);
  const victima = await personaje(c, aQuien);
  const el = deQuien(co, victima.id);
  if (!yo || !el || yo === el) throw new ErrorHerramienta("Protege a otro personaje de la pelea.");
  const g = efectosDe(victima).golpe_recibido;
  if (!g?.danio) throw new ErrorHerramienta(`A ${el.nombre} no le pegaron desde su último turno.`);
  if (!puedeReaccionar(co, yo)) throw new ErrorHerramienta(`${yo.nombre} no tiene su reacción libre.`);
  const p = pj as never;
  const lejos = yo.pos && el.pos ? distanciaPies(yo.pos, el.pos) : 0;
  const de = co.participantes.get(g.deId);
  const suEscudo = !!(pj.puesto as { escudo?: string | null } | null)?.escudo;
  let nuevo: number;
  let texto: string;
  const rasgos = ((pj.rasgos as string[] | null) ?? []).map(normalizar);
  if (
    tieneSubclase(p, "clerigo", "Dominio de la Naturaleza", 6) &&
    ELEMENTOS.includes(g.tipo) &&
    lejos <= 30
  ) {
    nuevo = Math.floor(g.danio / 2);
    texto = `amortigua el ${g.tipo} que recibe ${el.nombre}`;
  } else if (
    tieneSubclase(p, "mago", "Escuela de Abjuración", 6) &&
    (efectosDe(pj).guardian?.pv ?? 0) > 0 &&
    lejos <= 30
  ) {
    const ef = efectosDe(pj);
    const absorbe = Math.min(ef.guardian!.pv, g.danio);
    await guardarEfectos(c, pj.id as string, {
      ...ef,
      guardian: { ...ef.guardian!, pv: ef.guardian!.pv - absorbe },
    });
    yo.efectos = { ...ef, guardian: { ...ef.guardian!, pv: ef.guardian!.pv - absorbe } };
    nuevo = g.danio - absorbe;
    texto = `extiende su guardián arcano hasta ${el.nombre}: absorbe ${absorbe}`;
  } else {
    const luz =
      tieneSubclase(p, "clerigo", "Dominio de la Luz", 6) && lejos <= 30 && quedan(pj, "fulgor_protector");
    const estilo =
      suEscudo && lejos <= 5 && rasgos.some((x) => /estilo de combate: (proteccion|protection)/.test(x));
    if (!luz && !estilo)
      throw new ErrorHerramienta(
        `${yo.nombre} no tiene con qué proteger a ${el.nombre} de ese golpe (o está muy lejos).`,
      );
    if (g.modo === "desventaja") throw new ErrorHerramienta("Ese golpe ya se tiró con desventaja.");
    if (luz && !estilo) await gastarRecurso(c, pj, "fulgor_protector");
    const r = conDesventaja(c, g);
    nuevo = r.nuevo;
    texto = `se interpone por ${el.nombre}: ${de?.nombre ?? g.de} ${r.texto}, ${r.pega ? "pega igual" : "falla"}`;
  }
  await gastarReaccion(c, yo);
  if (nuevo < g.danio) {
    const q = await recontar(c, co, el.nombre, g, nuevo);
    // El mismo golpe no se descuenta dos veces.
    const [f] = await c.tx<{ efectos: Efectos }[]>`select efectos from personaje where id = ${victima.id}`;
    await guardarEfectosDe(c, el, {
      ...f!.efectos,
      golpe_recibido: { ...g, danio: nuevo, sinCritico: nuevo },
    });
    await c.tx`update tirada set estado = 'cancelada', updated_at = now() where personaje_id = ${victima.id}
      and tipo = 'reaccion' and estado in ('pendiente', 'espera') and datos->'golpe'->>'total' = ${`${g.total}`}
      and datos->'golpe'->>'deId' = ${g.deId}`;
    texto += ` · recibe ${nuevo} en vez de ${g.danio}${q.seLevanta ? `, y no llega a caer (${q.pv} PV)` : ""}`;
  }
  return `${yo.nombre} ${texto}`;
}
