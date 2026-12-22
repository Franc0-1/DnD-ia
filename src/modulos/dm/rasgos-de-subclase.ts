import "server-only";
import {
  bonoCompetencia,
  cdDe,
  darPvTemporales,
  devolverEspacio,
  distanciaPies,
  eligio,
  enClase,
  entero,
  esHabilidad,
  espaciosDe,
  gastarEspacio,
  modificador,
  nivelDelActivo,
  OLEADAS,
  RASGOS_ACTIVOS,
  superioridad,
  tieneActivo,
  tieneSubclase,
  type Condicion,
  type Efectos,
  type IdActivo,
} from "@/modulos/reglas";
import type { Conjuro } from "@/modulos/personajes";
import { casillaDe, comoDura, dejarCondicion, salvaEnemigo, type Dura } from "./area";
import {
  activo,
  buscar,
  claveTurno,
  combateActivo,
  enPie,
  esEnemigo,
  gastarAccion,
  gastarReaccion,
  gastarRecurso,
  guardarCondiciones,
  guardarEfectosDe,
  guardarExpiran,
  indiceTamanio,
  moverA,
  ocupadas,
  type Combate,
  type Participante,
} from "./combate";
import {
  efectosDe,
  ErrorHerramienta,
  guardarEfectos,
  guardarVida,
  lleva,
  normalizar,
  pedirTirada,
  personaje,
  quienDe,
  sinCombate,
  vidaDe,
  type Contexto,
  type Resultado,
} from "./herramienta";
import { proteger } from "./reacciones";

// Los rasgos de subclase y las dotes que se usan a propósito (usar_rasgo). Los de tabla salen de RASGOS_ACTIVOS; acá
// están además los que no entran en una tabla.

export const ESPECIALES = [
  "portento",
  "maniobra",
  "disciplina",
  "companero",
  "curar_forma",
  "proteger",
] as const;
export type Especial = (typeof ESPECIALES)[number];

export interface EntradaRasgo {
  objetivo?: string;
  cantidad?: number;
  nivel?: number;
  bestia?: string;
  condicion?: Condicion;
  casilla?: string;
  habilidad?: string;
  resta?: boolean;
  maniobra?: string;
  disciplina?: string;
  excepto?: string[];
}
type Fila = Record<string, unknown>;

const contar = (c: Contexto, pj: Fila, texto: string) =>
  c.tx`insert into evento (campania_id, tipo, actor, datos)
    values (${c.campaniaId}, 'rasgo', ${pj.id as string}, ${c.tx.json({ texto })})`;
const yoEn = (co: Combate, pj: Fila) => {
  const yo = [...co.participantes.values()].find((x) => x.personajeId === pj.id);
  if (!yo) throw new ErrorHerramienta("Ese personaje no está en el combate.");
  return yo;
};
const lejos = (a: Participante, b: Participante) => (a.pos && b.pos ? distanciaPies(a.pos, b.pos) : 0);

/** Usa un rasgo de RASGOS_ACTIVOS: gasta lo suyo y hace lo que dice la tabla. */
export async function usarActivo(c: Contexto, p: Fila, id: IdActivo, e: EntradaRasgo): Promise<Resultado> {
  const r = RASGOS_ACTIVOS[id];
  const q = quienDe(p);
  const nombre = p.nombre as string;
  const no = (por: string): never => {
    throw new ErrorHerramienta(`${nombre} no puede usar ${r.nombre}: ${por}.`);
  };
  if (!tieneActivo(q, id))
    no("dote" in r.de ? "no tiene esa dote" : `es de ${r.de.subclase}, desde el nivel ${r.de.nivel}`);
  if (r.enPaz) await sinCombate(c, `usar ${r.nombre}`);
  const necesitaCombate = r.salva || r.teleporta || r.contra;
  const co = necesitaCombate && (r.salva || r.contra) ? await activo(c) : await combateActivo(c);
  const yo = co && [...co.participantes.values()].find((x) => x.personajeId === p.id);

  if (r.gasta === "accion" || r.gasta === "adicional")
    await gastarAccion(c, p, `usar ${r.nombre}`, r.gasta === "adicional");
  if (r.gasta === "reaccion" && yo) await gastarReaccion(c, yo);
  if (r.usos) await gastarRecurso(c, p, id);
  if (r.costo) await gastarRecurso(c, p, r.costo.recurso, r.costo.cuanto);

  const sale: Resultado = { personaje: nombre, rasgo: id, efecto: r.texto };
  const notas: string[] = [];
  /** Los efectos de hoy (gastarAccion ya los pudo cambiar). */
  let ef: Efectos = { ...efectosDe(p) };

  if (r.salva && co && yo) {
    const s = r.salva;
    let objetivos: Participante[];
    if (s.radio) {
      const aSalvo = (e.excepto ?? []).map((n) => buscar(co, n).id);
      objetivos = [...co.participantes.values()].filter(
        (x) => esEnemigo(x) && enPie(x) && lejos(yo, x) <= s.radio! && !aSalvo.includes(x.id),
      );
    } else {
      const o = buscar(co, e.objetivo ?? no("falta el objetivo"));
      if (!esEnemigo(o) || !enPie(o)) no(`${o.nombre} no es un enemigo en pie`);
      if (lejos(yo, o) > s.alcance!) no(`${o.nombre} está a más de ${s.alcance} pies`);
      objetivos = [o];
    }
    if (s.solo) objetivos = objetivos.filter((x) => s.solo!.some((t) => normalizar(x.tipo).includes(t)));
    if (!objetivos.length)
      no(s.solo ? `no hay nadie de estos tipos a su alcance: ${s.solo.join(", ")}` : "no hay enemigos cerca");
    const condicion = s.condicion && (s.condicion.find((x) => x === e.condicion) ?? s.condicion[0]);
    const cd = cdDe(q, s.cd);
    const resultado = [];
    for (const o of objetivos) {
      const t = await salvaEnemigo(c, o, s.atributo, cd);
      resultado.push({ id: o.id, nombre: o.nombre, pasa: t.pasa });
      let queda = "";
      if (!t.pasa && condicion)
        queda = (await dejarCondicion(
          c,
          co,
          o,
          {
            condicion,
            atributo: s.atributo,
            cd,
            conjuro: null,
            ...comoDura(s.dura ?? ("minuto" satisfies Dura)),
            ...(s.solo && condicion === "hechizado" && { paz: true }),
          },
          p.id as string,
        ))
          ? `, queda ${condicion}`
          : `, es inmune`;
      notas.push(`${t.texto}${queda}`);
    }
    sale.salvaciones = notas;
    if (s.danio) {
      await pedirTirada(c, p.id as string, {
        tipo: "area",
        con: r.nombre,
        danio: s.danio.dados(nivelDelActivo(q, id)),
        tipoDanio: s.danio.tipo,
        siPasa: "mitad",
        objetivos: resultado,
        aliados: [],
        salvacion: { atributo: s.atributo, cd },
      });
      sale.pendiente = "El daño lo tira el jugador desde su panel: pedíselo y terminá ahí.";
    }
  }

  if (r.teleporta && co && yo) {
    const casilla = casillaDe(e.casilla ?? "") ?? no("falta la casilla a la que va, ej. 'D5'");
    if (!yo.pos || distanciaPies(yo.pos, casilla) > r.teleporta) no(`llega hasta ${r.teleporta} pies`);
    const fuera =
      casilla.y >= co.mapa.filas.length ||
      casilla.x >= co.mapa.filas[0]!.length ||
      co.mapa.filas[casilla.y]![casilla.x] === "#";
    if (fuera || ocupadas(co, yo).some((x) => x.x === casilla.x && x.y === casilla.y))
      no("esa casilla no está libre");
    await moverA(c, co, yo, casilla, 0);
    sale.llego_a = e.casilla;
  }

  if (r.invisible) {
    if (yo && co) {
      await guardarCondiciones(c, yo, [...new Set([...yo.condiciones, "invisible"])]);
      co.expiran = [
        ...co.expiran.filter(
          (x) => !(x.tipo === "condicion" && x.quien === yo.id && x.condicion === "invisible"),
        ),
        {
          tipo: "condicion",
          quien: yo.id,
          condicion: "invisible",
          de: yo.id,
          ronda: r.invisible === "siempre" ? Number.MAX_SAFE_INTEGER : co.ronda,
          alAtacar: true,
        },
      ];
      await guardarExpiran(c, co);
    }
  }

  if (r.proxima) {
    const { aOtro, dados, ...cambio } = r.proxima;
    const n = dados ? entero(c.rng, 1, 4) * (e.resta ? -1 : 1) : 0;
    const suma = { por: r.nombre, ...cambio, ...(dados && { bono: n }) };
    if (!aOtro) ef = { ...ef, proxima: [...(ef.proxima ?? []), suma] };
    else {
      const quien = e.objetivo ?? no("falta el objetivo");
      const o = co && [...co.participantes.values()].find((x) => normalizar(x.nombre) === normalizar(quien));
      if (o && esEnemigo(o))
        await guardarEfectosDe(c, o, { ...o.efectos, proxima: [...(o.efectos.proxima ?? []), suma] });
      else {
        const x = await personaje(c, quien);
        const suyos = efectosDe(x);
        await guardarEfectos(c, x.id, { ...suyos, proxima: [...(suyos.proxima ?? []), suma] });
      }
      sale.efecto = `La próxima tirada de d20 de ${quien} lleva ${suma.bono! < 0 ? suma.bono : `+${suma.bono}`} (lo suma el sistema).`;
    }
  }

  if (r.contra && co && yo) {
    const o = buscar(co, e.objetivo ?? no("falta el objetivo"));
    if (!esEnemigo(o) || !enPie(o)) no(`${o.nombre} no es un enemigo en pie`);
    if (lejos(yo, o) > r.contra.alcance) no(`${o.nombre} está a más de ${r.contra.alcance} pies`);
    ef = {
      ...ef,
      contra: [
        ...(ef.contra ?? []).filter((x) => x.por !== r.nombre),
        { quien: o.id, por: r.nombre, ...(r.contra.dura === "turno" && { turno: claveTurno(co) }) },
      ],
    };
    sale.efecto = `Ataca con ventaja a ${o.nombre} ${r.contra.dura === "turno" ? "en este turno" : "mientras dure la pelea"} (lo aplica el sistema).`;
  }

  switch (id) {
    case "conocimiento_de_las_edades": {
      const h = normalizar(e.habilidad ?? "").replaceAll(" ", "_");
      if (!esHabilidad(h)) no("falta la habilidad, en 'habilidad'");
      ef = { ...ef, saber: `habilidad:${h}` };
      break;
    }
    case "bendicion_del_tramposo": {
      const o = await personaje(c, e.objetivo ?? no("falta a quién, en 'objetivo'"));
      if (o.id === p.id) no("se la da a otro");
      await guardarEfectos(c, o.id, { ...efectosDe(o), sigilo: true });
      break;
    }
    case "lider_inspirador": {
      const pv = q.nivel + modificador(q.atributos.car);
      const grupo = await c.tx`select nombre from personaje where campania_id = ${c.campaniaId}
        and estado = 'consciente' order by created_at limit 6`;
      for (const x of grupo) {
        const o = await personaje(c, x.nombre);
        await guardarVida(c, o.id, darPvTemporales(vidaDe(o), Math.max(1, pv)));
      }
      sale.efecto = `${grupo.map((x) => x.nombre).join(", ")}: ${Math.max(1, pv)} PV temporales`;
      break;
    }
    case "sanador": {
      const o = await personaje(c, e.objetivo ?? no("falta a quién, en 'objetivo'"));
      if (
        !(await lleva(c, p, /utiles de sanador|kit de (?:sanador|curacion|primeros auxilios)|healer'?s kit/))
      )
        no("no lleva útiles de sanador");
      if (co && yo && lejos(yo, yoEn(co, o)) > 5) no(`${o.nombre} no está a su lado`);
      const v = vidaDe(o);
      if (v.estado === "inconsciente") {
        await guardarVida(c, o.id, { ...v, pv: 1, estado: "consciente", exitos: 0, fallos: 0 });
        sale.efecto = `${o.nombre} vuelve en sí con 1 PV`;
        break;
      }
      if (efectosDe(o).sanado) no(`${o.nombre} ya recibió esa cura: puede otra después de descansar`);
      if (v.pv >= v.pvMax) no(`${o.nombre} no está herido`);
      if (o.id === p.id) ef = { ...ef, sanado: true };
      else await guardarEfectos(c, o.id, { ...efectosDe(o), sanado: true });
      await pedirTirada(c, p.id as string, {
        tipo: "dado",
        motivo: `Sanar a ${o.nombre}`,
        dados: `1d6+${4 + o.nivel}`,
        cura: o.id,
      });
      sale.pendiente = "Lo tira el jugador desde su panel: se cura lo que sale.";
      break;
    }
  }
  if (JSON.stringify(ef) !== JSON.stringify(efectosDe(p))) await guardarEfectos(c, p.id as string, ef);
  await contar(c, p, `${nombre} usa ${r.nombre}${notas.length ? `: ${notas.join("; ")}` : ""}`);
  return sale;
}

/** Las disciplinas de los Cuatro Elementos: cuánto ki gastan y qué hacen (el conjuro, o su golpe). */
const DISCIPLINAS: Record<string, { ki: number; como: string }> = {
  "Barrido de cenizas": { ki: 2, como: "Manos ardientes: 3d6 de fuego, Destreza, la mitad" },
  "Fauces de la serpiente de fuego": {
    ki: 1,
    como: "en este turno sus golpes desarmados llegan 10 pies más y son de fuego; con 1 de ki más, +1d10 de fuego al que pega",
  },
  "Forma del río que fluye": {
    ki: 1,
    como: "mueve, da forma o congela agua a 120 pies, hasta 30 pies de lado",
  },
  "Ímpetu del vendaval": { ki: 2, como: "Ráfaga de viento: Fuerza o lo empuja 15 pies" },
  "Látigo de agua": {
    ki: 2,
    como: "3d10 contundente, Destreza, la mitad; si falla lo derriba o lo atrae 25 pies",
  },
  "Puño del aire indómito": { ki: 2, como: "3d10 contundente, Fuerza, la mitad; si falla cae a 20 pies" },
  "Puño de los cuatro truenos": { ki: 2, como: "Onda atronadora: 2d8 de trueno, Constitución, la mitad" },
  "Gong de la cumbre": { ki: 5, como: "Estallar: 3d8 de trueno, Constitución, la mitad" },
  "Presa del viento del norte": { ki: 3, como: "Inmovilizar persona: Sabiduría o queda paralizado (repite)" },
  "Cabalgar el viento": { ki: 4, como: "Volar, sobre él mismo" },
  "Llamas del fénix": {
    ki: 4,
    como: "Bola de fuego: 8d6 de fuego, Destreza, la mitad, a 20 pies del centro",
  },
  "Postura de niebla": { ki: 4, como: "Forma gaseosa, sobre él mismo" },
  "Aliento del invierno": { ki: 6, como: "Cono de frío: 8d8 de frío, Constitución, la mitad" },
  "Defensa de la montaña eterna": { ki: 5, como: "Piel pétrea, sobre él mismo" },
  "Ola de la tierra rodante": { ki: 6, como: "Muro de piedra" },
  "Río del fuego hambriento": { ki: 5, como: "Muro de fuego: 5d8 de fuego, Destreza, la mitad" },
};
/** La disciplina suya que se llama así. */
export const disciplinaDe = (p: Fila, cual: string) =>
  Object.keys(DISCIPLINAS).find(
    (x) => normalizar(x) === normalizar(cual) && eligio(p as never, "Disciplina", x),
  );

/** En combate: la usó en este turno y todavía no resolvió a quiénes alcanza. Con otra cosa, false. */
export async function usarDisciplina(c: Contexto, co: Combate, p: Fila, cual: string) {
  const suya = disciplinaDe(p, cual);
  if (!suya) return false;
  const ef = efectosDe(p);
  const t = ef.este_turno?.clave === claveTurno(co) ? ef.este_turno : null;
  const i = t?.otras?.findIndex((x) => x.que === `usar ${suya}`) ?? -1;
  if (i < 0)
    throw new ErrorHerramienta(`Primero ${p.nombre} gasta el ki: usar_rasgo disciplina con ${suya}.`);
  const nuevos = {
    ...ef,
    este_turno: { ...t!, otras: t!.otras!.with(i, { ...t!.otras![i]!, que: `resolver ${suya}` }) },
  };
  await guardarEfectos(c, p.id as string, nuevos);
  p.efectos = nuevos;
  return true;
}

/** Los rasgos que no entran en una tabla. */
export async function usarEspecial(c: Contexto, p: Fila, id: Especial, e: EntradaRasgo): Promise<Resultado> {
  const q = quienDe(p);
  const nombre = p.nombre as string;
  const no = (por: string): never => {
    throw new ErrorHerramienta(`${nombre} no puede usar ${id.replaceAll("_", " ")}: ${por}.`);
  };
  const sale: Resultado = { personaje: nombre, rasgo: id };
  let texto: string;
  switch (id) {
    case "proteger":
      texto = await proteger(c, p, e.objetivo ?? no("falta a quién protege, en 'objetivo'"));
      sale.efecto = texto;
      break;

    case "portento": {
      if (!tieneSubclase(q, "mago", "Escuela de Adivinación", 2)) no("es del mago adivino");
      const ef = { ...efectosDe(p) };
      // Los del día se tiran una vez: la primera llamada los muestra.
      if (!ef.portento || !e.cantidad) {
        ef.portento ??= tirarPortento(c, q);
        await guardarEfectos(c, p.id as string, ef);
        const suyos = ef.portento.join(" y ");
        return {
          ...sale,
          dados: ef.portento,
          sigue: suyos
            ? `Sus dados de hoy: ${suyos}. Contáselos y, cuando elija, llamá de nuevo con 'cantidad' y 'objetivo'.`
            : "Ya los usó: vuelven con el descanso largo.",
        };
      }
      const suyos = ef.portento;
      const n = e.cantidad;
      const i = suyos.indexOf(n);
      if (i < 0)
        no(suyos.length ? `sus dados son ${suyos.join(" y ")}` : "ya los usó: vuelven con el descanso largo");
      ef.portento = suyos.toSpliced(i, 1);
      const quien = e.objetivo ?? no("falta de quién es la tirada, en 'objetivo'");
      const co = await combateActivo(c);
      const o = co && [...co.participantes.values()].find((x) => normalizar(x.nombre) === normalizar(quien));
      if (o && esEnemigo(o)) await guardarEfectosDe(c, o, { ...o.efectos, dado_fijo: n });
      else {
        const x = await personaje(c, quien);
        if (x.id === p.id) ef.dado_fijo = n;
        else await guardarEfectos(c, x.id, { ...efectosDe(x), dado_fijo: n });
      }
      await guardarEfectos(c, p.id as string, ef);
      sale.efecto = `En la próxima tirada de d20 de ${quien} sale ${n} (lo aplica el sistema).`;
      texto = `${nombre} ya lo había visto: en la próxima tirada de ${quien} sale un ${n}`;
      break;
    }

    case "maniobra": {
      const dado = superioridad(q) ?? no("no tiene dados de superioridad");
      const m = e.maniobra ?? no("falta cuál, en 'maniobra'");
      if (!eligio(q, "Maniobra", m)) no(`no aprendió ${m}`);
      const co = await activo(c);
      const yo = yoEn(co, p);
      await gastarRecurso(c, p, "superioridad");
      const caras = dado.caras;
      if (m === "Alentar") {
        await gastarAccion(c, p, "alentar", true);
        const o = await personaje(c, e.objetivo ?? no("falta a quién, en 'objetivo'"));
        const pv = Math.max(1, entero(c.rng, 1, caras) + modificador(q.atributos.car));
        await guardarVida(c, o.id, darPvTemporales(vidaDe(o), pv));
        texto = `${nombre} alienta a ${o.nombre}: ${pv} PV temporales`;
      } else if (m === "Ataque en finta") {
        await gastarAccion(c, p, "hacer una finta", true);
        const o = buscar(co, e.objetivo ?? no("falta el objetivo"));
        if (!esEnemigo(o) || !enPie(o) || lejos(yo, o) > 5) no("tiene que ser un enemigo a 5 pies");
        const ef = efectosDe(p);
        await guardarEfectos(c, p.id as string, {
          ...ef,
          contra: [...(ef.contra ?? []), { quien: o.id, por: m, turno: claveTurno(co), una_vez: true }],
          dado_danio: { por: m, caras },
        });
        texto = `${nombre} le hace una finta a ${o.nombre}: su próximo ataque es con ventaja y +1d${caras}`;
      } else if (m === "Juego de piernas evasivo") {
        const n = entero(c.rng, 1, caras);
        await guardarEfectos(c, p.id as string, { ...efectosDe(p), ca_extra: n });
        texto = `${nombre} esquiva mientras se mueve: +${n} a la CA en este turno`;
      } else if (m === "Ordenar ataque") {
        await gastarAccion(c, p, "ordenar un ataque", true);
        const o = await personaje(c, e.objetivo ?? no("falta a qué aliado, en 'objetivo'"));
        if (o.id === p.id) no("se lo ordena a otro");
        await guardarEfectos(c, o.id, { ...efectosDe(o), dado_danio: { por: m, caras } });
        texto = `${nombre} le ordena atacar a ${o.nombre}`;
        sale.sigue = `Deja uno de sus ataques. Ahora ${o.nombre} ataca con su reacción: usá atacar con reaccion.`;
      } else if (m === "Contraataque") {
        await guardarEfectos(c, p.id as string, { ...efectosDe(p), dado_danio: { por: m, caras } });
        texto = `${nombre} aprovecha que le erraron`;
        sale.sigue = "Usá atacar con reaccion contra el que le erró de cerca.";
      } else
        throw new ErrorHerramienta(
          `${m} se la ofrece el sistema al jugador cuando pega (o cuando le pegan): no hace falta usar_rasgo.`,
        );
      sale.efecto = texto;
      break;
    }

    case "disciplina": {
      const cual = disciplinaDe(p, e.disciplina ?? "") ?? no("no aprendió esa disciplina, en 'disciplina'");
      const d = DISCIPLINAS[cual]!;
      // Más ki lo hace más fuerte, como un espacio más alto.
      const ki = Math.max(d.ki, e.cantidad ?? 0);
      const tope = [0, 0, 0, 0, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 6][
        Math.min(16, enClase(q, "monje").nivel - 1)
      ]!;
      if (ki > Math.max(d.ki, tope)) no(`a su nivel gasta hasta ${tope} de ki en una`);
      await gastarRecurso(c, p, "ki", ki);
      const salva = /mitad|paralizado|empuja/.test(d.como);
      // El látigo sale con la acción adicional; las fauces, al atacar.
      if (cual !== "Fauces de la serpiente de fuego")
        await gastarAccion(c, p, `usar ${cual}`, cual === "Látigo de agua");
      if (cual === "Fauces de la serpiente de fuego") {
        const co = await combateActivo(c);
        if (co) await guardarEfectos(c, p.id as string, { ...efectosDe(p), fauces: claveTurno(co) });
      }
      sale.efecto = d.como;
      if (salva)
        sale.sigue = `Usá hacer_salvar con con="${cual}"${ki > d.ki ? `; gastó ${ki - d.ki} de ki de más: subile los dados` : ""}.`;
      texto = `${nombre} usa ${cual} (${ki} de ki)`;
      break;
    }

    case "companero": {
      if (!tieneSubclase(q, "explorador", "Señor de las Bestias", 3)) no("es del Señor de las Bestias");
      const ef = { ...efectosDe(p) };
      if (e.cantidad) {
        const b = ef.companero ?? no("no tiene compañero");
        const pv = Math.max(0, b.pv - e.cantidad);
        if (pv) ef.companero = { ...b, pv };
        else delete ef.companero;
        texto = `${b.nombre}, el compañero de ${nombre}, ${pv ? `recibe ${e.cantidad} de daño (${pv}/${b.pvMax} PV)` : "muere"}`;
      } else {
        await sinCombate(c, "buscar un compañero animal");
        const bestias = (
          await c.tx`select nombre, slug, vd, datos from monstruo where tipo = 'bestia' and vd <= 0.25 order by nombre`
        ).filter((b) => indiceTamanio(b.datos.tamanio) <= indiceTamanio("mediano"));
        const n = normalizar(e.bestia ?? "");
        const b =
          bestias.find((x) => normalizar(x.nombre) === n || x.slug === n) ??
          no(`puede ser: ${bestias.map((x) => x.nombre).join(", ")}`);
        const prof = bonoCompetencia(q.nivel);
        const pv = Math.max(b.datos.pv, 4 * enClase(q, "explorador").nivel);
        ef.companero = {
          nombre: b.nombre,
          pv,
          pvMax: pv,
          ca: b.datos.ca + prof,
          velocidad: b.datos.velocidad ?? 30,
          ataque: {
            ...b.datos.ataque,
            bono: b.datos.ataque.bono + prof,
            danio: `${b.datos.ataque.danio}+${prof}`,
          },
        };
        const { ataque } = ef.companero;
        sale.efecto = `CA ${ef.companero.ca}, ${pv} PV. Ataca con la acción de ${nombre} (atacar con con="compañero"): +${ataque.bono}, ${ataque.danio} ${ataque.tipo}. Si lo lastiman, companero con 'cantidad'.`;
        texto = `${nombre} tiene un compañero animal: ${b.nombre}`;
      }
      await guardarEfectos(c, p.id as string, ef);
      break;
    }

    case "curar_forma": {
      if (!tieneSubclase(q, "druida", "Círculo de la Luna", 2)) no("es del Círculo de la Luna");
      const forma = efectosDe(p).forma ?? no("no está transformado");
      const nivel = e.nivel ?? no("falta el nivel del espacio que gasta");
      const espacios = espaciosDe(q, p.espacios_conjuro as never);
      const x = espacios[nivel];
      if (!x || x.usados >= x.max) return no(`no le quedan espacios de nivel ${nivel}`);
      await gastarAccion(c, p, "curar su forma", true);
      gastarEspacio(x);
      await c.tx`update personaje set espacios_conjuro = ${c.tx.json(espacios as never)} where id = ${p.id as string}`;
      await pedirTirada(c, p.id as string, {
        tipo: "dado",
        motivo: `Curar tu forma de ${forma.nombre}`,
        dados: `${nivel}d8`,
        cura: p.id as string,
        forma: true,
      });
      sale.pendiente = "Lo tira el jugador desde su panel.";
      texto = `${nombre} se cura con un espacio de nivel ${nivel}`;
      break;
    }
  }
  await contar(c, p, texto);
  return sale;
}

/** Los dados de Portento del día: dos d20, tres desde el nivel 14. */
export const tirarPortento = (c: Contexto, q: Parameters<typeof enClase>[0]) =>
  Array.from({ length: enClase(q, "mago").nivel >= 14 ? 3 : 2 }, () => entero(c.rng, 1, 20));

/**
 * Lo que pasa solo al lanzar un conjuro: el Guardián arcano del abjurador, la Adivinación experta, la Transposición
 * que vuelve con una conjuración y la magia salvaje. `gasta`: el espacio que gastó.
 */
export async function alLanzar(c: Contexto, p: Fila, cj: Conjuro, gasta: number | null): Promise<string[]> {
  const q = quienDe(p);
  const notas: string[] = [];
  const mago = enClase(q, "mago").nivel;
  if (gasta && cj.escuela === "abjuración" && tieneSubclase(q, "mago", "Escuela de Abjuración", 2)) {
    const ef = { ...efectosDe(await personaje(c, p.nombre as string)) };
    const max = 2 * mago + modificador(q.atributos.intel);
    const g = ef.guardian;
    ef.guardian = { max, pv: g ? Math.min(max, g.pv + 2 * gasta) : max };
    await guardarEfectos(c, p.id as string, ef);
    notas.push(`guardián arcano: ${ef.guardian.pv}/${max} PV, reciben el daño antes que él`);
  }
  if (
    gasta &&
    gasta >= 2 &&
    cj.escuela === "adivinación" &&
    tieneSubclase(q, "mago", "Escuela de Adivinación", 6)
  ) {
    const [f] = await c.tx`select espacios_conjuro from personaje where id = ${p.id as string}`;
    const espacios = espaciosDe(q, f!.espacios_conjuro);
    const n = Object.keys(espacios)
      .map(Number)
      .filter((x) => x < gasta && x <= 5 && espacios[x]!.usados > 0)
      .sort((a, b) => b - a)[0];
    if (n) {
      devolverEspacio(espacios[n]!);
      await c.tx`update personaje set espacios_conjuro = ${c.tx.json(espacios as never)} where id = ${p.id as string}`;
      notas.push(`Adivinación experta: recupera un espacio de nivel ${n}`);
    }
  }
  if (gasta && cj.escuela === "conjuración" && tieneActivo(q, "transposicion_benigna"))
    await c.tx`update personaje set recursos = recursos - 'transposicion_benigna' where id = ${p.id as string}`;
  if (gasta && tieneSubclase(q, "hechicero", "Magia salvaje") && cj.clases.includes("hechicero")) {
    // Con Mareas de caos gastada, la oleada llega sola y se la devuelve.
    const [f] = await c.tx`select recursos from personaje where id = ${p.id as string}`;
    const gastada = !!f!.recursos.mareas_del_caos;
    const d = entero(c.rng, 1, 20);
    if (gastada || d === 1) {
      await c.tx`update personaje set recursos = recursos - 'mareas_del_caos' where id = ${p.id as string}`;
      const que = OLEADAS[entero(c.rng, 1, OLEADAS.length) - 1]!;
      notas.push(`¡Oleada de magia salvaje!: ${que}. Narralo y aplicá lo que haga`);
      await contar(c, p, `¡Oleada de magia salvaje de ${p.nombre}!: ${que}`);
    }
  }
  return notas;
}
