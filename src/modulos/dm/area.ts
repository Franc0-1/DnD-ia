import "server-only";
import { z } from "zod";
import { buscarConjuro, claseDelConjuro, nombreDeConjuro, type Conjuro } from "@/modulos/personajes";
import {
  ATRIBUTO_DE_CONJUROS,
  ATRIBUTOS,
  bonoCompetencia,
  cdDe,
  cdDeManiobra,
  cobertura,
  combinarModos,
  CONDICIONES,
  CONJUROS_CON_EFECTO,
  curar,
  distanciaPies,
  eligio,
  enClase,
  entero,
  MANIOBRAS_DE_GOLPE,
  modificador,
  NOMBRE_ATRIBUTO,
  reconocerClase,
  resolverSalvacion,
  sumaDeConjuros,
  superioridad,
  tieneDote,
  tieneSubclase,
  TIPOS_DANIO,
  tirar,
  type Atributo,
  type Casilla,
  type Efectos,
  type Modo,
  type Puesto,
  puedeActuar,
  type Condicion,
} from "@/modulos/reglas";
import {
  activo,
  alejar,
  anotarEnElTurno,
  buscar,
  claveTurno,
  combateActivo,
  condicionesDe,
  daniar,
  enPie,
  esAdepto,
  esEnemigo,
  gastarAccion,
  guardarCondiciones,
  guardarEfectosDe,
  guardarExpiran,
  indiceTamanio,
  puedeReaccionar,
  sumaDelEnemigo,
  vecinoDe,
  verFin,
  type Combate,
  type Expira,
  type Participante,
} from "./combate";
import { verExtra } from "./con-que";
import { usarDisciplina } from "./rasgos-de-subclase";
import { loFrena, sacarZonas, soltarDeZonas, verQueLlega, zonasDe } from "./zonas";
import {
  bonoDe,
  dados,
  daniarPersonaje,
  efectosDe,
  ErrorHerramienta,
  fallaSola,
  guardarEfectos,
  guardarVida,
  herramienta,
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

// Lo que hace tirar una salvación en la pelea: los enemigos las tira el sistema; los personajes, sus jugadores.

type PedidoArea = Extract<Pedido, { tipo: "area" }>;
/** La condición que deja algo, y cómo se va. */
export type Pone = NonNullable<PedidoArea["condicion"]>;

/** El modificador de un monstruo: el de Constitución sale de sus dados de golpe ("2d8+4", +2 por dado). */
export function modDe(o: Participante, a: Atributo) {
  if (a !== "con") return o.datos?.[a] ?? 0;
  const m = /^(\d+)d\d+([+-]\d+)?$/.exec((o.datos?.dados_pv ?? "").replace(/\s/g, ""));
  return m ? Math.floor(Number(m[2] ?? 0) / Number(m[1])) : 0;
}

/** Un enemigo tira su salvación: con sus condiciones, los conjuros que tiene encima y lo que le hicieron los rasgos. */
export async function salvaEnemigo(
  c: Contexto,
  o: Participante,
  atributo: Atributo,
  cd: number,
  x: { modo?: Modo; cobertura?: number; conjuroDe?: string } = {},
) {
  const arcano = !!x.conjuroDe && o.efectos.golpe_arcano === x.conjuroDe;
  if (arcano) {
    const ef = { ...o.efectos };
    delete ef.golpe_arcano;
    await guardarEfectosDe(c, o, ef);
  }
  const s = sumaDeConjuros(o.efectos);
  const suma = await sumaDelEnemigo(c, o);
  const bono =
    modDe(o, atributo) + suma.bono + (atributo === "des" ? (x.cobertura ?? 0) + s.salvacionDes : 0);
  const r = resolverSalvacion({
    bono,
    cd,
    atributo,
    condiciones: condicionesDe(o),
    rng: suma.rng,
    modo: combinarModos(
      x.modo ?? "normal",
      arcano ? "desventaja" : "normal",
      x.conjuroDe && o.datos?.resiste_magia ? "ventaja" : "normal",
      atributo === "des" && s.ventajaDes ? "ventaja" : "normal",
    ),
  });
  // Un jefe legendario pasa igual unas pocas de las que falla.
  const usadas = o.efectos.resistidas ?? 0;
  if (!r.exito && usadas < (o.datos?.legendario?.resiste ?? 0)) {
    await guardarEfectosDe(c, o, { ...o.efectos, resistidas: usadas + 1 });
    return { pasa: true, texto: `${o.nombre} falla, pero lo resiste igual (resistencia legendaria)` };
  }
  return {
    pasa: r.exito,
    texto: r.tirada
      ? `${o.nombre}: ${r.tirada.total} contra ${cd} (dado ${r.tirada.d20.join(" y ")}, ${signo(bono)}), ${r.exito ? "la pasa" : "falla"}`
      : `${o.nombre} falla solo (${o.condiciones.join(", ")})`,
  };
}

/** Le deja la condición a alguien de la pelea y anota cuándo se le va. Devuelve si le entró (hay quien es inmune). */
export async function dejarCondicion(
  c: Contexto,
  co: Combate,
  o: Participante,
  pone: Pone,
  de: string | null,
) {
  if (o.datos?.inmune_condiciones?.includes(pone.condicion)) return false;
  if (!o.condiciones.includes(pone.condicion))
    await guardarCondiciones(c, o, [...o.condiciones, pone.condicion]);
  if (o.personajeId) await sueltaTodo(c, o.personajeId, pone.condicion);
  // Del piso se levanta solo, en su turno; y lo que dura un turno se va al terminar el que está jugando.
  if (pone.condicion === "derribado") return true;
  if (pone.turnos === 0) {
    const x = { condicion: pone.condicion, quien: o.id, de: o.id, ronda: co.ronda - 1 };
    co.expiran = [...co.expiran, { tipo: "condicion", ...x }];
    await guardarExpiran(c, co);
    return true;
  }
  co.expiran = [
    ...co.expiran.filter(
      (x) => !(x.tipo === "salvacion" && x.quien === o.id && x.condicion === pone.condicion),
    ),
    { tipo: "salvacion", quien: o.id, de, ...pone },
  ];
  await guardarExpiran(c, co);
  return true;
}

/** El personaje que no puede actuar pierde la concentración, y el derribado se cae de su montura. */
export async function sueltaTodo(c: Contexto, personajeId: string, condicion: string) {
  if (!puedeActuar([condicion as Condicion]))
    await c.tx`update personaje set concentracion = null where id = ${personajeId}`;
  if (condicion === "derribado")
    await c.tx`update personaje set efectos = jsonb_set(efectos, '{montura,montado}', 'false')
      where id = ${personajeId} and efectos->'montura' is not null`;
}

/** Le saca una condición que duraba hasta que salvara (y la deja de contar). */
export async function sacarCondicion(c: Contexto, co: Combate, o: Participante, condicion: string) {
  co.expiran = co.expiran.filter(
    (x) => !(x.tipo === "salvacion" && x.quien === o.id && x.condicion === condicion),
  );
  await guardarExpiran(c, co);
  await guardarCondiciones(
    c,
    o,
    o.condiciones.filter((k) => k !== condicion),
  );
}

/** Lastimaron a un enemigo que se concentra en algo: si cae o falla su salvación, se corta. */
export async function revisarConcentracionDe(c: Contexto, co: Combate, o: Participante, danio: number) {
  const suyas = co.expiran.filter((x): x is DeSalvacion => x.tipo === "salvacion" && x.concentra === o.id);
  const sostiene = zonasDe(co).some((x) => x.de === o.id && x.concentracion);
  if ((!suyas.length && !sostiene) || danio <= 0) return;
  if (enPie(o) && (await salvaEnemigo(c, o, "con", Math.max(10, Math.floor(danio / 2)))).pasa) return;
  await sacar(c, co, suyas);
  await sacarZonas(
    c,
    co,
    zonasDe(co).filter((x) => x.de === o.id && x.concentracion),
  );
}

/**
 * Lo que le dejó un enemigo a un personaje: baja un turno y, si se le puede pasar, le pide que salve de nuevo.
 * `traba`: por eso pierde su turno, así que la pelea espera la tirada. Devuelve si le pidió alguna.
 */
export async function salvaDeNuevo(c: Contexto, co: Combate, o: Participante, traba = false) {
  const suyas = co.expiran.filter((x): x is DeSalvacion => x.tipo === "salvacion" && x.quien === o.id);
  if (!suyas.length) return false;
  const pj = await personaje(c, o.nombre);
  // Las que ya no tiene (se la sacó el DM o un conjuro) no cuentan más.
  const fuera = suyas.filter((x) => --x.turnos <= 0 || !o.condiciones.includes(x.condicion));
  await sacar(c, co, fuera);
  await guardarExpiran(c, co);
  const pendientes = await c.tx`select datos->>'quita' as quita from tirada where personaje_id = ${pj.id}
    and tipo = 'salvacion' and estado in ('pendiente', 'espera') and datos ? 'quita'`;
  let pidio = false;
  for (const x of suyas) {
    if (fuera.includes(x) || !x.repite) continue;
    if (traba && puedeActuar([x.condicion as Condicion])) continue;
    pidio = true;
    if (pendientes.some((p) => p.quita === x.condicion)) continue;
    const { nombre, bono } = await bonoDe(c, pj, { tipo: "salvacion", atributo: x.atributo });
    await pedirTirada({ ...c, privado: null }, pj.id, {
      tipo: "salvacion",
      nombre,
      bono,
      cd: x.cd,
      modo: modoPorRasgos(pj, x.atributo, "normal", true),
      contra: `seguir ${x.condicion}`,
      danio: "0",
      tipoDanio: "fuerza",
      atributo: x.atributo,
      siPasa: "nada",
      enemigo: true,
      quita: x.condicion,
      ...(x.empeora && { empeora: x.empeora }),
      ...(traba && { traba: true }),
    });
  }
  return pidio;
}

export type DeSalvacion = Extract<Expira, { tipo: "salvacion" }>;
/** Se terminan esas condiciones (salvo que otra cosa se la siga dejando). */
export async function sacar(c: Contexto, co: Combate, cuales: DeSalvacion[]) {
  if (!cuales.length) return;
  co.expiran = co.expiran.filter((x) => !cuales.includes(x as DeSalvacion));
  await guardarExpiran(c, co);
  for (const x of cuales) {
    const o = co.participantes.get(x.quien);
    const otra = co.expiran.some(
      (y) => y.tipo === "salvacion" && y.quien === x.quien && y.condicion === x.condicion,
    );
    if (o && !otra)
      await guardarCondiciones(
        c,
        o,
        o.condiciones.filter((k) => k !== x.condicion),
      );
  }
}

/** Terminó el turno de un enemigo (o de una criatura): salva de nuevo contra lo que lo permite, y se le va lo que ya cumplió. */
export async function terminanSalvaciones(c: Contexto, co: Combate, o: Participante): Promise<string[]> {
  if (o.personajeId || !enPie(o)) return [];
  const textos: string[] = [];
  const suyas = co.expiran.filter((x): x is DeSalvacion => x.tipo === "salvacion" && x.quien === o.id);
  const fuera: DeSalvacion[] = [];
  for (const x of suyas) {
    x.turnos--;
    const s = x.repite ? await salvaEnemigo(c, o, x.atributo, x.cd) : null;
    if (s) textos.push(`${s.texto}${s.pasa ? ` y ya no está ${x.condicion}` : `: sigue ${x.condicion}`}`);
    if (s?.pasa || x.turnos <= 0) {
      fuera.push(x);
      if (!s?.pasa) textos.push(`${o.nombre} ya no está ${x.condicion}`);
    }
  }
  if (suyas.length) await guardarExpiran(c, co);
  await sacar(c, co, fuera);
  // Ralentizar: al final de cada turno prueba sacárselo.
  const lento = o.efectos.conjuros?.find((x) => x.nombre === "Ralentizar" && x.cd);
  if (lento) {
    const s = await salvaEnemigo(c, o, "sab", lento.cd!);
    textos.push(`${s.texto}: ${s.pasa ? "se saca" : "sigue con"} Ralentizar`);
    if (s.pasa)
      await guardarEfectosDe(c, o, {
        ...o.efectos,
        conjuros: o.efectos.conjuros!.filter((x) => x !== lento),
      });
  }
  return textos;
}

/** Se van las condiciones de un conjuro cuyo lanzador ya no se concentra en él (sus zonas ya no se cargan). */
export async function revisarConcentraciones(c: Contexto, co: Combate) {
  await sacarZonas(
    c,
    co,
    zonasDe(co).filter((x) => {
      const de = co.participantes.get(x.de);
      return x.concentracion && !!de && !de.personajeId && (!enPie(de) || !puedeActuar(condicionesDe(de)));
    }),
  );
  await soltarDeZonas(c, co);
  const atadas = co.expiran.filter((x): x is DeSalvacion => x.tipo === "salvacion" && !!x.conjuro && !!x.de);
  if (!atadas.length) return;
  const pjs = await c.tx`select id, concentracion from personaje where id = any(${atadas.map((x) => x.de!)})`;
  await sacar(
    c,
    co,
    atadas.filter((x) => pjs.find((p) => p.id === x.de)?.concentracion !== x.conjuro),
  );
}

/** Con qué conjuro de los suyos, y la CD con la que se le salva. */
export function cdDelConjuro(pj: Record<string, unknown>, cj: Conjuro) {
  const suyo = (pj.conjuros as string[]).find((x) => buscarConjuro(nombreDeConjuro(x))?.nombre === cj.nombre);
  const clase = reconocerClase(claseDelConjuro(suyo ?? "") ?? (pj.clase as string));
  const a = (clase && ATRIBUTO_DE_CONJUROS[clase]) ?? "intel";
  return cdDe(quienDe(pj), a);
}

/** Los que hacen varias tiradas de daño y suman lo suyo en una sola: la elige el jugador al pegar. */
export const enUnSoloRayo = (nombre: string) =>
  buscarConjuro(nombreDeConjuro(nombre))?.nombre === "Rayo abrasador";

/** El daño de un conjuro con lo que le suman sus rasgos. */
export function danioDeConjuro(pj: Record<string, unknown>, nombre: string, danio: string, tipo: string) {
  const suma = enUnSoloRayo(nombre) ? 0 : sumaDeConjuro(pj, nombre, tipo);
  return suma ? `${danio}+${suma}` : danio;
}

/** Lo que le suman sus rasgos al daño: Estallido agonizante, los trucos potentes del clérigo, la Evocación… */
export function sumaDeConjuro(pj: Record<string, unknown>, nombre: string, tipo: string) {
  const cj = buscarConjuro(nombreDeConjuro(nombre));
  if (!cj) return 0;
  const p = pj as never;
  const rasgos = ((pj.rasgos as string[] | null) ?? []).map(normalizar);
  const mod = (a: Atributo) => Math.max(0, modificador(pj[a] as number));
  let suma = 0;
  if (cj.nombre === "Estallido arcano" && rasgos.some((x) => /agonizante|agonizing/.test(x)))
    suma += mod("car");
  if (
    cj.nivel === 0 &&
    cj.clases.includes("clerigo") &&
    ["Dominio de la Luz", "Dominio del Conocimiento"].some((s) => tieneSubclase(p, "clerigo", s, 8))
  )
    suma += mod("sab");
  if (cj.escuela === "evocación" && enClase(p, "mago").srd && enClase(p, "mago").nivel >= 10)
    suma += mod("intel");
  const dragon = rasgos.find((x) => x.startsWith("linaje draconico: "))?.slice("linaje draconico: ".length);
  if (
    dragon &&
    DE_DRAGON[dragon] === tipo &&
    enClase(p, "hechicero").srd &&
    enClase(p, "hechicero").nivel >= 6
  )
    suma += mod("car");
  return suma;
}
const DE_DRAGON: Record<string, string> = {
  negro: "acido",
  cobre: "acido",
  azul: "relampago",
  bronce: "relampago",
  laton: "fuego",
  oro: "fuego",
  rojo: "fuego",
  verde: "veneno",
  plata: "frio",
  blanco: "frio",
};

/** Si recibe la mitad del daño de los conjuros: Resistencia a conjuros, o un paladín de los Ancestros cerca. */
function resisteConjuros(co: Combate | null, p: Record<string, unknown>) {
  if (tieneSubclase(p as never, "mago", "Escuela de Abjuración", 14)) return true;
  const yo = co && [...co.participantes.values()].find((x) => x.personajeId === p.id);
  if (!co || !yo) return tieneSubclase(p as never, "paladin", "Juramento de los Ancestros", 7);
  return [...co.participantes.values()].some(
    (x) =>
      x.quien &&
      enPie(x) &&
      tieneSubclase(x.quien, "paladin", "Juramento de los Ancestros", 7) &&
      (x === yo ||
        !x.pos ||
        !yo.pos ||
        distanciaPies(x.pos, yo.pos) <= (enClase(x.quien, "paladin").nivel >= 18 ? 30 : 10)),
  );
}

/** Lo que recibe de un conjuro quien los resiste: como resistencia a ese daño. */
export async function resistenciaAConjuros(c: Contexto, p: Record<string, unknown>, tipo: string) {
  return resisteConjuros(await combateActivo(c), p) ? [tipo as never] : [];
}

/**
 * Un personaje queda en el área (o le lanzan algo): le pide la salvación, con ese daño ya tirado o con dados. Si falla
 * solo, lo recibe en el acto. Devuelve qué pasó, en palabras.
 */
export async function pedirSalvacion(
  c: Contexto,
  co: Combate | null,
  p: Record<string, unknown>,
  s: {
    atributo: Atributo;
    cd: number;
    contra: string;
    danio: string;
    tipo: string;
    siPasa?: "mitad" | "nada";
    condicion?: string;
    conjuro?: boolean;
    /** Va solo contra él (Experto en escudos suma el escudo). */
    solo?: boolean;
    trampa?: boolean;
    modo?: Modo;
    /** Lo de un ataque o un poder de un enemigo (ver `Pedido`). */
    enemigo?: boolean;
    dura?: { turnos: number; repite?: boolean; zona?: string };
    empeora?: string;
    concentra?: string;
    /** El enemigo que se lo hace. */
    fuente?: string;
    porGolpe?: string;
  },
) {
  const porque = fallaSola(p, s.atributo);
  // Explorador de mazmorras: ventaja y la mitad del daño de las trampas.
  const explorador = !!s.trampa && tieneDote(p as never, "Explorador de mazmorras");
  const yo = co && [...co.participantes.values()].find((x) => x.personajeId === p.id);
  if (porque) {
    const total = Math.max(0, tirar(s.danio, c.rng).total);
    const resiste = (s.conjuro && resisteConjuros(co, p)) || explorador ? [s.tipo as never] : [];
    const r = await daniarPersonaje(c, p, total, s.tipo, false, resiste);
    if (yo)
      Object.assign(yo, {
        pv: r.vida.pv,
        estado: r.vida.estado,
        efectos: r.efectos,
        condiciones: r.condiciones,
      });
    if (s.condicion && s.dura && co && yo) await dejarCondicion(c, co, yo, poneDe(s as never), null);
    else if (s.condicion)
      await c.tx`update personaje set condiciones = array_append(array_remove(condiciones, ${s.condicion}), ${s.condicion})
        where id = ${p.id as string}`;
    const texto = `${p.nombre} no puede evitar ${s.contra} (${porque}): falla la salvación${total ? ` · ${r.danio} de daño ${s.tipo}, ${r.vida.estado === "consciente" ? `le quedan ${r.vida.pv} de ${r.vida.pvMax} PV` : `queda ${r.vida.estado}`}` : ""}${s.condicion ? ` · queda ${s.condicion}` : ""}`;
    await c.tx`insert into evento (campania_id, tipo, actor, datos) values (${c.campaniaId}, 'tiro', ${p.id as string},
      ${c.tx.json({ texto, exito: false })})`;
    return { tira: null, texto };
  }
  const { nombre, bono } = await bonoDe(c, p, { tipo: "salvacion", atributo: s.atributo });
  const dote = (d: string) => tieneDote(p as never, d);
  const escudo = !!(p.puesto as Puesto | null)?.escudo && dote("Experto en escudos") && s.atributo === "des";
  const extras: Extra[] =
    escudo && s.danio !== "0" && s.siPasa !== "nada" && yo && puedeReaccionar(co!, yo)
      ? [{ id: "escudo_experto", texto: "Con tu reacción: si la pasás, no recibís nada", dados: "0" }]
      : [];
  const suyo: Modo[] = [
    s.modo ?? "normal",
    s.conjuro && tieneSubclase(p as never, "mago", "Escuela de Abjuración", 14) ? "ventaja" : "normal",
    explorador ? "ventaja" : "normal",
    s.condicion === "asustado" && eligio(p as never, "Tácticas defensivas", "Voluntad de acero")
      ? "ventaja"
      : "normal",
  ];
  await pedirTirada(co ? { ...c, privado: null } : c, p.id as string, {
    tipo: "salvacion",
    nombre,
    bono: bono + (escudo && s.solo ? 2 : 0),
    cd: s.cd,
    modo: modoPorRasgos(p, s.atributo, combinarModos(...suyo), true),
    contra: s.contra,
    danio: s.danio,
    tipoDanio: s.tipo,
    atributo: s.atributo,
    ...(s.siPasa === "nada" && { siPasa: "nada" as const }),
    ...(s.condicion && { condicion: s.condicion }),
    ...(s.conjuro && { conjuro: true }),
    ...(explorador && { resiste: true }),
    ...(s.enemigo && { enemigo: true }),
    ...(s.dura && { dura: s.dura }),
    ...(s.empeora && { empeora: s.empeora }),
    ...(s.concentra && { concentra: s.concentra }),
    ...(s.fuente && { fuente: s.fuente }),
    ...(s.porGolpe && { porGolpe: s.porGolpe }),
    ...(extras.length && { extras }),
  });
  return { tira: p.nombre as string, texto: null };
}

/** Lo que queda anotado de una salvación que falló un personaje contra un enemigo. */
export const poneDe = (s: {
  condicion: string;
  atributo: Atributo;
  cd: number;
  dura: { turnos: number; repite?: boolean; zona?: string };
  empeora?: string;
  concentra?: string;
  fuente?: string;
}): Pone => ({
  condicion: s.condicion as Condicion,
  atributo: s.atributo,
  cd: s.cd,
  conjuro: null,
  ...s.dura,
  ...(s.empeora && { empeora: s.empeora }),
  ...(s.concentra && { concentra: s.concentra }),
  ...(s.fuente && { fuente: s.fuente }),
});

const DURA = {
  repite: { turnos: 10, repite: true },
  un_turno: { turnos: 1 },
  minuto: { turnos: 10, alDanio: true },
} as const;
export type Dura = keyof typeof DURA;
export const comoDura = (d: Dura) => DURA[d];

/** Los conjuros que hacen que un personaje reciba o pierda números: quedan en `efectos.conjuros` de cada uno. */
export async function aplicarConjuro(
  c: Contexto,
  p: Record<string, unknown>,
  cj: Conjuro,
  nivel: number,
  sobre: string[] | undefined,
) {
  const def = CONJUROS_CON_EFECTO[cj.nombre];
  if (!def) return null;
  const max = (def.max ?? 1) + (def.crece ? Math.max(0, nivel - cj.nivel) : 0);
  const nombres = def.sobre === "uno mismo" ? [p.nombre as string] : [...new Set(sobre ?? [])];
  if (!nombres.length)
    throw new ErrorHerramienta(`Decí sobre quién lanza ${cj.nombre} en 'sobre' (hasta ${max}).`);
  if (nombres.length > max)
    throw new ErrorHerramienta(`${cj.nombre} alcanza a ${max === 1 ? "uno solo" : `hasta ${max}`}.`);
  const activoDe = {
    nombre: cj.nombre,
    de: p.id as string,
    concentracion: cj.concentracion,
    nivel,
    ...(def.salva && { cd: cdDelConjuro(p, cj) }),
  };
  const con = (ef: Efectos): Efectos => ({
    ...ef,
    conjuros: [...(ef.conjuros ?? []).filter((x) => x.nombre !== cj.nombre), activoDe],
  });
  const afecta: string[] = [];
  const salvaciones: string[] = [];
  const co = def.sobre === "enemigos" ? await activo(c) : null;
  const pelea = co ?? (await combateActivo(c));
  for (const nombre of nombres) {
    if (co) {
      const o = buscar(co, nombre);
      if (!esEnemigo(o) || !enPie(o)) throw new ErrorHerramienta(`${o.nombre} no es un enemigo en pie.`);
      const yo = [...co.participantes.values()].find((x) => x.personajeId === p.id);
      if (yo) verQueLlega(co, yo, o, cj.nombre);
      const s = await salvaEnemigo(c, o, def.salva!, activoDe.cd!, { conjuroDe: p.id as string });
      salvaciones.push(s.texto);
      if (s.pasa) continue;
      await guardarEfectosDe(c, o, con(o.efectos));
      afecta.push(o.nombre);
      continue;
    }
    const o = await personaje(c, nombre);
    if (pelea) {
      const de = (id: string) => [...pelea.participantes.values()].find((x) => x.personajeId === id);
      const [yo, suyo] = [de(p.id as string), de(o.id)];
      if (yo && suyo) verQueLlega(pelea, yo, suyo, cj.nombre);
    }
    if (def.caSinArmadura && (o.puesto as Puesto | null)?.armadura)
      throw new ErrorHerramienta(`${o.nombre} lleva armadura: ${cj.nombre} no le sirve.`);
    await guardarEfectos(c, o.id, con(efectosDe(o)));
    afecta.push(o.nombre);
  }
  return { afecta: afecta.length ? afecta : "a nadie", ...(salvaciones.length && { salvaciones }) };
}

/** Cosecha sombría (Nigromancia): al matar con un conjuro se cura el doble de su nivel; el triple, si es de su escuela. */
export async function cosechaSombria(c: Contexto, pj: Record<string, unknown>, con: string | undefined) {
  const cj = buscarConjuro(con ?? "");
  if (!cj?.nivel || !tieneSubclase(pj as never, "mago", "Escuela de Nigromancia", 2)) return "";
  const espacio = efectosDe(pj).este_turno?.conjuros?.findLast((x) => x.nombre === cj.nombre)?.espacio;
  const cura = Math.max(cj.nivel, espacio ?? 0) * (cj.escuela === "nigromancia" ? 3 : 2);
  const v = vidaDe((await personaje(c, pj.nombre as string)) as never);
  if (v.estado !== "consciente" || v.pv >= v.pvMax) return "";
  await guardarVida(c, pj.id as string, curar(v, cura));
  return ` · Cosecha sombría: recupera ${Math.min(cura, v.pvMax - v.pv)} PV`;
}

/** Lo que hacen, además del daño, los extras que eligió el jugador al pegar. Va antes de descontar el daño. */
export async function efectosDelGolpe(
  c: Contexto,
  co: Combate,
  pj: Record<string, unknown>,
  objetivo: Participante,
  p: Extract<Pedido, { tipo: "danio" }>,
  extras: { id: string }[],
) {
  const notas: string[] = [];
  const yo = [...co.participantes.values()].find((x) => x.personajeId === pj.id);
  const competencia = bonoCompetencia(pj.nivel as number);
  const eligioEso = (id: string) => extras.some((x) => x.id === id);
  if (eligioEso("dado_guardado")) {
    const ef = { ...efectosDe(pj) };
    delete ef.dado_danio;
    await guardarEfectos(c, pj.id as string, ef);
    pj.efectos = ef;
  }
  if (eligioEso("sintonia_lobo")) {
    if (indiceTamanio(objetivo.tamanio) <= indiceTamanio("grande")) {
      await anotarEnElTurno(c, co, pj, (t) => ({
        otras: [...(t.otras ?? []), { que: "tumbar como un lobo", adicional: true }],
      }));
      if (!objetivo.datos?.inmune_condiciones?.includes("derribado"))
        await guardarCondiciones(c, objetivo, [...new Set([...objetivo.condiciones, "derribado"])]);
      notas.push(`${objetivo.nombre} cae al piso`);
    }
  }
  const nombre = extras.find((x) => x.id.startsWith("maniobra_"))?.id.slice("maniobra_".length);
  const m = nombre ? MANIOBRAS_DE_GOLPE[nombre] : undefined;
  if (nombre === "Ataque de barrido") {
    const otro = vecinoDe(co, objetivo);
    if (otro && (p.total ?? 0) >= otro.ca) {
      const r = await daniar(
        c,
        co,
        otro,
        entero(c.rng, 1, superioridad(pj as never)!.caras),
        p.tipoDanio,
        false,
      );
      notas.push(`el barrido alcanza a ${otro.nombre}: ${r.danio} de daño${enPie(otro) ? "" : ", cae"}`);
    } else notas.push("el barrido no alcanza a nadie más");
  } else if (m) {
    const s = m.salva
      ? await salvaEnemigo(c, objetivo, m.salva, cdDeManiobra(quienDe(pj), competencia))
      : null;
    if (s) notas.push(s.texto);
    if (!s?.pasa) {
      if (m.condicion === "derribado") {
        if (!objetivo.datos?.inmune_condiciones?.includes("derribado"))
          await guardarCondiciones(c, objetivo, [...new Set([...objetivo.condiciones, "derribado"])]);
        notas.push("cae al piso");
      } else if (m.condicion) {
        const atributo = m.salva!;
        const pone = { condicion: m.condicion, atributo, cd: 0, conjuro: null, ...comoDura("un_turno") };
        const entra = await dejarCondicion(c, co, objetivo, pone, pj.id as string);
        notas.push(entra ? `queda ${m.condicion} hasta el final de su próximo turno` : "es inmune");
      }
      if (m.empuja) notas.push(`lo empuja ${await alejar(c, co, objetivo, yo?.pos ?? null, m.empuja)} pies`);
      if (m.marca && yo) await guardarEfectosDe(c, objetivo, { ...objetivo.efectos, [m.marca]: yo.id });
      if (!m.condicion && !m.empuja) notas.push(m.que.replace(/^si falla [^,]+, /, ""));
    }
  }
  // Golpe de rayo (Tempestad 6): el relámpago empuja 10 pies.
  if (
    p.tipoDanio === "relampago" &&
    tieneSubclase(pj as never, "clerigo", "Dominio de la Tempestad", 6) &&
    indiceTamanio(objetivo.tamanio) <= indiceTamanio("grande")
  )
    notas.push(`el rayo lo empuja ${await alejar(c, co, objetivo, yo?.pos ?? null, 10)} pies`);
  // Golpe mortal (Asesino 17): un sorprendido que falla Constitución recibe el doble.
  let doble = false;
  if (objetivo.efectos.sorprendido && tieneSubclase(pj as never, "picaro", "Asesino", 17)) {
    const s = await salvaEnemigo(c, objetivo, "con", cdDe(quienDe(pj), "des"));
    doble = !s.pasa;
    notas.push(`Golpe mortal, ${s.texto}${doble ? ": el doble de daño" : ""}`);
  }
  return { doble, notas };
}

/** El jugador tira el daño de su área: lo recibe cada enemigo según su salvación, y salvan los aliados en medio. */
export async function tirarArea(c: Contexto, pj: Record<string, unknown>, p: PedidoArea, maximo: boolean) {
  const co = await activo(c);
  const adepto = esAdepto(pj, p.con, p.tipoDanio);
  const t = tirar(p.danio, c.rng);
  const sueltos = t.dados.map((d) =>
    maximo ? { ...d, valor: d.caras } : adepto && d.valor === 1 ? { ...d, valor: 2 } : d,
  );
  const total = Math.max(0, t.modificador + sueltos.reduce((n, d) => n + d.valor, 0));
  const yo = [...co.participantes.values()].find((x) => x.personajeId === pj.id);
  const quedan: string[] = [];
  let cayo = false;
  for (const x of p.objetivos) {
    const o = co.participantes.get(x.id);
    if (!o || !enPie(o)) continue;
    const bruto = !x.pasa ? total : p.siPasa === "mitad" ? Math.floor(total / 2) : 0;
    const r = bruto ? await daniar(c, co, o, bruto, p.tipoDanio, false, adepto) : { danio: 0, fase: null };
    let queda = enPie(o) ? "" : ", cae";
    if (!enPie(o)) cayo = true;
    else if (!x.pasa && p.condicion)
      queda = (await dejarCondicion(c, co, o, p.condicion, pj.id as string))
        ? `, queda ${p.condicion.condicion}`
        : `, es inmune a quedar ${p.condicion.condicion}`;
    if (
      r.danio &&
      enPie(o) &&
      p.tipoDanio === "relampago" &&
      tieneSubclase(pj as never, "clerigo", "Dominio de la Tempestad", 6) &&
      indiceTamanio(o.tamanio) <= indiceTamanio("grande")
    )
      await alejar(c, co, o, yo?.pos ?? null, 10);
    quedan.push(
      `${o.nombre} ${r.danio}${x.pasa ? " (aguantó)" : ""}${queda}${r.fase ? ` · ¡${r.fase}!` : ""}`,
    );
  }
  for (const nombre of p.aliados) {
    const o = await personaje(c, nombre);
    const s = await pedirSalvacion(c, co, o, {
      ...p.salvacion,
      contra: p.con,
      danio: `${total}`,
      tipo: p.tipoDanio,
      siPasa: p.siPasa,
      condicion: p.condicion?.condicion,
      ...(p.condicion?.zona && { dura: { turnos: p.condicion.turnos, zona: p.condicion.zona } }),
      conjuro: !!buscarConjuro(p.con),
    });
    quedan.push(s.texto ?? `${nombre} tira su salvación`);
  }
  return { total, dados: sueltos, fijo: t.modificador, quedan, cayo, fin: await verFin(c, co) };
}

export const casillaDe = (texto: string): Casilla | null => {
  const m = /^([a-z])(\d{1,2})$/i.exec(texto.trim());
  return m ? { x: m[1]!.toUpperCase().charCodeAt(0) - 65, y: Number(m[2]) - 1 } : null;
};

export const HERRAMIENTAS_AREA = [
  herramienta(
    "hacer_salvar",
    "En combate, algo obliga a salvar a uno o a varios: un conjuro (Bola de fuego, Manos ardientes, Inmovilizar persona), un aliento, un frasco, el poder de un enemigo. El sistema tira la salvación de cada enemigo y aplica el daño y la condición; a los personajes alcanzados se la pide a sus jugadores. Si el que lo hace es un personaje, la CD sale de su hoja y el daño lo tira él, una vez para todos: pedíselo y terminá ahí. El conjuro se lanza antes, con lanzar_conjuro. No lo uses para los rasgos de usar_rasgo ni para los conjuros que ya resuelve lanzar_conjuro con 'sobre'.",
    z.object({
      de: z.string().min(1).describe("Quien lo hace, tal como figura en el combate"),
      con: z.string().min(1).max(80).describe("Qué usa: el conjuro como figura en su hoja, 'aliento'…"),
      contra: z.array(z.string().min(1)).max(20).optional().describe("A quiénes, por nombre"),
      centro: z
        .string()
        .min(1)
        .max(60)
        .optional()
        .describe(
          "En vez de 'contra', un área redonda: su centro (una casilla como 'D5', o el nombre de alguien) con radio_pies. Alcanza a todos los que estén ahí, también a los aliados. Para un cono o una línea pasá los nombres en 'contra'",
        ),
      radio_pies: z.number().int().min(5).max(150).optional(),
      excepto: z
        .array(z.string().min(1))
        .max(10)
        .optional()
        .describe("Los que quedan a salvo (Esculpir conjuros, Conjuro cuidadoso)"),
      salvacion: z.enum(ATRIBUTOS),
      dados: dados.optional().describe("El daño del conjuro con ese espacio, sin sumarle nada: '8d6'"),
      tipo: z.enum(TIPOS_DANIO).optional(),
      si_pasa: z.enum(["mitad", "nada"]).default("mitad").describe("Qué daño recibe el que la pasa"),
      condicion: z.enum(CONDICIONES).optional().describe("Cómo queda el que la falla"),
      dura: z
        .enum(["repite", "un_turno", "minuto"])
        .default("repite")
        .describe(
          "La condición: repite (salva de nuevo al final de cada turno suyo), un_turno (hasta el final del próximo) o minuto (o hasta que lo lastimen)",
        ),
      cd: z
        .number()
        .int()
        .min(5)
        .max(30)
        .optional()
        .describe("Solo si es de un enemigo o de un objeto; la de los conjuros sale de la hoja"),
      modo: z.enum(["normal", "ventaja", "desventaja"]).default("normal").describe("De esas salvaciones"),
    }),
    async (c, e) => {
      const co = await activo(c);
      const de = buscar(co, e.de);
      if (!enPie(de)) throw new ErrorHerramienta(`${de.nombre} no está en pie.`);
      if (!e.dados && !e.condicion)
        throw new ErrorHerramienta("Pasá qué hace: 'dados' con su 'tipo', 'condicion', o los dos.");
      if (e.dados && !e.tipo) throw new ErrorHerramienta("Pasá el tipo de daño, en 'tipo'.");

      // A quiénes alcanza.
      const porCentro = e.centro !== undefined;
      if (porCentro && !e.radio_pies) throw new ErrorHerramienta("Con 'centro' pasá radio_pies.");
      const casilla = porCentro ? (casillaDe(e.centro!) ?? buscar(co, e.centro!).pos) : null;
      const aSalvo = (e.excepto ?? []).map((n) => buscar(co, n).id);
      const alcanza = new Set((e.contra ?? []).map((n) => buscar(co, n)));
      if (casilla)
        for (const x of co.participantes.values())
          if (
            x.pos &&
            distanciaPies(x.pos, casilla) <= e.radio_pies! &&
            !(x === de && distanciaPies(x.pos, casilla) === 0)
          )
            alcanza.add(x);
      const objetivos = [...alcanza].filter(
        (x) => !aSalvo.includes(x.id) && (enPie(x) || x.estado === "inconsciente"),
      );
      if (!objetivos.length)
        throw new ErrorHerramienta(
          "No alcanza a nadie: pasá los nombres en 'contra', o centro y radio_pies.",
        );
      const pj = de.personajeId ? await personaje(c, de.nombre) : null;
      const cj = buscarConjuro(nombreDeConjuro(e.con));
      if (cj && zonasDe(co).some((x) => x.conjuro === cj.nombre && x.de === de.id))
        throw new ErrorHerramienta(
          `${cj.nombre} está en el mapa: el sistema hace salvar solo a quien lo pisa. No hace falta nada.`,
        );
      // Los que están detrás de un Globo o en un Campo antimagia ni se enteran.
      const protegidos = cj ? objetivos.filter((o) => loFrena(co, de, o.pos, cj.nombre)) : [];
      if (cj && protegidos.length === objetivos.length) verQueLlega(co, de, objetivos[0]!, cj.nombre);
      let cd = e.cd;
      let siPasa = e.si_pasa;
      let danio = e.dados?.replace(/\s/g, "");
      let emboscada = false;
      if (pj) {
        if (
          cj &&
          (pj.conjuros as string[]).some((x) => buscarConjuro(nombreDeConjuro(x))?.nombre === cj.nombre)
        ) {
          cd = cdDelConjuro(pj, cj);
          emboscada = await usarLanzado(c, co, de, pj, cj);
          if (danio) danio = danioDeConjuro(pj, cj.nombre, danio, e.tipo!);
          // Truco potente (Evocación 6): el que aguanta un truco recibe igual la mitad.
          if (cj.nivel === 0 && enClase(pj as never, "mago").srd && enClase(pj as never, "mago").nivel >= 6)
            siPasa = "mitad";
        } else if (/aliento/i.test(e.con) && /drac[oó]nid|dragonborn/i.test(pj.raza as string)) {
          cd = cdDe(quienDe(pj), "con");
          await gastarAccion(c, pj, "usar su aliento");
        } else if (await usarDisciplina(c, co, pj, e.con)) {
          cd = cdDe(quienDe(pj), "sab");
        } else {
          await verExtra(c, pj, e.con);
          await gastarAccion(c, pj, `usar ${e.con}`);
          if (!cd) throw new ErrorHerramienta(`Pasá la CD de ${e.con}, en 'cd'.`);
        }
      } else if (!cd) throw new ErrorHerramienta(`Pasá la CD, en 'cd' (10 a 14 para un enemigo común).`);

      const pone: Pone | undefined = e.condicion && {
        condicion: e.condicion,
        atributo: e.salvacion,
        cd: cd!,
        conjuro: cj?.concentracion ? cj.nombre : null,
        ...comoDura(e.dura),
      };
      const r = await salvanTodos(c, co, e, {
        de,
        pj,
        cj: cj ?? null,
        cd: cd!,
        siPasa,
        danio,
        emboscada,
        pone,
        objetivos: objetivos.filter((o) => !protegidos.includes(o)),
        desde: casilla ?? de.pos,
      });
      return { ...r, ...(protegidos.length && { no_les_llega: protegidos.map((o) => o.nombre) }) };
    },
  ),
];

/**
 * Esos `objetivos` salvan: los enemigos en el acto y los personajes desde su panel. El daño lo tira el que lo hizo,
 * si es un personaje, una vez para todos.
 */
export async function salvanTodos(
  c: Contexto,
  co: Combate,
  e: { con: string; salvacion: Atributo; tipo?: string; condicion?: Condicion; modo: Modo },
  x: {
    de: Participante;
    pj: Record<string, unknown> | null;
    cj: Conjuro | null;
    cd: number;
    siPasa: "mitad" | "nada";
    danio: string | undefined;
    emboscada: boolean;
    pone: Pone | undefined;
    objetivos: Participante[];
    desde: Casilla | null;
  },
) {
  const { de, pj, cj, cd, siPasa, danio, emboscada, pone, desde } = x;
  // Las criaturas del grupo salvan en el acto, como los enemigos.
  const enemigos = x.objetivos.filter((o) => !o.personajeId);
  const personajes = x.objetivos.filter((o) => o.personajeId);
  const salvaciones: string[] = [];
  const resultado: { id: string; nombre: string; pasa: boolean }[] = [];
  for (const o of enemigos) {
    const s = await salvaEnemigo(c, o, e.salvacion, cd!, {
      modo: combinarModos(e.modo, emboscada ? "desventaja" : "normal"),
      cobertura: desde && o.pos ? cobertura(co.mapa, desde, o.pos, []) : 0,
      ...(pj && cj && { conjuroDe: pj.id as string }),
    });
    salvaciones.push(s.texto);
    resultado.push({ id: o.id, nombre: o.nombre, pasa: s.pasa });
  }
  const nota = {
    salvacion: `${NOMBRE_ATRIBUTO[e.salvacion]} CD ${cd}`,
    ...(salvaciones.length && { salvaciones }),
  };

  // Lo tira el jugador, una vez para todos.
  if (pj && danio) {
    const tempestad =
      ["trueno", "relampago"].includes(e.tipo!) &&
      tieneSubclase(pj as never, "clerigo", "Dominio de la Tempestad", 2);
    await pedirTirada(c, pj.id as string, {
      tipo: "area",
      con: cj?.nombre ?? e.con,
      danio,
      tipoDanio: e.tipo!,
      siPasa,
      objetivos: resultado,
      aliados: personajes.map((x) => x.nombre),
      salvacion: { atributo: e.salvacion, cd: cd! },
      ...(pone && { condicion: pone }),
      ...(tempestad && {
        extras: [
          {
            id: "ira_destructiva",
            texto: "Ira destructiva: el daño máximo (gasta Canalizar divinidad)",
            dados: "0",
            recurso: "canalizar_divinidad",
          },
        ],
      }),
    });
    return {
      ...nota,
      pendiente: `${pj.nombre} tira el daño desde su panel, una vez para todos: pedíselo y terminá la narración.`,
    };
  }
  const total = danio ? Math.max(0, tirar(danio, c.rng).total) : 0;
  const quedan: string[] = [];
  for (const r of resultado) {
    const o = co.participantes.get(r.id)!;
    const bruto = !r.pasa ? total : siPasa === "mitad" ? Math.floor(total / 2) : 0;
    if (bruto) quedan.push(`${o.nombre}: ${(await daniar(c, co, o, bruto, e.tipo!, false)).danio} de daño`);
    if (!r.pasa && pone && enPie(o))
      quedan.push(
        (await dejarCondicion(c, co, o, pone, (pj?.id as string | undefined) ?? null))
          ? `${o.nombre} queda ${pone.condicion}`
          : `${o.nombre} es inmune: no queda ${pone.condicion}`,
      );
  }
  const tiran: string[] = [];
  for (const o of personajes) {
    const s = await pedirSalvacion(c, co, await personaje(c, o.nombre), {
      atributo: e.salvacion,
      cd: cd!,
      contra: cj?.nombre ?? e.con,
      danio: `${total}`,
      tipo: e.tipo ?? "fuerza",
      siPasa,
      condicion: e.condicion,
      conjuro: !!cj,
      solo: x.objetivos.length === 1,
      ...(pone?.zona && { dura: { turnos: pone.turnos, zona: pone.zona } }),
      // Asesino de magos: ventaja contra los conjuros de quien tiene al lado.
      modo: combinarModos(
        e.modo,
        cj &&
          o.quien &&
          tieneDote(o.quien, "Asesino de magos") &&
          o.pos &&
          de.pos &&
          distanciaPies(o.pos, de.pos) <= 5
          ? "ventaja"
          : "normal",
      ),
    });
    if (s.tira) tiran.push(s.tira);
    else quedan.push(s.texto!);
  }
  const fin = await verFin(c, co);
  return {
    ...nota,
    ...(danio && { danio: `${total} ${e.tipo}` }),
    ...(quedan.length && { resultado: quedan }),
    ...(tiran.length && {
      pendiente: `Tiran su salvación desde el panel ${tiran.join(", ")}: pedíselo y terminá ahí. El sistema aplica lo que pase.`,
    }),
    ...(fin && { fin }),
  };
}

/** Ese conjuro ya lo lanzó en este turno (o lo sostiene): lo marca como resuelto. Devuelve si lo lanzó escondido. */
export async function usarLanzado(
  c: Contexto,
  co: Combate,
  de: Participante,
  pj: Record<string, unknown>,
  cj: Conjuro,
): Promise<boolean> {
  const ef = { ...efectosDe(pj) };
  const t = ef.este_turno?.clave === claveTurno(co) ? ef.este_turno : null;
  const i = t?.conjuros?.findIndex((x) => x.nombre === cj.nombre && !x.area) ?? -1;
  if (i < 0) {
    if (pj.concentracion === cj.nombre || (/reacci/i.test(cj.tiempo) && de.reaccion)) return false;
    throw new ErrorHerramienta(
      `${pj.nombre} todavía no lanzó ${cj.nombre} en este turno: primero lanzar_conjuro.`,
    );
  }
  const emboscada = !!t!.conjuros![i]!.emboscada;
  ef.este_turno = { ...t!, conjuros: t!.conjuros!.with(i, { ...t!.conjuros![i]!, area: true }) };
  await guardarEfectos(c, pj.id as string, ef);
  pj.efectos = ef;
  de.efectos = ef;
  return emboscada;
}
