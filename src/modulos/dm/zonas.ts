import "server-only";
import { z } from "zod";
import { buscarConjuro, nombreDeConjuro, type Conjuro } from "@/modulos/personajes";
import {
  calorDeZona,
  casillasDeZona,
  dadosDeZona,
  DIFICIL,
  distanciaPies,
  esPared,
  incluye,
  lineaDeVision,
  modificador,
  nombreCasilla,
  PARED,
  puedeActuar,
  tamanio,
  resolverAtaque,
  tieneRasgo,
  tirar,
  tirarDanio,
  ZONAS,
  type Casilla,
  type DefZona,
  type GolpeDeZona,
  type Mapa,
} from "@/modulos/reglas";
import {
  casillaDe,
  cdDelConjuro,
  dejarCondicion,
  modDe,
  pedirSalvacion,
  sacar,
  salvaEnemigo,
  salvanTodos,
  sacarCondicion,
  type DeSalvacion,
  type Pone,
} from "./area";
import {
  activo,
  alejar,
  buscar,
  claveTurno,
  condicionesDe,
  daniar,
  enPie,
  esEnemigo,
  gastarAccion,
  guardarExpiran,
  moverA,
  ocupadas,
  verFin,
  type Combate,
  type Expira,
  type Participante,
} from "./combate";
import { ErrorHerramienta, herramienta, personaje, type Contexto } from "./herramienta";

// Los conjuros que se quedan en el mapa (ver `ZONAS`): qué casillas ocupan ahora, qué cambian del terreno y de la
// vista, y qué le hacen a cada uno cuando entra, cuando empieza y cuando termina su turno ahí.

export type Zona = Extract<Expira, { tipo: "zona" }>;
export const zonasDe = (co: Combate) => co.expiran.filter((x): x is Zona => x.tipo === "zona");
export const defDe = (x: Zona): DefZona => {
  const d = ZONAS[x.conjuro]!;
  return d.luego && (x.turnos ?? 0) >= d.luego.turno ? { ...d, ...d.luego } : d;
};

/** Las casillas que ocupa ahora: la que sigue al lanzador se calcula desde donde esté. */
export function casillasDe(co: Combate, x: Zona): Casilla[] {
  const d = defDe(x);
  if (!d.sigue) return x.casillas;
  const pos = co.participantes.get(x.de)?.pos;
  if (!pos) return [];
  const hacia = x.hacia && { x: pos.x + x.hacia.x - x.centro.x, y: pos.y + x.hacia.y - x.centro.y };
  return casillasDeZona(d, { centro: pos, hacia, mas: x.mas }, co.base);
}

/** El Globo de invulnerabilidad o el Campo antimagia que no deja llegar ese conjuro a esa casilla; null si llega. */
export function loFrena(co: Combate, de: Participante, donde: Casilla | null, conjuro: string) {
  const nivel = buscarConjuro(nombreDeConjuro(conjuro))?.nivel ?? 5;
  return (
    zonasDe(co).find((x) => {
      const d = defDe(x);
      if (d.frena === undefined || x.conjuro === conjuro || nivel > d.frena + x.mas) return false;
      const ocupa = casillasDe(co, x);
      return incluye(ocupa, donde) && (!!d.antimagia || !incluye(ocupa, de.pos));
    })?.conjuro ?? null
  );
}
export function verQueLlega(co: Combate, de: Participante, a: Participante, conjuro: string) {
  const freno = loFrena(co, de, a.pos, conjuro);
  if (freno)
    throw new ErrorHerramienta(
      `${freno} protege a ${a.nombre}: ${conjuro} no le hace nada. Contalo y no le apliques el efecto.`,
    );
}
/** Está en un Campo antimagia: ni lanza conjuros ni su arma mágica cuenta como tal. */
export const sinMagia = (co: Combate, p: Participante) =>
  zonasDe(co).some((x) => defDe(x).antimagia && incluye(casillasDe(co, x), p.pos));

/** Si a él le hace algo: no a los del bando del lanzador cuando elige, ni al que vuela si está en el piso. */
function leAfecta(co: Combate, x: Zona, p: Participante, donde = p.pos) {
  const d = defDe(x);
  const de = co.participantes.get(x.de);
  if (de && loFrena(co, de, donde, x.conjuro)) return false;
  if (d.soloEnemigos && de && esEnemigo(de) === esEnemigo(p)) return false;
  if (d.sigue && p.id === x.de) return false;
  if (d.suelo && p.datos?.velocidad_vuelo) return false;
  return !(d.veneno && p.datos?.inmunidades?.includes("veneno"));
}

/** El mapa con esas casillas cambiadas (lo que ya era pared sigue igual). */
const pintar = (m: Mapa, casillas: readonly Casilla[], con: string): Mapa => ({
  ...m,
  filas: m.filas.map((f, y) =>
    [...f].map((k, x) => (k !== PARED && incluye(casillas, { x, y }) ? con : k)).join(""),
  ),
});

/** Rehace el terreno y la vista con las zonas que hay: va cada vez que cambia alguna. */
export function aplicarZonas(co: Combate) {
  co.mapa = co.base;
  co.paraVer = { comun: co.base, diablo: co.base };
  co.tapadas = { comun: [], diablo: [] };
  for (const x of zonasDe(co)) {
    const d = defDe(x);
    if (d.sigue) continue;
    if (d.cierra) co.mapa = pintar(co.mapa, x.casillas, PARED);
    else if (d.dificil) co.mapa = pintar(co.mapa, x.casillas, DIFICIL);
    if (!d.tapa) continue;
    for (const ojos of d.oscura ? (["comun"] as const) : (["comun", "diablo"] as const)) {
      co.paraVer[ojos] = pintar(co.paraVer[ojos], x.casillas, PARED);
      co.tapadas[ojos] = [...co.tapadas[ojos], ...x.casillas];
    }
  }
}

/** Qué ojos usa: los del brujo con Vista del diablo atraviesan la oscuridad mágica. */
export const ojosDe = (p: Participante) =>
  p.quien && tieneRasgo(p.quien, /vista del diablo|devil.?s sight/) ? "diablo" : "comun";

/** Lo que frena a `p` además del terreno: por casilla, el doble (`lentas`) o cuatro veces más (`trabadas`). */
export function frenosDe(co: Combate, p: Participante) {
  const suyas = zonasDe(co).filter((x) => leAfecta(co, x, p));
  return {
    lentas: suyas.filter((x) => defDe(x).sigue && defDe(x).dificil).flatMap((x) => casillasDe(co, x)),
    trabadas: suyas.filter((x) => defDe(x).trabada).flatMap((x) => x.casillas),
  };
}

/** Si entre los dos hay una zona de esas: ni él ni el otro están adentro, pero la línea la cruza. */
const cruza = (co: Combate, a: Casilla | null, b: Casilla | null, cual: (d: DefZona) => boolean) =>
  !!a &&
  !!b &&
  zonasDe(co).some(
    (x) =>
      cual(defDe(x)) &&
      (!lineaDeVision(pintar(co.base, x.casillas, PARED), a, b) ||
        incluye(x.casillas, a) !== incluye(x.casillas, b)) &&
      lineaDeVision(co.base, a, b),
  );
/** El viento que desvía las flechas de `a` a `b`: un muro en medio, o la tormenta que tienen encima. null si nada. */
export const vientoEnMedio = (co: Combate, a: Participante, b: Participante) =>
  cruza(co, a.pos, b.pos, (d) => !!d.viento)
    ? "El Muro de viento"
    : (zonasDe(co).find(
        (x) => defDe(x).vendaval && (incluye(x.casillas, a.pos) || incluye(x.casillas, b.pos)),
      )?.conjuro ?? null);
export const cuchillasEnMedio = (co: Combate, a: Participante, b: Participante) =>
  cruza(co, a.pos, b.pos, (d) => !!d.cubre);
export const enSilencio = (co: Combate, p: Participante) =>
  zonasDe(co).some((x) => defDe(x).silencio && incluye(x.casillas, p.pos));

/** Le aplica lo que hace la zona. Devuelve qué pasó, en palabras; "" si nada. */
async function pega(c: Contexto, co: Combate, x: Zona, p: Participante, g: GolpeDeZona): Promise<string> {
  const de = co.participantes.get(x.de);
  const dados = dadosDeZona(g, x.mas);
  const total = dados ? Math.max(0, tirar(dados, c.rng).total) : 0;
  const tipo = g.tipo ?? "fuerza";
  // Al que ya está así no hace falta volver a pedirle.
  const condicion = g.condicion && !p.condiciones.includes(g.condicion) ? g.condicion : undefined;
  // Los tentáculos aprietan al que ya tienen: sin salvar.
  const apretado = g.condicion === "restringido" && !condicion && total > 0;
  if (g.dice) {
    if (x.salvaron?.includes(p.id)) return "";
    x.salvaron = [...(x.salvaron ?? []), p.id];
  }
  if (!total && !condicion && !g.empuja && !g.dice) return "";
  const pone: Pone | null = condicion
    ? {
        condicion,
        atributo: g.atributo!,
        cd: x.cd,
        conjuro: null,
        turnos: g.unTurno ? 0 : (g.turnos ?? HASTA_QUE_SE_VAYA),
        zona: x.conjuro,
      }
    : null;
  let hecho = 0;
  let texto: string;
  if (!g.atributo || apretado || !p.personajeId) {
    const s =
      g.atributo && !apretado
        ? await salvaEnemigo(c, p, g.atributo, x.cd, { conjuroDe: de?.personajeId ?? undefined })
        : null;
    const bruto = !s?.pasa ? total : g.siPasa === "mitad" ? Math.floor(total / 2) : 0;
    if (bruto) hecho = (await daniar(c, co, p, bruto, tipo, false)).danio;
    let queda = enPie(p) ? "" : ", cae";
    if (!s?.pasa && pone && enPie(p) && (await dejarCondicion(c, co, p, pone, null)))
      queda += `, queda ${pone.condicion}`;
    if (!s?.pasa && g.empuja && enPie(p))
      queda += `, lo empuja ${await alejar(c, co, p, de?.pos ?? null, g.empuja)} pies`;
    if (!s?.pasa && g.dice) queda += `, ${g.dice}`;
    texto = `${x.conjuro}: ${s ? s.texto : p.nombre}${total ? `, ${hecho} de daño ${tipo}` : ""}${queda}`;
  } else {
    const s = await pedirSalvacion(c, co, await personaje(c, p.nombre), {
      atributo: g.atributo,
      cd: x.cd,
      contra: x.conjuro,
      danio: `${total}`,
      tipo,
      siPasa: g.siPasa ?? "nada",
      conjuro: true,
      enemigo: true,
      ...(pone && { condicion, dura: { turnos: pone.turnos, zona: x.conjuro } }),
    });
    hecho = total;
    texto =
      s.texto ??
      `${x.conjuro}: ${p.nombre} tira su salvación (ya le apareció el botón, no lo esperes)${g.empuja ? `; si falla, retrocede ${g.empuja} pies: movelo vos` : ""}`;
  }
  // Se gasta: el guardián se va al hacer 60 de daño; el cordón, con su última flecha.
  if (x.queda !== undefined) {
    x.queda -= defDe(x).tope ? hecho : 1;
    if (x.queda <= 0) {
      await sacarZonas(c, co, [x]);
      return `${texto}. ${x.conjuro} se agota`;
    }
  }
  return texto;
}

const HASTA_QUE_SE_VAYA = 9999;

/** Las zonas en las que lo agarra ese momento de su turno, con lo que le hacen. */
function queLeHacen(co: Combate, p: Participante, cuando: "empezar" | "terminar") {
  return zonasDe(co).flatMap((x) => {
    const d = defDe(x);
    const g = d[cuando];
    if (!p.pos || !leAfecta(co, x, p)) return [];
    if (cuando === "empezar" && d.cerca && x.casillas.some((k) => distanciaPies(k, p.pos!) <= d.cerca!.pies))
      return [{ x, g: d.cerca.golpe }];
    if (!g) return [];
    const donde = cuando === "terminar" && x.calor ? [...x.casillas, ...x.calor] : casillasDe(co, x);
    return incluye(donde, p.pos) ? [{ x, g }] : [];
  });
}

const vive = (p: Participante) => (p.personajeId ? p.estado !== "muerto" : enPie(p));

/** Empieza o termina su turno donde está. `turno` identifica el turno, para no pegarle dos veces lo de entrar. */
export async function tocanZonas(
  c: Contexto,
  co: Combate,
  p: Participante,
  cuando: "empezar" | "terminar",
  turno: string,
): Promise<string[]> {
  const textos: string[] = [];
  for (const { x, g } of queLeHacen(co, p, cuando)) {
    if (!vive(p) || !co.expiran.includes(x)) continue;
    if (cuando === "empezar") {
      anotar(x, turno, p.id);
      await guardarExpiran(c, co);
    }
    textos.push(await pega(c, co, x, p, g));
  }
  if (textos.length) await guardarExpiran(c, co);
  return textos.filter(Boolean);
}

function anotar(x: Zona, turno: string, id: string) {
  x.ya = { turno, ids: [...(x.ya?.turno === turno ? x.ya.ids : []), id] };
}

/** Lo que le hacen las zonas al pasar de `aca` a `prox`: por entrar, o por cada casilla. */
export function alPisar(co: Combate, p: Participante, aca: Casilla | null, prox: Casilla) {
  const turno = claveTurno(co);
  return zonasDe(co).flatMap((x) => {
    const d = defDe(x);
    if (!(d.entrar || d.paso) || !leAfecta(co, x, p, prox)) return [];
    const donde = casillasDe(co, x);
    if (!incluye(donde, prox)) return [];
    const yaEntro = incluye(donde, aca) || (x.ya?.turno === turno && x.ya.ids.includes(p.id));
    const g = d.paso ?? (yaEntro ? null : d.entrar!);
    return g ? [{ x, g }] : [];
  });
}

/** Aplica lo de `alPisar` (ya está en la casilla). Devuelve los textos y si ahí se frena. */
export async function pisar(
  c: Contexto,
  co: Combate,
  p: Participante,
  toca: ReturnType<typeof alPisar>,
): Promise<{ textos: string[]; frena: boolean }> {
  const textos: string[] = [];
  let frena = false;
  for (const { x, g } of toca) {
    if (!enPie(p) || !co.expiran.includes(x)) continue;
    anotar(x, claveTurno(co), p.id);
    const t = await pega(c, co, x, p, g);
    if (t) textos.push(t);
    // El personaje que puede quedar atrapado tira antes de seguir; al enemigo ya se le sabe.
    if (g.condicion && p.personajeId && t) frena = true;
  }
  if (toca.length) await guardarExpiran(c, co);
  return {
    textos,
    frena: frena || !enPie(p) || ["restringido", "derribado"].some((k) => p.condiciones.includes(k)),
  };
}

/** Empieza el turno del que las lanzó: la nube se aleja y se apagan las que ya cumplieron su tiempo. */
export async function avanzanZonas(c: Contexto, co: Combate, p: Participante, ronda: number) {
  const textos: string[] = [];
  const suyas = zonasDe(co).filter((x) => x.de === p.id);
  const vencen = suyas.filter((x) => x.hasta !== undefined && ronda >= x.hasta);
  for (const x of suyas) {
    const d = defDe(x);
    if (vencen.includes(x) || !d.deriva || !p.pos) continue;
    const n = d.deriva / 5;
    const centro = {
      x: x.centro.x + n * Math.sign(x.centro.x - p.pos.x),
      y: x.centro.y + n * Math.sign(x.centro.y - p.pos.y),
    };
    const { ancho, alto } = tamanio(co.base);
    // Contra una pared o el borde se queda.
    if (centro.x < 0 || centro.y < 0 || centro.x >= ancho || centro.y >= alto || esPared(co.base, centro))
      continue;
    Object.assign(x, { centro, casillas: casillasDeZona(d, { centro, mas: x.mas }, co.base) });
    textos.push(`${x.conjuro} avanza ${d.deriva} pies, hasta ${nombreCasilla(centro)}`);
  }
  if (textos.length) {
    aplicarZonas(co);
    await guardarExpiran(c, co);
  }
  for (const x of vencen) {
    textos.push(`${x.conjuro} se termina`);
    if (x.concentracion && p.personajeId)
      await c.tx`update personaje set concentracion = null where id = ${p.personajeId} and concentracion = ${x.conjuro}`;
  }
  await sacarZonas(c, co, vencen);
  for (const x of suyas) if (co.expiran.includes(x)) textos.push(...(await enSuTurno(c, co, x, p)));
  return textos.filter(Boolean);
}

/** Lo que hace la zona en cada turno del que la lanzó: el mastín muerde, la tormenta empeora. */
async function enSuTurno(c: Contexto, co: Combate, x: Zona, p: Participante): Promise<string[]> {
  const antes = defDe(x);
  if (!antes.porTurno && !antes.muerde) return [];
  x.turnos = (x.turnos ?? 0) + 1;
  const d = defDe(x);
  if (d !== antes) aplicarZonas(co);
  await guardarExpiran(c, co);
  const lejos = (o: Participante) => distanciaPies(x.centro, o.pos!);
  const enemigos = [...co.participantes.values()]
    .filter((o) => o.pos && enPie(o) && esEnemigo(o) !== esEnemigo(p) && leAfecta(co, x, o))
    .sort((a, b) => lejos(a) - lejos(b));
  if (d.muerde) {
    if (p.pos && distanciaPies(x.centro, p.pos) > 100) {
      await sacarZonas(c, co, [x]);
      return [`${x.conjuro} se desvanece: ${p.nombre} se alejó demasiado`];
    }
    const o = enemigos.find((k) => lejos(k) <= 5);
    if (!o) return [];
    // Pega con el bono de conjuros del que lo trajo: su CD menos 8.
    const t = resolverAtaque({ bonoAtaque: x.cd - 8, ca: o.ca, rng: c.rng });
    if (!t.impacta) return [`${x.conjuro} le tira un mordisco a ${o.nombre} y falla`];
    const { total } = tirarDanio(d.muerde.dados, t.critico, c.rng);
    const { danio } = await daniar(c, co, o, total, d.muerde.tipo, t.critico);
    return [`${x.conjuro} muerde a ${o.nombre}: ${danio} de daño ${d.muerde.tipo}${enPie(o) ? "" : ", cae"}`];
  }
  const g = d.porTurno![Math.min(x.turnos, d.porTurno!.length) - 1]!;
  const alcanza = g.maximo
    ? enemigos.filter((o) => incluye(x.casillas, o.pos)).slice(0, g.maximo)
    : [...co.participantes.values()].filter(
        (o) => vive(o) && incluye(x.casillas, o.pos) && leAfecta(co, x, o),
      );
  const textos: string[] = [];
  for (const o of alcanza) if (co.expiran.includes(x)) textos.push(await pega(c, co, x, o, g));
  return textos;
}

/** Se van del mapa, con las condiciones que sostenían. */
export async function sacarZonas(c: Contexto, co: Combate, cuales: Zona[]) {
  if (!cuales.length) return;
  co.expiran = co.expiran.filter((x) => !cuales.includes(x as Zona));
  aplicarZonas(co);
  await guardarExpiran(c, co);
  await soltarDeZonas(c, co);
}

/** Lo que tenía atrapado una zona que ya no está. */
export async function soltarDeZonas(c: Contexto, co: Combate) {
  const quedan = zonasDe(co).map((x) => x.conjuro);
  await sacar(
    c,
    co,
    co.expiran.filter(
      (x): x is DeSalvacion => x.tipo === "salvacion" && !!x.zona && !quedan.includes(x.zona),
    ),
  );
}

/** La zona que lo tiene atrapado; null si ninguna. */
export function loAtrapa(co: Combate, p: Participante) {
  const suya = co.expiran.find(
    (x): x is DeSalvacion =>
      x.tipo === "salvacion" && x.quien === p.id && !!x.zona && !!ZONAS[x.zona]?.escapa,
  );
  return suya && p.condiciones.includes(suya.condicion)
    ? { zona: suya.zona!, condicion: suya.condicion, cd: suya.cd, con: ZONAS[suya.zona!]!.escapa! }
    : null;
}

/** El enemigo atrapado que no llega a nadie usa su acción para zafarse. null si no está atrapado. */
export async function seZafa(c: Contexto, co: Combate, p: Participante) {
  const a = loAtrapa(co, p);
  if (!a) return null;
  const d = tirar("1d20", c.rng).total;
  const total = d + Math.max(...a.con.map((k) => modDe(p, k)));
  const zafa = total >= a.cd;
  if (zafa) await sacarCondicion(c, co, p, a.condicion);
  return { usa_su_accion: p.nombre, para: `zafarse de ${a.zona}`, sale: zafa };
}

/** El punto que dijo el DM: una casilla ("D5") o el nombre de alguien. */
function puntoDe(co: Combate, texto: string, para: string): Casilla {
  const { ancho, alto } = tamanio(co.base);
  const x = casillaDe(texto) ?? buscar(co, texto).pos;
  if (!x || x.x >= ancho || x.y < 0 || x.y >= alto)
    throw new ErrorHerramienta(`${texto} no es una casilla del mapa (${para}).`);
  return x;
}

export const DONDE = {
  donde: z
    .string()
    .min(1)
    .max(60)
    .optional()
    .describe(
      "En combate, un conjuro que se queda en el mapa (Telaraña, Rayo de luna, un muro…): dónde lo pone, una casilla ('D5') o el nombre de alguien. En un muro, una punta",
    ),
  hacia: z
    .string()
    .min(1)
    .max(60)
    .optional()
    .describe("La otra punta del muro, o hacia dónde sopla la Ráfaga de viento: casilla o nombre"),
  circulo: z
    .boolean()
    .default(false)
    .describe(
      "El muro va en círculo alrededor de 'donde' (Muro de fuego, de fuerza, de hielo, de espinas y Barrera de cuchillas)",
    ),
  lado: z
    .string()
    .min(1)
    .max(60)
    .optional()
    .describe("Muro de fuego: una casilla o alguien del lado que quema (sin decirlo, el de enfrente)"),
};
type Donde = { donde?: string; hacia?: string; circulo?: boolean; lado?: string };

/**
 * Pone la zona en el mapa y le hace a los que ya están ahí lo que hace al lanzarse. `pj`: el personaje que la lanzó
 * (tira el daño él); sin él, es de un enemigo o de un objeto, con su CD.
 */
export async function ponerZona(
  c: Contexto,
  co: Combate,
  de: Participante,
  cj: Conjuro,
  e: Donde,
  x: { mas: number; cd: number; pj: Record<string, unknown> | null },
) {
  const d = ZONAS[cj.nombre]!;
  if (!de.pos) throw new ErrorHerramienta("Este combate no tiene mapa: resolvelo con hacer_salvar.");
  const suyo = d.sigue || d.propio;
  if (!suyo && !e.donde)
    throw new ErrorHerramienta(
      `${cj.nombre} se queda en el mapa: decí dónde lo pone, en 'donde'${d.forma === "muro" ? " y la otra punta en 'hacia'" : ""}.`,
    );
  const centro = suyo ? de.pos : puntoDe(co, e.donde!, "'donde'");
  if (d.forma === "linea" && !e.hacia)
    throw new ErrorHerramienta(`Decí hacia dónde va ${cj.nombre}, en 'hacia'.`);
  if (d.forma === "muro" && !e.circulo && !e.hacia)
    throw new ErrorHerramienta(`Un muro va de 'donde' a 'hacia'${d.anillo ? " (o pasá circulo)" : ""}.`);
  if (e.circulo && !d.anillo) throw new ErrorHerramienta(`${cj.nombre} no se puede cerrar en círculo.`);
  const hacia =
    d.forma === "linea" || d.forma === "muro"
      ? e.hacia
        ? puntoDe(co, e.hacia, "'hacia'")
        : undefined
      : undefined;
  if (d.forma === "muro" && hacia && !e.circulo && distanciaPies(centro, hacia) + 5 > d.pies)
    throw new ErrorHerramienta(`${cj.nombre} mide hasta ${d.pies} pies (${d.pies / 5} casillas).`);
  const llega = /(\d+) pies/.exec(cj.alcance)?.[1];
  if (!suyo && llega && distanciaPies(de.pos, centro) > Number(llega))
    throw new ErrorHerramienta(
      `${cj.nombre} llega a ${llega} pies y ${nombreCasilla(centro)} está a ${distanciaPies(de.pos, centro)} de ${de.nombre}.`,
    );
  const lugar = { centro, hacia, circulo: !!e.circulo, mas: x.mas };
  const casillas = casillasDeZona(d, lugar, co.base);
  if (!casillas.length) throw new ErrorHerramienta(`Ahí no entra ${cj.nombre}: elegí otro lugar.`);
  if (d.vacio && [...co.participantes.values()].some((p) => vive(p) && incluye(casillas, p.pos)))
    throw new ErrorHerramienta(`${cj.nombre} no se puede poner donde hay alguien: elegí otras casillas.`);
  // Sin decir de qué lado quema, del contrario al lanzador.
  const enfrente = () => {
    const suyo = calorDeZona(d, lugar, de.pos!, co.base);
    const { ancho, alto } = tamanio(co.base);
    for (let i = 0; i < ancho * alto; i++) {
      const k = { x: i % ancho, y: Math.floor(i / ancho) };
      const otro = calorDeZona(d, lugar, k, co.base);
      if (otro.length && !incluye(casillas, k) && !incluye(otro, suyo[0] ?? null)) return otro;
    }
    return suyo;
  };
  const calor = !d.calor
    ? undefined
    : e.lado
      ? calorDeZona(d, lugar, puntoDe(co, e.lado, "'lado'"), co.base)
      : enfrente();
  const queda = d.tope ?? (d.usos && d.usos + (d.usosPorNivel ?? 0) * x.mas);
  const zona: Zona = {
    tipo: "zona",
    conjuro: cj.nombre,
    de: de.id,
    centro,
    ...(hacia && { hacia }),
    casillas,
    ...(calor?.length && { calor }),
    cd: x.cd,
    mas: x.mas,
    concentracion: cj.concentracion,
    ...(d.rondas && { hasta: co.ronda + d.rondas }),
    ...(queda && { queda }),
  };
  // Lanzarlo de nuevo reemplaza al suyo de antes.
  await sacarZonas(
    c,
    co,
    zonasDe(co).filter((y) => y.de === de.id && y.conjuro === cj.nombre),
  );
  const adentro = [...co.participantes.values()].filter(
    (p) => vive(p) && incluye(casillas, p.pos) && leAfecta(co, zona, p),
  );
  co.expiran = [...co.expiran, zona];
  aplicarZonas(co);
  await guardarExpiran(c, co);
  // Si la pared aparece donde hay alguien, lo corre a la casilla libre más cercana.
  const corridos: string[] = [];
  if (d.cierra)
    for (const p of [...co.participantes.values()].filter((o) => incluye(casillas, o.pos)))
      if (await correr(c, co, p)) corridos.push(`${p.nombre} queda en ${nombreCasilla(p.pos!)}`);

  const g = d.lanzar;
  const salva =
    !g || !adentro.length
      ? null
      : await salvanTodos(
          c,
          co,
          {
            con: cj.nombre,
            salvacion: g.atributo!,
            tipo: g.tipo,
            condicion: g.condicion,
            modo: "normal",
          },
          {
            de,
            pj: x.pj,
            cj,
            cd: x.cd,
            siPasa: g.siPasa ?? "nada",
            danio: dadosDeZona(g, x.mas) || undefined,
            emboscada: false,
            desde: centro,
            objetivos: adentro,
            pone: g.condicion && {
              condicion: g.condicion,
              atributo: g.atributo!,
              cd: x.cd,
              conjuro: null,
              turnos: HASTA_QUE_SE_VAYA,
              zona: cj.nombre,
            },
          },
        );
  return {
    en_el_mapa: `${cj.nombre} ocupa ${textoCasillas(casillas)}. El sistema aplica solo lo que hace cada turno, el terreno y la vista: no uses hacer_salvar para eso.`,
    ...(corridos.length && { corridos }),
    ...(adentro.length && { adentro: adentro.map((p) => p.nombre) }),
    ...(salva && { al_lanzarlo: salva }),
  };
}

async function correr(c: Contexto, co: Combate, p: Participante) {
  const { ancho, alto } = tamanio(co.mapa);
  const ocupa = ocupadas(co, p);
  const libre = Array.from({ length: ancho * alto }, (_, i) => ({ x: i % ancho, y: Math.floor(i / ancho) }))
    .filter((k) => !esPared(co.mapa, k) && !incluye(ocupa, k))
    .sort((a, b) => distanciaPies(a, p.pos!) - distanciaPies(b, p.pos!))[0];
  if (libre) await moverA(c, co, p, libre, 0);
  return !!libre;
}

/** "C3 a F6 (16 casillas)". */
export function textoCasillas(casillas: readonly Casilla[]) {
  if (!casillas.length) return "ninguna casilla";
  const xs = casillas.map((k) => k.x);
  const ys = casillas.map((k) => k.y);
  const a = nombreCasilla({ x: Math.min(...xs), y: Math.min(...ys) });
  const b = nombreCasilla({ x: Math.max(...xs), y: Math.max(...ys) });
  return a === b ? a : `de ${a} a ${b} (${casillas.length} casillas)`;
}

/** Los que ya sostenían algo que va con ellos (Espíritus guardianes) entran a la pelea con eso puesto. */
export async function zonasQueTraen(c: Contexto, co: Combate) {
  let hay = false;
  for (const p of co.participantes.values()) {
    if (!p.personajeId || !p.pos) continue;
    const pj = await personaje(c, p.nombre);
    const cj = pj.concentracion ? buscarConjuro(pj.concentracion) : null;
    if (!cj || !ZONAS[cj.nombre]?.sigue || ZONAS[cj.nombre]!.forma !== "radio") continue;
    // shortcut: no se guarda con qué espacio lo lanzó; vale el de su nivel.
    co.expiran.push({
      tipo: "zona",
      conjuro: cj.nombre,
      de: p.id,
      centro: p.pos,
      casillas: [],
      cd: cdDelConjuro(pj, cj),
      mas: 0,
      concentracion: true,
    });
    hay = true;
  }
  if (hay) await guardarExpiran(c, co);
}

export const HERRAMIENTAS_ZONAS = [
  herramienta(
    "zona",
    "Los conjuros que ya están en el mapa del combate (una nube, un muro, una telaraña). mover: el que lo lanzó lo corre a 'donde' (Rayo de luna, con su acción; Esfera flamígera, con la adicional) o cambia hacia dónde sopla la Ráfaga de viento ('hacia'). quitar: se disipa, o le abren un hueco (rompen un tramo del muro de hielo) si pasás 'donde'. quemar: prende fuego una Telaraña. poner: lo lanza un enemigo o sale de un pergamino u objeto (pasá su 'cd'); los de los personajes van con lanzar_conjuro. Lo que hace cada turno lo aplica solo el sistema.",
    z.object({
      accion: z.enum(["mover", "quitar", "quemar", "poner"]),
      conjuro: z.string().min(1).max(80),
      de: z.string().min(1).describe("Quién lo lanzó, tal como figura en el combate"),
      ...DONDE,
      cd: z.number().int().min(8).max(25).optional().describe("Poner: la CD para salvar"),
      nivel: z.number().int().min(1).max(9).optional().describe("Poner: con un espacio de más nivel"),
    }),
    async (c, e) => {
      const co = await activo(c);
      const de = buscar(co, e.de);
      const cj = buscarConjuro(nombreDeConjuro(e.conjuro));
      if (!cj || !ZONAS[cj.nombre])
        throw new ErrorHerramienta(`No se queda en el mapa. Los que sí: ${Object.keys(ZONAS).join(", ")}.`);
      if (e.accion === "poner") {
        if (!e.cd) throw new ErrorHerramienta("Pasá la CD, en 'cd'.");
        const r = await ponerZona(c, co, de, cj, e, {
          mas: Math.max(0, (e.nivel ?? cj.nivel) - cj.nivel),
          cd: e.cd,
          pj: null,
        });
        const fin = await verFin(c, co);
        return { ...r, ...(fin && { fin }) };
      }
      const x = zonasDe(co).find((y) => y.de === de.id && y.conjuro === cj.nombre);
      if (!x) throw new ErrorHerramienta(`${de.nombre} no tiene ${cj.nombre} en el mapa.`);
      const d = defDe(x);
      if (e.accion === "quitar" || e.accion === "quemar") {
        const donde = e.donde ? puntoDe(co, e.donde, "'donde'") : null;
        const pasa: string[] = [];
        if (e.accion === "quemar") {
          if (cj.nombre !== "Telaraña") throw new ErrorHerramienta(`${cj.nombre} no se prende fuego.`);
          // Cada tramo se quema en una ronda: 2d4 al que está ahí.
          for (const p of [...co.participantes.values()])
            if (vive(p) && incluye(donde ? [donde] : x.casillas, p.pos))
              pasa.push(await pega(c, co, x, p, { dados: "2d4", tipo: "fuego" }));
        }
        const casillas = donde ? x.casillas.filter((k) => !incluye([donde], k)) : [];
        if (casillas.length && !d.sigue) {
          x.casillas = casillas;
          aplicarZonas(co);
          await guardarExpiran(c, co);
        } else {
          await sacarZonas(c, co, [x]);
          if (x.concentracion && de.personajeId)
            await c.tx`update personaje set concentracion = null where id = ${de.personajeId} and concentracion = ${cj.nombre}`;
        }
        const fin = await verFin(c, co);
        return {
          [e.accion === "quemar" ? "se_quema" : "se_va"]: donde
            ? `${cj.nombre} en ${nombreCasilla(donde)}`
            : cj.nombre,
          ...(pasa.length && { pasa }),
          ...(fin && { fin }),
        };
      }
      if (!d.mueve) throw new ErrorHerramienta(`${cj.nombre} no se puede mover.`);
      if (!enPie(de) || !puedeActuar(condicionesDe(de)))
        throw new ErrorHerramienta(`${de.nombre} no está en condiciones de moverlo.`);
      if (d.sigue) {
        if (!e.hacia) throw new ErrorHerramienta("Decí hacia dónde, en 'hacia'.");
        x.centro = de.pos!;
        x.hacia = puntoDe(co, e.hacia, "'hacia'");
      } else {
        if (!e.donde) throw new ErrorHerramienta("Decí adónde lo mueve, en 'donde'.");
        const centro = puntoDe(co, e.donde, "'donde'");
        if (distanciaPies(x.centro, centro) > d.mueve.pies)
          throw new ErrorHerramienta(
            `Se mueve hasta ${d.mueve.pies} pies y ${nombreCasilla(centro)} está a ${distanciaPies(x.centro, centro)}.`,
          );
        Object.assign(x, { centro, casillas: casillasDeZona(d, { centro, mas: x.mas }, co.base) });
      }
      if (de.personajeId)
        await gastarAccion(c, await personaje(c, de.nombre), `mover ${cj.nombre}`, !!d.mueve.adicional);
      aplicarZonas(co);
      await guardarExpiran(c, co);
      // La esfera que embiste a alguien lo hace salvar en el acto.
      const choca =
        d.alumbra && [...co.participantes.values()].find((p) => vive(p) && incluye([x.centro], p.pos));
      const golpe = choca ? await pega(c, co, x, choca, d.terminar!) : "";
      const fin = golpe ? await verFin(c, co) : null;
      return {
        mueve: cj.nombre,
        ocupa: textoCasillas(casillasDe(co, x)),
        ...(golpe && { embiste: golpe }),
        ...(fin && { fin }),
      };
    },
  ),
];

/** Zafarse a la fuerza: el mejor de sus bonos de esas pruebas. */
export const conQueZafa = (con: ReturnType<typeof loAtrapa> & object, pj: Record<string, unknown>) =>
  [...con.con].sort((a, b) => modificador(pj[b] as number) - modificador(pj[a] as number))[0]!;
