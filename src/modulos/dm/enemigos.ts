import "server-only";
import {
  alcanzables,
  combinarModos,
  distanciaPies,
  enArea,
  entero,
  esPared,
  lineaDeVision,
  nombreCasilla,
  pasoHacia,
  puedeActuar,
  recorrido,
  tamanio,
  tirar,
  type Atributo,
  type Casilla,
  type Condicion,
  type FormaDeArea,
  type Modo,
} from "@/modulos/reglas";
import { comoDura, dejarCondicion, pedirSalvacion, salvaEnemigo, type Dura } from "./area";
import {
  ALCANCE_CUERPO_A_CUERPO,
  caminar,
  claveTurno,
  coberturaDe,
  condicionesDe,
  daniar,
  enPie,
  esEnemigo,
  esperaReaccion,
  genteDe,
  guardarCondiciones,
  guardarEfectosDe,
  guardarExpiran,
  modoContra,
  modoEnElAgua,
  ocupadas,
  resolver,
  restantes,
  seLeAcerca,
  verFin,
  type Combate,
  type Participante,
} from "./combate";
import { curarPersonaje } from "./criaturas";
import { personaje, type Contexto } from "./herramienta";
import { enSilencio, loFrena, sinMagia, vientoEnMedio } from "./zonas";

// Cómo pelea un enemigo en su turno. Todo sale de su ficha en el catálogo (sus ataques, sus poderes y cómo se
// comporta): la IA solo lo narra. Las salvaciones de los personajes las tiran sus jugadores.

/** Lo que hay que salvar para no sufrirlo (o sufrirlo a medias). */
interface Salva {
  atributo: Atributo;
  cd: number;
  danio?: string;
  tipo?: string;
  siPasa?: "mitad" | "nada";
  condicion?: Condicion;
  dura?: Dura;
  /** Si vuelve a fallar, queda así y ya no se le pasa solo (la mirada que petrifica). */
  empeora?: Condicion;
  /** No les hace efecto a los elfos. */
  noElfos?: boolean;
}

export interface AtaqueMonstruo {
  nombre: string;
  bono: number;
  danio: string;
  tipo: string;
  /** Hasta dónde pega de cerca, en pies (5 sin el dato; con `lejos` y sin esto, es solo a distancia). */
  alcance?: number;
  /** A distancia: el alcance normal y el largo. */
  lejos?: [number, number];
  /** Más daño, de otro tipo. `corrio`: solo si antes se movió esos pies (la embestida). */
  extra?: { danio: string; tipo: string; corrio?: number };
  /** Lo que hace salvar al que recibe el golpe. */
  salva?: Salva & { corrio?: number };
  /** El golpeado queda agarrado. */
  agarra?: boolean;
  /** Se cura lo que hizo el daño extra (el mordisco del vampiro). */
  drena?: boolean;
}

/** Lo que hace con su acción en vez de atacar: un aliento, un conjuro, una mirada. */
export interface Poder extends Partial<Salva> {
  nombre: string;
  /** "uno": a quien elija (o a `cuantos`); "aura": a todos los que tenga a `pies`. */
  forma: FormaDeArea | "uno" | "aura";
  /** El largo del cono o la línea, o el radio. */
  pies?: number;
  /** Desde cuán lejos lo lanza ("uno" y "esfera"). */
  alcance?: number;
  cuantos?: number;
  /** Lo vuelve a tener si al empezar su turno saca esto o más en un d6. */
  recarga?: number;
  /** Cuántas veces por pelea; sin esto ni recarga, siempre que quiera. */
  usos?: number;
  /** No lo gasta para menos de tantos personajes. */
  minimo?: number;
  conjuro?: boolean;
  /** Se le corta si lo lastiman y falla su salvación de Constitución. */
  concentra?: boolean;
  /** Solo si no tiene a nadie encima (con alguien pegado, prefiere sus golpes). */
  siLejos?: boolean;
  /** No le gasta la acción. */
  gratis?: boolean;
  /** Cura a un aliado malherido (o a sí mismo) en vez de lastimar. */
  cura?: string;
}

/** Lo que el catálogo dice de cómo pelea; un monstruo sin esto pega con su único ataque al que tenga más cerca. */
export interface ComoPelea {
  ataques?: AtaqueMonstruo[];
  /** Qué ataques hace en su turno, de cerca y a distancia (posiciones en `ataques`). */
  golpes?: number[];
  tiros?: number[];
  poderes?: Poder[];
  /** Pelea de lejos: se ubica lejos de los personajes y dispara. */
  tirador?: boolean;
  /** Ventaja si un aliado suyo está pegado al objetivo. */
  manada?: boolean;
  /** Pega con ventaja, y le pegan con ventaja. */
  temerario?: boolean;
  /** Una vez por turno suma estos dados si tiene ventaja o un aliado pegado al objetivo. */
  artero?: string;
  /** Con un cuarto de la vida o menos, huye. */
  cobarde?: boolean;
  /** Se mueve sin que le hagan ataques de oportunidad. */
  escurridizo?: boolean;
  regenera?: { pv: number; salvo: string[] };
  /** Ventaja al salvar contra conjuros. */
  resiste_magia?: boolean;
  /**
   * La mitad del daño de armas que no son mágicas. shortcut: los que el SRD hace inmunes (el hombre lobo, el liche)
   * también reciben la mitad; si no, un grupo sin armas mágicas no los puede vencer.
   */
  resiste_armas?: boolean;
  /** Un jefe: actúa después del turno de cada personaje (con ese ataque) y puede pasar salvaciones que falló. */
  legendario?: { acciones: number; ataque: number; resiste: number };
}

const HUYE_CON = 1 / 4;

export const ataquesDe = (o: Participante): AtaqueMonstruo[] =>
  o.aliado?.ataque ? [o.aliado.ataque] : (o.datos?.ataques ?? (o.ataque ? [o.ataque] : []));
/** Hasta dónde llega de cerca con ese ataque; 0 si es solo a distancia. */
const deCerca = (a: AtaqueMonstruo) => a.alcance ?? (a.lejos ? 0 : ALCANCE_CUERPO_A_CUERPO);
/** Hasta dónde pega de cerca: ahí provoca ataques de oportunidad quien se va. */
export const alcanceDe = (o: Participante) => Math.max(0, ...ataquesDe(o).map(deCerca));
/** El ataque con el que reacciona a alguien que tiene a esa distancia. */
export const ataqueDeReaccion = (o: Participante, pies: number) =>
  ataquesDe(o).find((a) => deCerca(a) >= pies) ?? ataquesDe(o)[0]!;

const lejosDe = (a: Participante, b: Participante) =>
  a.pos && b.pos ? distanciaPies(a.pos, b.pos) : ALCANCE_CUERPO_A_CUERPO;
const loVe = (co: Combate, a: Participante, b: Participante) =>
  !a.pos || !b.pos || lineaDeVision(co.mapa, a.pos, b.pos);

/** Un aliado de `yo` en condiciones de pelear, pegado a `o`. */
const aliadoPegado = (co: Combate, yo: Participante, o: Participante) =>
  [...co.participantes.values()].some(
    (x) =>
      x !== yo &&
      esEnemigo(x) === esEnemigo(yo) &&
      enPie(x) &&
      puedeActuar(condicionesDe(x)) &&
      !!x.pos &&
      !!o.pos &&
      distanciaPies(x.pos, o.pos) <= ALCANCE_CUERPO_A_CUERPO,
  );

/** Un golpe de `yo` a `o` con ese ataque, con todo lo que trae: el veneno, la embestida, el agarre. */
export async function golpear(
  c: Contexto,
  co: Combate,
  yo: Participante,
  o: Participante,
  a: AtaqueMonstruo,
  modo: Modo = "normal",
  /** Lo que ya gastó en su turno. */
  turno: { artero?: boolean } = {},
) {
  const d = lejosDe(yo, o);
  const tira = d > deCerca(a);
  const viento = tira && vientoEnMedio(co, yo, o);
  if (viento)
    return { atacante: yo.nombre, objetivo: o.nombre, impacta: false, porque: `${viento} lo desvía` };
  const datos: ComoPelea = yo.datos ?? {};
  const acompaniado = aliadoPegado(co, yo, o);
  const estorban =
    tira &&
    [...co.participantes.values()].some(
      (x) =>
        esEnemigo(x) !== esEnemigo(yo) &&
        enPie(x) &&
        puedeActuar(condicionesDe(x)) &&
        lejosDe(yo, x) <= ALCANCE_CUERPO_A_CUERPO,
    );
  const final = modoContra(
    co,
    yo,
    o,
    combinarModos(
      modo,
      modoEnElAgua(co, yo, a.nombre, tira),
      estorban || (tira && d > a.lejos![0]) ? "desventaja" : "normal",
      (datos.manada && acompaniado) || (datos.temerario && !tira) ? "ventaja" : "normal",
    ),
  );
  const artero =
    !!datos.artero && !turno.artero && final !== "desventaja" && (final === "ventaja" || acompaniado);
  const corrio = (pies?: number) => !pies || yo.movido >= pies;
  const r = await resolver(c, co, yo.nombre, o, {
    bono: a.bono,
    danio: [a.danio, artero && datos.artero, yo.aliado?.masDanio].filter(Boolean).join("+"),
    tipo: a.tipo,
    modo: final,
    cobertura: coberturaDe(co, yo, o),
    pegado: d <= ALCANCE_CUERPO_A_CUERPO,
    aDistancia: tira,
    ...(a.extra && corrio(a.extra.corrio) && { mas: a.extra }),
  });
  // Los de antes no tienen nombre propio: el DM ya sabe con qué pegan.
  const hecho: Record<string, unknown> = datos.ataques ? { ...r, con: a.nombre } : { ...r };
  if (!r.impacta || !("estado_objetivo" in r)) return hecho;
  if (artero) turno.artero = true;
  if (a.drena && r.extra) {
    const pv = Math.min(yo.pvMax, yo.pv + r.extra);
    if (pv > yo.pv) hecho.se_cura = pv - yo.pv;
    await ponerPv(c, yo, pv);
  }
  if (!enPie(o)) return hecho;
  if (a.agarra && !o.condiciones.includes("agarrado")) {
    await guardarCondiciones(c, o, [...o.condiciones, "agarrado"]);
    co.expiran = [...co.expiran, { tipo: "agarre", quien: o.id, de: yo.id }];
    await guardarExpiran(c, co);
    hecho.queda_agarrado = o.nombre;
  }
  if (a.salva && corrio(a.salva.corrio)) {
    const s = await hacerSalvar(c, co, yo, o, a.salva, {
      contra: `${a.nombre.toLowerCase()} de ${yo.nombre}`,
      porGolpe: `${claveTurno(co)}:${yo.id}:${r.total}`,
    });
    if (s?.tira) hecho.tiene_que_salvar = s.tira;
    if (s?.texto) hecho.salvacion = s.texto;
  }
  return hecho;
}

async function ponerPv(c: Contexto, o: Participante, pv: number) {
  if (pv === o.pv) return;
  o.pv = pv;
  await c.tx`update participante set pv_actual = ${pv}, version = version + 1, updated_at = now() where id = ${o.id}`;
}

/** Le pide a un personaje que salve (una criatura salva en el acto); null si no le hace nada (ya está así, o es inmune). */
async function hacerSalvar(
  c: Contexto,
  co: Combate,
  yo: Participante,
  o: Participante,
  s: Salva,
  x: { contra: string; danio?: string; porGolpe?: string; conjuro?: boolean; concentra?: boolean },
) {
  const condicion = s.condicion && !o.condiciones.includes(s.condicion) ? s.condicion : undefined;
  const danio = x.danio ?? s.danio ?? "0";
  if (danio === "0" && !condicion) return null;
  if (!o.personajeId) {
    const r = await salvaEnemigo(c, o, s.atributo, s.cd);
    const total = Math.max(0, tirar(danio, c.rng).total);
    const bruto = !r.pasa ? total : s.siPasa === "mitad" ? Math.floor(total / 2) : 0;
    const hecho = bruto ? (await daniar(c, co, o, bruto, s.tipo ?? "fuerza", false)).danio : 0;
    const queda =
      !r.pasa &&
      condicion &&
      enPie(o) &&
      (await dejarCondicion(
        c,
        co,
        o,
        {
          condicion,
          atributo: s.atributo,
          cd: s.cd,
          conjuro: null,
          turnos: 10,
          ...(s.dura && comoDura(s.dura)),
          ...(s.empeora && { empeora: s.empeora }),
          ...(x.concentra && { concentra: yo.id }),
        },
        null,
      ));
    const texto = `${r.texto}${total ? `, ${hecho} de daño` : ""}${queda ? `, queda ${condicion}` : ""}${enPie(o) ? "" : ", cae"}`;
    return { tira: undefined, texto };
  }
  const pj = await personaje(c, o.nombre);
  if (s.noElfos && /\belf|\bdrow/i.test((pj.raza as string) ?? "")) return null;
  const r = await pedirSalvacion(c, co, pj, {
    atributo: s.atributo,
    cd: s.cd,
    contra: x.contra,
    danio,
    tipo: s.tipo ?? "fuerza",
    siPasa: s.siPasa ?? "nada",
    enemigo: true,
    ...(condicion && { condicion }),
    ...(condicion && s.dura && { dura: comoDura(s.dura) }),
    ...(condicion && s.empeora && { empeora: s.empeora }),
    ...(condicion && x.concentra && { concentra: yo.id }),
    ...(condicion && { fuente: yo.id }),
    ...(x.porGolpe && { porGolpe: x.porGolpe }),
    ...(x.conjuro && { conjuro: true }),
  });
  return r;
}

const usosDe = (yo: Participante, p: Poder) => yo.efectos.poderes?.[p.nombre] ?? 0;
const loTiene = (yo: Participante, p: Poder) => usosDe(yo, p) < (p.usos ?? (p.recarga ? 1 : Infinity));

/** Empieza su turno: se regenera, recarga sus poderes y recupera lo que hace fuera de turno. */
export async function empiezaElEnemigo(c: Contexto, yo: Participante): Promise<unknown[]> {
  const d = yo.datos;
  const ef = { ...yo.efectos };
  const pasa: unknown[] = [];
  if (d?.regenera && yo.pv < yo.pvMax && !ef.sin_regenerar) {
    const pv = Math.min(yo.pvMax, yo.pv + d.regenera.pv);
    pasa.push({ se_regenera: yo.nombre, pv: pv - yo.pv });
    await ponerPv(c, yo, pv);
  }
  delete ef.sin_regenerar;
  delete ef.legendarias;
  for (const p of d?.poderes ?? [])
    if (p.recarga && ef.poderes?.[p.nombre] && entero(c.rng, 1, 6) >= p.recarga) {
      ef.poderes = { ...ef.poderes, [p.nombre]: 0 };
      pasa.push({ recarga: p.nombre, quien: yo.nombre });
    }
  if (JSON.stringify(ef) !== JSON.stringify(yo.efectos)) await guardarEfectosDe(c, yo, ef);
  return pasa;
}

/** A quiénes les conviene tirarles ese poder desde donde está; null si no vale la pena. */
function apuntar(co: Combate, yo: Participante, p: Poder, todos: Participante[]): Participante[] | null {
  if (!yo.pos) return null;
  // Al que ya tiene esa condición no se la vuelve a poner.
  const sirve = (o: Participante) =>
    !!o.pos &&
    !(p.conjuro && loFrena(co, yo, o.pos, p.nombre)) &&
    (!!p.danio || !p.condicion || !o.condiciones.includes(p.condicion));
  const visibles = todos.filter((o) => sirve(o) && loVe(co, yo, o));
  if (p.forma === "uno") {
    const elegidos = visibles
      .filter((o) => lejosDe(yo, o) <= (p.alcance ?? 60) && !o.efectos.escondido)
      .sort((a, b) => a.pv - b.pv)
      .slice(0, p.cuantos ?? 1);
    return elegidos.length ? elegidos : null;
  }
  const pies = p.pies ?? 15;
  // A sus aliados no los mete en el medio, salvo que ese daño no les haga nada.
  const aliados = [...co.participantes.values()].filter(
    (x) =>
      x !== yo &&
      esEnemigo(x) === esEnemigo(yo) &&
      enPie(x) &&
      x.pos &&
      !(p.tipo && x.datos?.inmunidades?.includes(p.tipo) && !p.condicion),
  );
  const yoPos = yo.pos;
  const { ancho, alto } = tamanio(co.mapa);
  const puntos: Casilla[] =
    p.forma === "aura"
      ? [yoPos]
      : p.forma === "esfera"
        ? Array.from({ length: ancho * alto }, (_, i) => ({ x: i % ancho, y: Math.floor(i / ancho) })).filter(
            (x) =>
              !esPared(co.mapa, x) &&
              distanciaPies(yoPos, x) <= (p.alcance ?? 150) &&
              lineaDeVision(co.mapa, yoPos, x),
          )
        : visibles.map((o) => o.pos!);
  let mejor: Participante[] = [];
  for (const punto of puntos) {
    const centro = p.forma === "esfera" ? punto : yoPos;
    const alcanza = (o: Participante) =>
      enArea(p.forma === "aura" ? "esfera" : (p.forma as FormaDeArea), pies, yoPos, punto, o.pos!) &&
      lineaDeVision(co.mapa, centro, o.pos!);
    // Una nube o un grito propio elige a quién; lo demás quema a todos (y a él, si la lanza encima).
    if (p.forma !== "aura" && aliados.some(alcanza)) continue;
    if (p.forma === "esfera" && alcanza(yo)) continue;
    const da = todos.filter((o) => sirve(o) && alcanza(o));
    if (da.length > mejor.length) mejor = da;
  }
  return mejor.length >= (p.minimo ?? 1) ? mejor : null;
}

/** Usa ese poder contra ellos: el daño es una sola tirada para todos. */
async function usarPoder(c: Contexto, co: Combate, yo: Participante, p: Poder, contra: Participante[]) {
  await guardarEfectosDe(c, yo, {
    ...yo.efectos,
    poderes: { ...yo.efectos.poderes, [p.nombre]: usosDe(yo, p) + 1 },
  });
  const total = p.danio ? Math.max(0, tirar(p.danio, c.rng).total) : 0;
  const salvan: string[] = [];
  const pasa: string[] = [];
  for (const o of contra) {
    if (!p.atributo) {
      const r = await daniar(c, co, o, total, p.tipo ?? "fuerza", false);
      pasa.push(`${o.nombre} recibe ${r.danio} de daño: ${enPie(o) ? `${o.pv}/${o.pvMax}` : o.estado}`);
      continue;
    }
    const s = await hacerSalvar(c, co, yo, o, p as Salva, {
      contra: `${p.nombre} de ${yo.nombre}`,
      danio: `${total}`,
      conjuro: p.conjuro,
      concentra: p.concentra,
    });
    if (s?.tira) salvan.push(s.tira);
    if (s?.texto) pasa.push(s.texto);
  }
  return {
    usa: p.nombre,
    quien: yo.nombre,
    contra: contra.map((o) => o.nombre),
    ...(salvan.length && {
      tienen_que_salvar: salvan,
      nota: "Ya les apareció el botón y el sistema aplica el resultado: contá lo que se les viene encima y seguí, sin esperarlos.",
    }),
    ...(pasa.length && { pasa }),
  };
}

export type Resultado = { fin: Awaited<ReturnType<typeof verFin>>; espera: string | null };

/** Se aleja de los personajes todo lo que puede, sin que le peguen al irse (`libre`: usa su acción para eso). */
export async function huir(
  c: Contexto,
  co: Combate,
  yo: Participante,
  de: Participante[],
  libre = false,
): Promise<unknown[]> {
  if (!yo.pos) return [];
  const cerca = (x: Casilla) => Math.min(...de.filter((o) => o.pos).map((o) => distanciaPies(x, o.pos!)));
  const opciones = alcanzables(yo.pos, restantes(co, yo), ocupadas(co, yo), co.mapa, genteDe(co, yo));
  const hasta = opciones.reduce((a, b) => (cerca(b) > cerca(a) ? b : a), yo.pos);
  if (hasta.x === yo.pos.x && hasta.y === yo.pos.y) return [];
  return (await irA(c, co, yo, hasta, libre)).reacciones;
}

/** Camina; `libre`: sin provocar ataques de oportunidad. */
export async function irA(c: Contexto, co: Combate, yo: Participante, hasta: Casilla, libre: boolean) {
  const antes = yo.efectos;
  if (libre) yo.efectos = { ...antes, destrabado: claveTurno(co) };
  const r = await caminar(c, co, yo, hasta);
  if (libre) {
    const ef = { ...yo.efectos };
    delete ef.destrabado;
    yo.efectos = ef;
  }
  return r;
}

/** Dónde se para el que pelea de lejos: con alguien a tiro y lo más lejos posible de todos, sin caminar de más. */
function lugarParaTirar(co: Combate, yo: Participante, objetivos: Participante[], alcance: number) {
  const aqui = yo.pos!;
  const conPos = objetivos.filter((o) => o.pos);
  const costo = recorrido(co.mapa, aqui, genteDe(co, yo));
  const { ancho } = tamanio(co.mapa);
  const nota = (x: Casilla) => {
    const tiro = conPos.some((o) => distanciaPies(x, o.pos!) <= alcance && lineaDeVision(co.mapa, x, o.pos!));
    const cerca = Math.min(...conPos.map((o) => distanciaPies(x, o.pos!)));
    // Con alguien a 40 pies ya está cómodo: no se va hasta la otra punta.
    return (tiro ? 1000 : 0) + Math.min(cerca, 40) * 10 - (costo[x.y * ancho + x.x] ?? 0);
  };
  const opciones = alcanzables(aqui, restantes(co, yo), ocupadas(co, yo), co.mapa, genteDe(co, yo));
  return opciones.reduce((a, b) => (nota(b) > nota(a) ? b : a), aqui);
}

/**
 * El turno de un enemigo que ve a `objetivos`: usa un poder si le conviene, se mueve y ataca con todo lo que tiene.
 * Va sumando a `acciones` lo que hizo. `espera`: dejó caído a alguien que todavía puede reaccionar.
 */
export async function jugarEnemigo(
  c: Contexto,
  co: Combate,
  yo: Participante,
  objetivos: Participante[],
  acciones: unknown[],
  /** No se mueve de donde está. */
  quieto = false,
): Promise<Resultado> {
  const datos: ComoPelea = yo.datos ?? {};
  const ataques = ataquesDe(yo);
  const golpes = datos.golpes ?? [
    Math.max(
      0,
      ataques.findIndex((a) => deCerca(a) > 0),
    ),
  ];
  const primerTiro = ataques.findIndex((a) => a.lejos);
  const tiros = datos.tiros ?? (primerTiro >= 0 ? [primerTiro] : []);
  // Un jefe furioso ataca una vez más.
  const furioso = yo.jefe && yo.fase === 2 && (yo.fase2?.tipo ?? "furia") === "furia";
  const todos = [...co.participantes.values()].filter(
    (p) => esEnemigo(p) !== esEnemigo(yo) && enPie(p) && !p.condiciones.includes("petrificado"),
  );
  const libre = !!datos.escurridizo;
  let fin: Resultado["fin"] = null;

  if (datos.temerario && !yo.efectos.temerario)
    await guardarEfectosDe(c, yo, { ...yo.efectos, temerario: true });

  // El cobarde malherido se va: destrabándose si tiene a alguien encima, y del todo si ya llegó al borde.
  if (datos.cobarde && !yo.aliado && !yo.jefe && yo.pv <= yo.pvMax * HUYE_CON) {
    const { ancho, alto } = tamanio(co.mapa);
    const borde = yo.pos!.x === 0 || yo.pos!.y === 0 || yo.pos!.x === ancho - 1 || yo.pos!.y === alto - 1;
    const pegado = todos.some((o) => lejosDe(yo, o) <= ALCANCE_CUERPO_A_CUERPO);
    if (borde && !pegado && yo.efectos.huye) {
      await guardarEfectosDe(c, yo, { ...yo.efectos, huyo: true });
      await ponerPv(c, yo, 0);
      yo.estado = "caido";
      acciones.push({ escapa: yo.nombre, nota: "se fue de la pelea: no murió" });
      return { fin: await verFin(c, co), espera: null };
    }
    const desde = yo.pos!;
    await guardarEfectosDe(c, yo, { ...yo.efectos, huye: true });
    acciones.push(...(await huir(c, co, yo, todos, true)));
    if (yo.pos!.x !== desde.x || yo.pos!.y !== desde.y) {
      acciones.push({ huye_malherido: yo.nombre, llego_a: nombreCasilla(yo.pos!) });
      return { fin: null, espera: null };
    }
    // Acorralado: pelea.
  }

  /** Usa el primer poder que le convenga. Devuelve si gastó la acción. */
  const conPoder = async (gratis: boolean) => {
    for (const p of datos.poderes ?? []) {
      if (!!p.gratis !== gratis || !loTiene(yo, p) || (p.conjuro && (enSilencio(co, yo) || sinMagia(co, yo))))
        continue;
      if (p.siLejos && todos.some((o) => lejosDe(yo, o) <= ALCANCE_CUERPO_A_CUERPO)) continue;
      if (p.concentra && co.expiran.some((x) => x.tipo === "salvacion" && x.concentra === yo.id)) continue;
      if (p.cura) {
        const herido = [...co.participantes.values()]
          .filter(
            (x) =>
              esEnemigo(x) === esEnemigo(yo) &&
              (enPie(x) || x.estado === "inconsciente") &&
              x.pv <= x.pvMax / 2 &&
              lejosDe(yo, x) <= (p.alcance ?? 5),
          )
          .sort((a, b) => a.pv / a.pvMax - b.pv / b.pvMax)[0];
        if (!herido) continue;
        const antes = herido.pv;
        await guardarEfectosDe(c, yo, {
          ...yo.efectos,
          poderes: { ...yo.efectos.poderes, [p.nombre]: usosDe(yo, p) + 1 },
        });
        const cura = tirar(p.cura, c.rng).total;
        if (herido.personajeId) await curarPersonaje(c, herido, cura);
        else await ponerPv(c, herido, Math.min(herido.pvMax, antes + cura));
        acciones.push({ usa: p.nombre, quien: yo.nombre, cura_a: herido.nombre, pv: herido.pv - antes });
        return true;
      }
      const contra = apuntar(co, yo, p, todos);
      if (!contra) continue;
      acciones.push(await usarPoder(c, co, yo, p, contra));
      fin = await verFin(c, co);
      if (!gratis || fin) return true;
    }
    return false;
  };

  await conPoder(true);
  if (fin) return { fin, espera: null };
  let actuo = await conPoder(false);
  if (fin) return { fin, espera: null };

  // A quién: el más cercano a pie (si empatan, uno al azar); el que caza en manada, uno que ya tenga un aliado encima.
  const aPie = recorrido(co.mapa, yo.pos!, { ...genteDe(co, yo), cerradas: [] });
  const { ancho } = tamanio(co.mapa);
  const camino = (p: Participante) => (p.pos ? aPie[p.pos.y * ancho + p.pos.x]! : Infinity);
  const enPieAhora = objetivos.filter(enPie);
  if (!enPieAhora.length) return { fin, espera: null };
  const llega = restantes(co, yo) + alcanceDe(yo);
  const acorralados = datos.manada
    ? enPieAhora.filter((p) => camino(p) <= llega && aliadoPegado(co, yo, p))
    : [];
  const candidatos = acorralados.length ? acorralados : enPieAhora;
  const cerca = Math.min(...candidatos.map(camino));
  const masCerca = candidatos.filter((p) => camino(p) === cerca);
  let objetivo = masCerca[entero(c.rng, 0, masCerca.length - 1)]!;

  const rango = Math.max(
    0,
    ...tiros.map((i) => ataques[i]!.lejos?.[0] ?? 0),
    ...(datos.poderes ?? []).filter((p) => p.siLejos).map((p) => p.alcance ?? 0),
  );
  const encima = todos.some((o) => lejosDe(yo, o) <= ALCANCE_CUERPO_A_CUERPO);
  // Al tirador que ya tiene a alguien encima no le conviene irse: le pegarían al salir.
  const deLejos = !!datos.tirador && rango > 0;
  let hasta: Casilla = yo.pos!;
  if (deLejos) {
    if (!encima || libre) hasta = lugarParaTirar(co, yo, enPieAhora, rango);
  } else if (lejosDe(yo, objetivo) > Math.max(ALCANCE_CUERPO_A_CUERPO, deCerca(ataques[golpes[0]!]!)))
    hasta = pasoHacia(yo.pos!, objetivo.pos!, restantes(co, yo), ocupadas(co, yo), co.mapa, genteDe(co, yo));
  if (quieto || seLeAcerca(co, yo, hasta)) hasta = yo.pos!;
  if (hasta.x !== yo.pos!.x || hasta.y !== yo.pos!.y)
    acciones.push(...(await irA(c, co, yo, hasta, libre)).reacciones);
  if (!enPie(yo)) return { fin: await verFin(c, co), espera: null };

  if (!actuo) actuo = await conPoder(false);
  if (fin || actuo) return { fin, espera: null };

  const turno = {};
  let ataco = false;
  /** Hace esos ataques, cada uno al objetivo o, si no lo alcanza o cayó, al que tenga más a mano. */
  const atacar = async (cuales: number[], aMano: (o: Participante, a: AtaqueMonstruo) => boolean) => {
    const n = furioso ? [...cuales, cuales[0]!] : cuales;
    for (const i of n) {
      const a = ataques[i]!;
      const puede = (o: Participante) => enPie(o) && loVe(co, yo, o) && aMano(o, a);
      const a_quien = puede(objetivo)
        ? objetivo
        : objetivos.filter(puede).sort((x, y) => lejosDe(yo, x) - lejosDe(yo, y))[0];
      if (!a_quien) continue;
      ataco = true;
      acciones.push(await golpear(c, co, yo, a_quien, a, "normal", turno));
      fin = await verFin(c, co);
      const espera = await esperaReaccion(c, co, yo, a_quien);
      if (fin || espera) return espera;
    }
    return null;
  };
  const aDistancia = async () => {
    // De lejos apunta al que está más golpeado.
    const aTiro = enPieAhora.filter((o) => loVe(co, yo, o) && lejosDe(yo, o) <= rango);
    objetivo = [...aTiro].sort((a, b) => a.pv - b.pv)[0] ?? objetivo;
    return atacar(tiros, (o, a) => lejosDe(yo, o) <= (a.lejos?.[1] ?? 0));
  };
  const alLado = todos.some((o) => lejosDe(yo, o) <= ALCANCE_CUERPO_A_CUERPO);
  let espera: string | null = null;
  if (deLejos && !alLado) espera = await aDistancia();
  if (!ataco && !fin) espera = await atacar(golpes, (o, a) => lejosDe(yo, o) <= deCerca(a));
  if (!ataco && !fin && tiros.length) espera = await aDistancia();
  if (!ataco)
    acciones.push({
      se_acerca: yo.nombre,
      hacia: objetivo.nombre,
      llego_a: nombreCasilla(yo.pos!),
      queda_a_pies: lejosDe(yo, objetivo),
    });
  return { fin, espera };
}

/**
 * Terminó el turno de un personaje: cada jefe legendario al que le quede hace algo (pega si llega; si no, se
 * acerca). `turno`: el que terminó, para no repetirlo si la pelea quedó esperando una reacción.
 */
export async function legendarias(
  c: Contexto,
  co: Combate,
  turno: string,
  acciones: unknown[],
): Promise<Resultado> {
  for (const yo of [...co.participantes.values()]) {
    const l = yo.datos?.legendario;
    const usadas = yo.efectos.legendarias;
    if (!l || !esEnemigo(yo) || !enPie(yo) || !yo.pos || yo.efectos.sorprendido) continue;
    if (!puedeActuar(condicionesDe(yo)) || usadas?.turno === turno || (usadas?.n ?? 0) >= l.acciones)
      continue;
    const todos = [...co.participantes.values()].filter(
      (p) =>
        !esEnemigo(p) && enPie(p) && p.pos && !p.efectos.escondido && !p.condiciones.includes("petrificado"),
    );
    if (!todos.length) continue;
    await guardarEfectosDe(c, yo, { ...yo.efectos, legendarias: { n: (usadas?.n ?? 0) + 1, turno } });
    const a = ataquesDe(yo)[l.ataque]!;
    const llega = Math.max(deCerca(a), a.lejos?.[0] ?? 0);
    const aTiro = todos.filter((o) => loVe(co, yo, o) && lejosDe(yo, o) <= llega);
    if (!aTiro.length) {
      const o = todos.reduce((x, y) => (lejosDe(yo, y) < lejosDe(yo, x) ? y : x));
      const hasta = pasoHacia(
        yo.pos,
        o.pos!,
        Math.floor(yo.velocidad / 2),
        ocupadas(co, yo),
        co.mapa,
        genteDe(co, yo),
      );
      if (hasta.x === yo.pos.x && hasta.y === yo.pos.y) continue;
      await irA(c, co, yo, hasta, true);
      acciones.push({ accion_legendaria: yo.nombre, se_mueve_a: nombreCasilla(hasta) });
      continue;
    }
    const o = aTiro.reduce((x, y) => (y.pv < x.pv ? y : x));
    acciones.push({ accion_legendaria: yo.nombre, ...(await golpear(c, co, yo, o, a)) });
    const fin = await verFin(c, co);
    const espera = await esperaReaccion(c, co, yo, o);
    if (fin || espera) return { fin, espera };
  }
  return { fin: null, espera: null };
}
