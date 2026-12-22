import { db } from "@/modulos/db";
import {
  ATRIBUTOS,
  bonoCompetencia,
  entero,
  calcularFicha,
  esAtributo,
  espaciosDe,
  recursosDe,
  cargaDe,
  lineaAgotamiento,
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
  type Rng,
  type TiradaD20,
  xpParaNivel,
} from "@/modulos/reglas";
import { preparacionDe, subidaDe, type Preparacion, type Subida } from "./nivel";
import { ErrorImportacion } from "./pdf";

export type Tirable =
  | { tipo: "habilidad"; habilidad: Habilidad }
  | { tipo: "salvacion"; atributo: Atributo }
  | { tipo: "atributo"; atributo: Atributo };

export interface Hoja {
  id: string;
  nombre: string;
  raza: string;
  clase: string;
  nivel: number;
  xp: number;
  /** XP para el próximo nivel; null en el 20. */
  xpSiguiente: number | null;
  /** Si ya le alcanza la XP: lo que trae el nivel nuevo, para guiar la subida. null si no (o si la clase no es del SRD). */
  subida: Subida | null;
  /** Clérigo, druida y paladín: los conjuros que pueden preparar y los que tienen preparados. */
  prepara: Preparacion | null;
  subclase: string | null;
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
  velocidad: number;
  ficha: Ficha;
  calculo: ReturnType<typeof calcularFicha>;
  ataques: string[];
  conjuros: string[];
  /** Lo que pesa todo lo que lleva (con las monedas) y lo que aguanta: 15 libras por punto de Fuerza. */
  carga: ReturnType<typeof cargaDe>;
  /** El equipo de su hoja más lo que recibió jugando. */
  lleva: string[];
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
    salvacionesCompetentes: con("salvacion:").filter(esAtributo),
    habilidadesCompetentes: con("habilidad:").filter(esHabilidad),
    pericias: con("pericia:").filter(esHabilidad),
  };
}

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
  const magia = (t.tipo === "salvacion" ? f.bonoSalvaciones : f.bonoPruebas) ?? 0;
  if (magia) partes.push(`objetos mágicos ${signo(magia)}`);
  const nombre =
    t.tipo === "habilidad"
      ? NOMBRE_HABILIDAD[t.habilidad]
      : t.tipo === "salvacion"
        ? `Salvación de ${NOMBRE_ATRIBUTO[t.atributo]}`
        : NOMBRE_ATRIBUTO[t.atributo];
  return { nombre, atributo, bono: mod + veces * prof + magia, desglose: partes.join(" + ") };
}

async function filaPersonaje(perfilId: string, codigoSala: string) {
  const [p] = await db()`select p.*, c.id as campania_id,
      array(select o.nombre || case when i.cantidad > 1 then ' (x' || i.cantidad || ')' else '' end
          || coalesce(': ' || (o.datos->>'efecto'), '')
        from inventario i join objeto o on o.id = i.objeto_id where i.personaje_id = p.id order by o.nombre) as objetos,
      magia(p.id) as magia,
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
  const ficha = fichaDesdeFila(p.nivel, atributos, p.competencias, p.magia);
  return {
    id: p.id,
    nombre: p.nombre,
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
      atributos,
      conjuros: p.conjuros,
      competencias: p.competencias,
      rasgos: p.rasgos,
    }),
    prepara: preparacionDe({ clase: p.clase, nivel: p.nivel, atributos, conjuros: p.conjuros }),
    subclase: p.subclase,
    rasgos: p.rasgos ?? [],
    pvActual: p.pv_actual,
    // Con agotamiento 4 o más, el máximo que vale es la mitad.
    pvMax: p.pv_tope,
    pvTemp: p.pv_temp,
    condiciones: p.condiciones,
    espacios: espaciosDe(p.clase, p.subclase, p.nivel, p.espacios_conjuro),
    concentracion: p.concentracion,
    rasgosConUsos: Object.values(
      recursosDe({ clase: p.clase, subclase: p.subclase, nivel: p.nivel, atributos }, p.recursos),
    ).map((r) => ({ nombre: r!.nombre, max: r!.max, usados: r!.usados, recupera: r!.recupera })),
    efectos: [...textoEfectos(p.efectos), ...lineaAgotamiento(p.agotamiento)],
    estado: p.estado,
    ca: p.ca + p.magia.ca,
    velocidad: p.velocidad,
    ficha,
    calculo: calcularFicha(ficha),
    ataques: [
      ...p.ataques,
      ...p.armas_magicas.map((a: { nombre: string; arma: ArmaMagica }) =>
        lineaAtaqueMagico(a.nombre, a.arma, ficha),
      ),
    ],
    conjuros: p.conjuros,
    lleva: [...p.equipo, ...p.objetos],
    carga: cargaDe(
      p.fue,
      p.equipo,
      p.objetos_carga,
      p.mo_cobre + p.mo_plata + p.mo_electro + p.mo_oro + p.mo_platino,
    ),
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
  if (conInspiracion) {
    // El where hace de candado: dos tiradas a la vez no gastan la misma inspiración.
    const r = await db()`update personaje set inspiracion = false where id = ${p.id} and inspiracion`;
    if (r.count === 0) throw new ErrorImportacion("No tenés inspiración para gastar.");
  }
  const atributos = Object.fromEntries(ATRIBUTOS.map((a) => [a, p[a]])) as Record<Atributo, number>;
  const { nombre, bono, desglose } = bonoDeTirada(
    fichaDesdeFila(p.nivel, atributos, p.competencias, p.magia),
    que,
  );
  const tirada = tirarD20(bono, conInspiracion ? "ventaja" : "normal", rng);
  await db()`insert into evento (campania_id, tipo, actor, datos) values (${p.campania_id}, 'tirada', ${p.id},
    ${db().json({ que, nombre, bono, d20: tirada.d20, natural: tirada.natural, total: tirada.total, inspiracion: conInspiracion })})`;
  // Le llega al DM como «Tiré …» (lo que solo escribe el sistema): así puede usarla aunque la haya pedido de palabra.
  const signo = bono >= 0 ? `+${bono}` : `${bono}`;
  await avisarAlDm(
    p.campania_id,
    p.id,
    `Tiré ${nombre}: ${tirada.total} (dado ${tirada.d20.join(" y ")}, ${signo})${conInspiracion ? " · con inspiración" : ""}`,
  );
  return { nombre, bono, desglose, tirada, campaniaId: p.campania_id };
}

/** Los dados que se pueden tirar sueltos, desde el panel. */
export const DADOS_LIBRES = [20, 12, 10, 8, 6, 4] as const;

/**
 * Un dado suelto (un d6 para el daño, un d4…), tirado en el servidor y anotado en la campaña: lo ven todos,
 * como cualquier tirada. Sin bonos: lo que salió.
 */
export async function tirarDadoLibre(
  perfilId: string,
  codigoSala: string,
  caras: number,
  rng: Rng = rngDelSistema,
): Promise<{ total: number; campaniaId: string }> {
  if (!(DADOS_LIBRES as readonly number[]).includes(caras)) throw new ErrorImportacion("Ese dado no existe.");
  const p = await filaPersonaje(perfilId, codigoSala);
  if (!p) throw new ErrorImportacion("Todavía no tenés personaje en esta sala.");
  const total = entero(rng, 1, caras);
  await db()`insert into evento (campania_id, tipo, actor, datos) values (${p.campania_id}, 'tirada', ${p.id},
    ${db().json({ libre: true, caras, total })})`;
  await avisarAlDm(p.campania_id, p.id, `Tiré un d${caras}: ${total}`);
  return { total, campaniaId: p.campania_id };
}

/** El resultado de una tirada, como mensaje del jugador al DM (lo despierta quien llama, con procesarMesa). */
async function avisarAlDm(campaniaId: string, personajeId: string, texto: string) {
  await db()`insert into mensaje (campania_id, autor_tipo, personaje_id, contenido)
    values (${campaniaId}, 'jugador', ${personajeId}, ${texto})`;
}
