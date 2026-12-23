import { conHoja, faltantesDe } from "./faltan";
import { db } from "@/modulos/db";
import {
  armaduraEn,
  armaduraRuidosa,
  ATRIBUTOS,
  bonoCompetencia,
  caDeHoy,
  combinarModos,
  sumaDeConjuros,
  condicionesEfectivas,
  enClase,
  esMediano,
  modoDePrueba,
  type ConClases,
  type Efectos,
  type Modo,
  deducirPuesto,
  esEscudo,
  piesQueQuita,
  piesSinArmadura,
  puestoAjeno,
  puestosPosibles,
  type ConEquipo,
  type Pendiente,
  type Puesto,
  entero,
  calcularFicha,
  espaciosDe,
  recursosDe,
  cargaDe,
  fuerzaParaCargar,
  lineaAgotamiento,
  lineaCriaturas,
  textoEfectos,
  esHabilidad,
  HABILIDADES,
  lineaAtaqueMagico,
  modificador,
  NOMBRE_ATRIBUTO,
  NOMBRE_HABILIDAD,
  rngDelSistema,
  tirarD20,
  type ArmaMagica,
  type Atributo,
  type EspaciosConjuro,
  type Ficha,
  type Habilidad,
  type Monedas,
  type OtraClase,
  type Proyecto,
  type Rng,
  type TiradaD20,
  xpParaNivel,
} from "@/modulos/reglas";
import { buscarConjuro } from "./conjuros";
import {
  conjurosListos,
  nombreDeConjuro,
  preparacionesDe,
  ritualesDe,
  subidaDe,
  type Preparacion,
  type Subida,
} from "./nivel";
import { QUE_HACE } from "./que-hacen";
import { ErrorImportacion } from "./pdf";
import { ataquesConLoQueSabe } from "./permitido";
import { sinRevisar } from "./revisar";
import { exigirTurno } from "./turno";

export type Tirable =
  | { tipo: "habilidad"; habilidad: Habilidad }
  | { tipo: "salvacion"; atributo: Atributo }
  | { tipo: "atributo"; atributo: Atributo };

export interface ConjuroExplicado {
  /** Como figura en la hoja: "Luz (truco)". */
  texto: string;
  /** null si no está en el catálogo. */
  datos: string | null;
  queHace: string | null;
}

/** "Nivel 1 · acción adicional · 60 pies · concentración", y qué hace. */
function explicarConjuro(texto: string): ConjuroExplicado {
  const c = buscarConjuro(nombreDeConjuro(texto));
  if (!c) return { texto, datos: null, queHace: null };
  const tiempo = /reacci/i.test(c.tiempo)
    ? "reacción"
    : c.tiempo.toLowerCase().replace(/^una? |^1 (?=acci)/, "");
  // El manual da la distancia también en casillas y metros: con los pies alcanza.
  const alcance = c.alcance.replace(/ ?[([].*$/, "").toLowerCase();
  return {
    texto,
    datos: [
      c.nivel ? `Nivel ${c.nivel}` : "Truco: no gasta espacios",
      tiempo,
      alcance,
      c.concentracion && "concentración",
      c.ritual && "ritual",
    ]
      .filter(Boolean)
      .join(" · "),
    queHace: QUE_HACE.get(c.nombre) ?? null,
  };
}

export interface Hoja {
  id: string;
  nombre: string;
  /** El id de su foto; null: el dibujo de su clase. */
  foto: string | null;
  trasfondo: string | null;
  alineamiento: string | null;
  idiomas: string[];
  historia: string | null;
  raza: string;
  clase: string;
  nivel: number;
  xp: number;
  /** XP para el próximo nivel; null en el 20. */
  xpSiguiente: number | null;
  /** Si ya le alcanza la XP: lo que trae el nivel nuevo, para guiar la subida. null si no (o si la clase no es del SRD). */
  subida: Subida | null;
  /** Lo que le corresponde elegir y todavía no eligió. */
  faltan: Pendiente[];
  /** Clérigo, druida y paladín: los conjuros que pueden preparar y los que tienen preparados, por cada clase suya. */
  prepara: Preparacion[];
  subclase: string | null;
  /** Las que sumó a `clase` (multiclase). */
  otras_clases: OtraClase[];
  /** Rasgos de clase, de raza y dotes, como texto. */
  rasgos: string[];
  pvActual: number;
  pvMax: number;
  pvTemp: number;
  /** Las que le puso el DM: envenenado, derribado… */
  condiciones: string[];
  /** Por nivel de conjuro ("1", "2"…): cuántos tiene y cuántos gastó. Vacío si no lanza conjuros. */
  espacios: EspaciosConjuro;
  /** El conjuro que está sosteniendo, si hay uno. */
  concentracion: string | null;
  /** Los rasgos de clase con usos: cuántos tiene y cuántos gastó (max null: sin límite). */
  rasgosConUsos: { nombre: string; max: number | null; usados: number; recupera: "corto" | "largo" }[];
  /** Lo activo por sus rasgos, en palabras: "en furia", "en forma de Lobo (…)". */
  efectos: string[];
  /** consciente, inconsciente o muerto. */
  estado: string;
  ca: number;
  /** Lo que lleva puesto (null: no se sabe, que lo elija) y lo que podría ponerse. */
  puesto: Puesto | null;
  armaduras: string[];
  /** Si no se sabe qué lleva puesto: lo que podría ser, según su CA. */
  puestosPosibles: Puesto[];
  escudos: string[];
  /** Lo que lleva puesto sin saber usarlo: "cota de malla y escudo". */
  puestoAjeno: string | null;
  /** Lo que no sale del Manual y quien creó la sala todavía no aprobó. */
  raros: { que: string; motivo: string }[];
  velocidad: number;
  ficha: Ficha;
  calculo: ReturnType<typeof calcularFicha>;
  ataques: string[];
  conjuros: string[];
  /** Lo mismo, explicado: qué hace cada uno, cuánto tarda y hasta dónde llega. */
  conjurosExplicados: ConjuroExplicado[];
  /** Lo que pesa todo lo que lleva (con las monedas) y lo que aguanta: 15 libras por punto de Fuerza. */
  carga: ReturnType<typeof cargaDe>;
  /** El equipo de su hoja más lo que recibió jugando. */
  lleva: string[];
  /** Los objetos mágicos que piden sintonía, y con cuáles la tiene. */
  sintonias: { id: string; nombre: string; efecto: string; sintonizado: boolean }[];
  /** Lo que está fabricando o aprendiendo en su tiempo libre. */
  proyectos: Proyecto[];
  /** Tiene inspiración para gastar en una tirada con ventaja. */
  inspiracion: boolean;
  monedas: Monedas;
  /** Pociones de curación que lleva: el jugador las toma desde la ficha. */
  pociones: { id: string; nombre: string; cantidad: number; cura: string }[];
}

/** Lo que suman sus objetos mágicos (función magia() de la base): CA, salvaciones, pruebas y mínimos de atributo. */
export type Magia = { ca?: number; salvaciones?: number; pruebas?: number } & Partial<
  Record<Atributo, number | null>
>;

/** Arma la ficha del motor de reglas desde la columna `competencias` (salvacion:, habilidad:, pericia:). */
export function fichaDesdeFila(
  nivel: number,
  atributos: Record<Atributo, number>,
  competencias: string[],
  magia: Magia = {},
  quien?: ConClases,
): Ficha {
  const con = (prefijo: string) =>
    competencias.filter((c) => c.startsWith(prefijo)).map((c) => c.slice(prefijo.length));
  return {
    nivel,
    // Un cinturón de fuerza de gigante lleva la Fuerza a 25, salvo que ya sea mayor.
    atributos: Object.fromEntries(ATRIBUTOS.map((a) => [a, Math.max(atributos[a], magia[a] ?? 0)])) as Record<
      Atributo,
      number
    >,
    bonoSalvaciones: magia.salvaciones ?? 0,
    bonoPruebas: magia.pruebas ?? 0,
    // Mente escurridiza (pícaro 15) suma Sabiduría; Alma de diamante (monje 14), todas.
    salvacionesCompetentes: ATRIBUTOS.filter(
      (a) =>
        con("salvacion:").includes(a) ||
        (quien && enClase(quien, "monje").nivel >= 14) ||
        (quien && a === "sab" && enClase(quien, "picaro").nivel >= 15),
    ),
    habilidadesCompetentes: con("habilidad:").filter(esHabilidad),
    pericias: con("pericia:").filter(esHabilidad),
    ...(quien && { aMedias: aMedias(quien) }),
  };
}

/** El bardo desde el nivel 2 suma media competencia a lo que no sabe; el campeón desde el 7, a lo físico. */
function aMedias(q: ConClases): Ficha["aMedias"] {
  const prof = bonoCompetencia(q.nivel);
  const bardo = enClase(q, "bardo").nivel >= 2 ? Math.floor(prof / 2) : 0;
  const g = enClase(q, "guerrero");
  const campeon = g.nivel >= 7 && /campe[oó]n|champion/i.test(g.subclase ?? "") ? Math.ceil(prof / 2) : 0;
  return Object.fromEntries(
    ATRIBUTOS.map((a) => [a, ["fue", "des", "con"].includes(a) ? Math.max(bardo, campeon) : bardo]),
  );
}

/**
 * El modo de una prueba o salvación del personaje (una fila de `personaje`), sobre el que se pidió: la ventaja de sus
 * efectos (la furia en Fuerza, esquivar en las salvaciones de Destreza) y la desventaja de sus condiciones, su
 * agotamiento o una armadura que no sabe usar.
 */
export function modoPorRasgos(
  p: Record<string, unknown>,
  atributo: Atributo,
  pedido: Modo,
  salvacion = false,
): Modo {
  const ef = (p.efectos ?? {}) as Efectos;
  const ventaja =
    (ef.furia && atributo === "fue") ||
    (salvacion && atributo === "des" && (ef.esquiva || sumaDeConjuros(ef).ventajaDes));
  // La bestia de la forma salvaje no lleva la armadura.
  const estorba =
    (atributo === "fue" || atributo === "des") && !ef.forma && puestoAjeno(p as never, p.puesto as Puesto);
  const porCondiciones = modoDePrueba({
    condiciones: condicionesEfectivas([
      ...((p.condiciones as string[] | null) ?? []),
      ...(p.estado === "inconsciente" ? ["inconsciente"] : []),
    ]),
    tipo: salvacion ? "salvacion" : "prueba",
    atributo,
    agotamiento: Number(p.agotamiento ?? 0),
  });
  return combinarModos(
    pedido,
    ventaja ? "ventaja" : "normal",
    porCondiciones,
    estorba ? "desventaja" : "normal",
  );
}

/** Sigilo: desventaja con una armadura que hace ruido, ventaja con la Bendición del tramposo. */
export const modoDeSigilo = (p: Record<string, unknown>): Modo => {
  const ef = (p.efectos ?? {}) as Efectos;
  return combinarModos(
    !ef.forma && armaduraRuidosa(p as never, p.puesto as Puesto) ? "desventaja" : "normal",
    ef.sigilo ? "ventaja" : "normal",
  );
};

/** Lo que sabe hoy: lo de su hoja y lo que le presta el Conocimiento de las edades. */
export const competenciasDeHoy = (p: Record<string, unknown>): string[] => {
  const { saber } = (p.efectos ?? {}) as Efectos;
  return [...(p.competencias as string[]), ...(saber ? [saber] : [])];
};

/** Qué se tira, con qué bono y de dónde sale ese bono (para explicárselo al jugador). */
export function bonoDeTirada(f: Ficha, t: Tirable) {
  const atributo = t.tipo === "habilidad" ? HABILIDADES[t.habilidad] : t.atributo;
  const mod = modificador(f.atributos[atributo]);
  const prof = bonoCompetencia(f.nivel);
  const veces =
    t.tipo === "habilidad"
      ? f.pericias?.includes(t.habilidad)
        ? 2
        : f.habilidadesCompetentes.includes(t.habilidad)
          ? 1
          : 0
      : t.tipo === "salvacion" && f.salvacionesCompetentes.includes(t.atributo)
        ? 1
        : 0;
  const signo = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
  const partes = [`${NOMBRE_ATRIBUTO[atributo]} ${signo(mod)}`];
  if (veces === 1) partes.push(`competencia +${prof}`);
  if (veces === 2) partes.push(`pericia +${2 * prof}`);
  const medio = veces || t.tipo === "salvacion" ? 0 : (f.aMedias?.[atributo] ?? 0);
  if (medio) partes.push(`media competencia +${medio}`);
  const magia = (t.tipo === "salvacion" ? f.bonoSalvaciones : f.bonoPruebas) ?? 0;
  if (magia) partes.push(`objetos mágicos ${signo(magia)}`);
  const nombre =
    t.tipo === "habilidad"
      ? NOMBRE_HABILIDAD[t.habilidad]
      : t.tipo === "salvacion"
        ? `Salvación de ${NOMBRE_ATRIBUTO[t.atributo]}`
        : NOMBRE_ATRIBUTO[t.atributo];
  return {
    nombre,
    atributo,
    bono: mod + veces * prof + medio + magia,
    desglose: partes.join(" + "),
    /** Si sabe hacerlo, y la media competencia que ya tiene sumada. */
    competente: veces > 0,
    medio,
  };
}

async function filaPersonaje(perfilId: string, codigoSala: string) {
  const [p] = await db()`select p.*, c.id as campania_id,
      array(select o.nombre || case when i.cantidad > 1 then ' (x' || i.cantidad || ')' else '' end
          || coalesce(': ' || case when (o.datos->>'sintonia')::boolean and not i.sintonizado then 'sin sintonizar, no hace nada; ' else '' end
            || (o.datos->>'efecto'), '')
        from inventario i join objeto o on o.id = i.objeto_id where i.personaje_id = p.id order by o.nombre) as objetos,
      magia(p.id) as magia,
      coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'nombre', o.nombre, 'efecto', o.datos->>'efecto',
          'sintonizado', i.sintonizado) order by o.nombre)
        from inventario i join objeto o on o.id = i.objeto_id
        where i.personaje_id = p.id and (o.datos->>'sintonia')::boolean), '[]') as sintonias,
      coalesce((select jsonb_agg(jsonb_build_object('nombre', o.nombre, 'cantidad', i.cantidad))
        from inventario i join objeto o on o.id = i.objeto_id where i.personaje_id = p.id), '[]') as objetos_carga,
      coalesce((select jsonb_agg(jsonb_build_object('nombre', o.nombre, 'arma', o.datos->'bonos'->'arma') order by o.nombre)
        from inventario i join objeto o on o.id = i.objeto_id
        where i.personaje_id = p.id and o.datos->'bonos' ? 'arma'), '[]') as armas_magicas,
      coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'nombre', o.nombre, 'cantidad', i.cantidad,
          'cura', o.datos->>'cura') order by o.nombre)
        from inventario i join objeto o on o.id = i.objeto_id
        where i.personaje_id = p.id and o.datos ? 'cura'), '[]') as pociones
    from personaje p
    join campania c on c.id = p.campania_id
    where c.codigo_sala = ${codigoSala} and c.deleted_at is null
      and p.perfil_id = ${perfilId} and p.estado <> 'muerto'`;
  return p;
}

/** La hoja del jugador en esa sala, o null si todavía no tiene personaje. */
export async function verHoja(perfilId: string, codigoSala: string): Promise<Hoja | null> {
  const p = await filaPersonaje(perfilId, codigoSala);
  if (!p) return null;
  const atributos = Object.fromEntries(ATRIBUTOS.map((a) => [a, p[a]])) as Record<Atributo, number>;
  const ficha = fichaDesdeFila(p.nivel, atributos, p.competencias, p.magia, p as never);
  const quien = { ...(p as unknown as ConEquipo), atributos: ficha.atributos, rasgos: p.rasgos ?? [] };
  const cosas: string[] = [...p.equipo, ...p.objetos_carga.map((o: { nombre: string }) => o.nombre)];
  const puesto: Puesto | null = p.puesto ?? deducirPuesto(quien, cosas, p.ca);
  return {
    id: p.id,
    nombre: p.nombre,
    foto: p.foto,
    trasfondo: p.trasfondo,
    alineamiento: p.alineamiento,
    idiomas: p.idiomas,
    historia: p.historia,
    raza: p.raza,
    clase: p.clase,
    nivel: p.nivel,
    xp: p.xp,
    xpSiguiente: p.nivel < 20 ? xpParaNivel(p.nivel + 1) : null,
    subida: subidaDe({
      clase: p.clase,
      nivel: p.nivel,
      xp: p.xp,
      subclase: p.subclase,
      otras_clases: p.otras_clases,
      atributos,
      conjuros: p.conjuros,
      competencias: p.competencias,
      rasgos: p.rasgos,
    }),
    faltan: faltantesDe(conHoja({ ...p, puesto })),
    prepara: preparacionesDe({
      clase: p.clase,
      subclase: p.subclase,
      nivel: p.nivel,
      otras_clases: p.otras_clases,
      atributos,
      conjuros: p.conjuros,
      rasgos: p.rasgos,
      preparados: p.preparados,
    }),
    subclase: p.subclase,
    otras_clases: p.otras_clases,
    rasgos: p.rasgos ?? [],
    pvActual: p.pv_actual,
    // Con agotamiento 4 o más, el máximo que vale es la mitad.
    pvMax: p.pv_tope,
    pvTemp: p.pv_temp,
    condiciones: p.condiciones,
    espacios: espaciosDe(p as never, p.espacios_conjuro),
    concentracion: p.concentracion,
    rasgosConUsos: Object.values(
      recursosDe(
        {
          clase: p.clase,
          subclase: p.subclase,
          nivel: p.nivel,
          otras_clases: p.otras_clases,
          rasgos: p.rasgos,
          atributos,
        },
        p.recursos,
      ),
    ).map((r) => ({ nombre: r!.nombre, max: r!.max, usados: r!.usados, recupera: r!.recupera })),
    efectos: [...textoEfectos(p.efectos), ...lineaCriaturas(p), ...lineaAgotamiento(p.agotamiento)],
    estado: p.estado,
    ca: caDeHoy(p.ca + p.magia.ca, p.efectos, {
      modDes: modificador(p.des),
      puesto,
      magia: p.magia.ca,
    }),
    puesto,
    armaduras: cosas.filter((x) => armaduraEn(x)),
    escudos: cosas.filter(esEscudo),
    puestosPosibles: puesto ? [] : puestosPosibles(quien, p.ca),
    puestoAjeno: puestoAjeno(quien, puesto),
    raros: sinRevisar(p).map(({ que, motivo }) => ({ que, motivo })),
    velocidad:
      p.velocidad - piesQueQuita(p.raza, ficha.atributos.fue, puesto) - piesSinArmadura(p as never, puesto),
    ficha,
    calculo: calcularFicha(ficha),
    ataques: [
      ...ataquesConLoQueSabe(p.ataques, quien),
      ...p.armas_magicas.map((a: { nombre: string; arma: ArmaMagica }) =>
        lineaAtaqueMagico(a.nombre, a.arma, ficha, quien),
      ),
    ],
    conjuros: conjurosListos(p as never),
    conjurosExplicados: [
      ...conjurosListos(p as never).map(explicarConjuro),
      ...ritualesDe(p as never)
        .map(explicarConjuro)
        .map((c) => ({
          ...c,
          datos: `${c.datos} · solo como ritual: tarda 10 minutos más y no gasta espacio`,
        })),
    ],
    lleva: [...p.equipo, ...p.objetos],
    sintonias: p.sintonias,
    carga: cargaDe(
      fuerzaParaCargar(p.fue, p),
      p.equipo,
      p.objetos_carga,
      p.mo_cobre + p.mo_plata + p.mo_electro + p.mo_oro + p.mo_platino,
    ),
    proyectos: p.proyectos,
    inspiracion: p.inspiracion,
    pociones: p.pociones,
    monedas: {
      cobre: p.mo_cobre,
      plata: p.mo_plata,
      electro: p.mo_electro,
      oro: p.mo_oro,
      platino: p.mo_platino,
    },
  };
}

export interface ResultadoTirada {
  nombre: string;
  bono: number;
  desglose: string;
  tirada: TiradaD20;
  campaniaId: string;
  /** El DM la había pedido y la espera. */
  despertarDm: boolean;
}

/**
 * Tira en el servidor (el jugador no elige el dado) y lo deja en el registro de la campaña.
 * `conInspiracion`: gasta la inspiración y tira con ventaja.
 */
export async function tirarDesdeHoja(
  perfilId: string,
  codigoSala: string,
  que: Tirable,
  rng: Rng = rngDelSistema,
  conInspiracion = false,
): Promise<ResultadoTirada> {
  const p = await filaPersonaje(perfilId, codigoSala);
  if (!p) throw new ErrorImportacion("Todavía no tenés personaje en esta sala.");
  await exigirTurno(p.campania_id, p.id);
  if (conInspiracion) {
    // El where hace de candado: dos tiradas a la vez no gastan la misma inspiración.
    const r = await db()`update personaje set inspiracion = false where id = ${p.id} and inspiracion`;
    if (r.count === 0) throw new ErrorImportacion("No tenés inspiración para gastar.");
  }
  const atributos = Object.fromEntries(ATRIBUTOS.map((a) => [a, p[a]])) as Record<Atributo, number>;
  const { nombre, bono, desglose, atributo } = bonoDeTirada(
    fichaDesdeFila(p.nivel, atributos, competenciasDeHoy(p), p.magia, p as never),
    que,
  );
  // Sus condiciones, su agotamiento, la furia, una armadura que no sabe usar, o una ruidosa para el sigilo.
  const suyo = combinarModos(
    modoPorRasgos(p, atributo, "normal", que.tipo === "salvacion"),
    que.tipo === "habilidad" && que.habilidad === "sigilo" ? modoDeSigilo(p) : "normal",
  );
  const modo = combinarModos(conInspiracion ? "ventaja" : "normal", suyo);
  const tirada = tirarD20(bono, modo, rng, esMediano(p.raza ?? ""));
  await db()`insert into evento (campania_id, tipo, actor, datos) values (${p.campania_id}, 'tirada', ${p.id},
    ${db().json({ que, nombre, bono, d20: tirada.d20, natural: tirada.natural, total: tirada.total, inspiracion: conInspiracion })})`;
  // Le llega al DM como «Tiré …» (lo que solo escribe el sistema): así puede usarla aunque la haya pedido de palabra.
  const signo = bono >= 0 ? `+${bono}` : `${bono}`;
  const despertarDm = await avisarAlDm(
    p.campania_id,
    p.id,
    `Tiré ${nombre}: ${tirada.total} (dado ${tirada.d20.join(" y ")}, ${signo})${conInspiracion ? " · con inspiración" : ""}${suyo === "normal" ? "" : ` · con ${suyo} por su estado`}`,
  );
  return { nombre, bono, desglose, tirada, campaniaId: p.campania_id, despertarDm };
}

/** Los dados que se pueden tirar sueltos, desde el panel. */
export const DADOS_LIBRES = [20, 12, 10, 8, 6, 4, 100] as const;
export const MAX_DADOS_LIBRES = 10;

/** Lo que queda anotado de unos dados sueltos. Los de antes eran uno solo: sin `valores` ni `suma`. */
export interface DadoLibre {
  caras: number;
  total: number;
  valores?: number[];
  suma?: number;
}

/** "un d6: 4", "2d6+3: 11 (4 y 4)". */
export function textoDadoLibre({ caras, total, valores = [total], suma = 0 }: DadoLibre) {
  if (valores.length === 1 && !suma) return `un d${caras}: ${total}`;
  const lista = new Intl.ListFormat("es").format(valores.map(String));
  return `${valores.length}d${caras}${suma ? (suma > 0 ? `+${suma}` : suma) : ""}: ${total} (${lista})`;
}

/**
 * Dados sueltos (un d6, un d4, 2d6+3…), tirados en el servidor y anotados en la campaña: los ven todos, como
 * cualquier tirada.
 */
export async function tirarDadoLibre(
  perfilId: string,
  codigoSala: string,
  caras: number,
  rng: Rng = rngDelSistema,
  cantidad = 1,
  suma = 0,
): Promise<{ total: number; campaniaId: string; despertarDm: boolean }> {
  if (!(DADOS_LIBRES as readonly number[]).includes(caras)) throw new ErrorImportacion("Ese dado no existe.");
  if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > MAX_DADOS_LIBRES)
    throw new ErrorImportacion(`Se tiran de 1 a ${MAX_DADOS_LIBRES} dados por vez.`);
  if (!Number.isInteger(suma) || Math.abs(suma) > 30)
    throw new ErrorImportacion("Se puede sumar o restar hasta 30.");
  const p = await filaPersonaje(perfilId, codigoSala);
  if (!p) throw new ErrorImportacion("Todavía no tenés personaje en esta sala.");
  await exigirTurno(p.campania_id, p.id);
  const valores = Array.from({ length: cantidad }, () => entero(rng, 1, caras));
  const total = valores.reduce((a, b) => a + b, suma);
  await db()`insert into evento (campania_id, tipo, actor, datos) values (${p.campania_id}, 'tirada', ${p.id},
    ${db().json({ libre: true, caras, total, valores, suma })})`;
  const despertarDm = await avisarAlDm(
    p.campania_id,
    p.id,
    `Tiré ${textoDadoLibre({ caras, total, valores, suma })}`,
  );
  return { total, campaniaId: p.campania_id, despertarDm };
}

const PIDE_TIRAR = /\btir(á|a|en|ad|ás|as|e|es|ate|arte|ar)(?!\p{L})|\btirada|\bd(4|6|8|10|12|20)\b/iu;

/**
 * El resultado de una tirada, como mensaje del jugador. Si el DM la pidió en lo último que dijo, la está esperando:
 * devuelve true y quien llama lo despierta. Si es un dado por las suyas, queda para la próxima vez que narre.
 */
async function avisarAlDm(campaniaId: string, personajeId: string, texto: string) {
  const [dm] = await db()`select contenido from mensaje
    where campania_id = ${campaniaId} and autor_tipo = 'dm'
      and (destinatario_id is null or destinatario_id = ${personajeId}) order by created_at desc limit 1`;
  const loEspera = PIDE_TIRAR.test(dm?.contenido ?? "");
  await db()`insert into mensaje (campania_id, autor_tipo, personaje_id, contenido, suelto)
    values (${campaniaId}, 'jugador', ${personajeId}, ${texto}, ${!loEspera})`;
  return loEspera;
}
