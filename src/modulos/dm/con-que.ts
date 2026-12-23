import "server-only";
import {
  ataqueDelManual,
  ataquesConLoQueSabe,
  buscarConjuro,
  claseDelConjuro,
  conjurosListos,
  fichaDesdeFila,
  nombreDeConjuro,
  type Magia,
} from "@/modulos/personajes";
import {
  ATRIBUTO_DE_CONJUROS,
  ATRIBUTOS,
  bonoCompetencia,
  CONJUROS_CON_EFECTO,
  leerLineaDeAtaque,
  lineaAtaqueMagico,
  modificador,
  reconocerArma,
  reconocerClase,
  TIPOS_DANIO,
  type Arma,
  type ArmaMagica,
  type Atributo,
  type Puesto,
} from "@/modulos/reglas";
import { efectosDe, ErrorHerramienta, normalizar, signo, type Contexto } from "./herramienta";

/** Con qué pega un personaje, con los números de su hoja. */
export interface ConQue {
  nombre: string;
  bono: number;
  danio: string;
  tipo: string;
  /** Hasta dónde llega. Sin el dato (un arma que no está en el manual), vale lo que pasó el DM. */
  alcance?: { normal: number; largo?: number };
  /** Es un conjuro (o el aliento de un dracónido): puede pegar sin tirar el ataque. */
  sinTirar?: boolean;
  conjuro?: boolean;
  /** Un arma mágica: le hace daño entero a quien resiste las comunes. */
  magica?: boolean;
  /** Pega su compañero animal. */
  companero?: boolean;
}

type Entrada = { con?: string; bono?: number; dados?: string; tipo?: string };

const sinEspacios = (d: string) => d.replace(/\s/g, "").toLowerCase();
/** "corte", "perfo." o "cortante" de una hoja vieja → el tipo de daño. */
const tipoDe = (t: string) =>
  TIPOS_DANIO.find((x) => t.length >= 4 && normalizar(x).startsWith(normalizar(t).slice(0, 4)));

const alcanceDe = (a: Arma, lejos: number) =>
  a.largo
    ? { normal: a.alcance, largo: a.largo }
    : a.arrojadiza && lejos > a.alcance
      ? { normal: a.arrojadiza[0], largo: a.arrojadiza[1] }
      : { normal: a.alcance };

/** Los objetos que se tiran para hacer daño: el ácido, el fuego de alquimista y el agua bendita. */
const ARROJABLES: [RegExp, string, string][] = [
  [/fuego de alquimista|alchemist/, "1d4", "fuego"],
  [/\bacido\b/, "2d6", "ácido"],
  [/agua bendita/, "2d6", "radiante"],
];

/**
 * Con qué ataca un personaje jugador. Los números salen de su hoja, no de lo que diga el jugador ni de lo que pase
 * la IA: sus ataques anotados, las armas que lleva, sus conjuros, un golpe desarmado o algo improvisado. Lo que no
 * tiene no lo puede usar, y el error dice qué tiene. `lejos`: la distancia al objetivo, para las armas arrojadizas.
 */
export async function conQueAtaca(
  c: Contexto,
  pj: Record<string, unknown>,
  e: Entrada,
  lejos: number,
): Promise<ConQue> {
  const forma = efectosDe(pj).forma;
  if (forma) return { ...forma.ataque };

  const nivel = pj.nivel as number;
  const inv = await c.tx<{ nombre: string; arma: ArmaMagica | null }[]>`
    select o.nombre, o.datos->'bonos'->'arma' as arma from inventario i join objeto o on o.id = i.objeto_id
    where i.personaje_id = ${pj.id as string}`;
  const [{ m }] = (await c.tx`select magia(${pj.id as string}) as m`) as unknown as [{ m: Magia }];
  const ficha = fichaDesdeFila(
    nivel,
    Object.fromEntries(ATRIBUTOS.map((a) => [a, pj[a]])) as Record<Atributo, number>,
    pj.competencias as string[],
    m,
  );
  const quien = {
    clase: pj.clase as string,
    subclase: pj.subclase as string | null,
    nivel,
    otras_clases: pj.otras_clases as never,
    atributos: ficha.atributos,
    raza: pj.raza as string,
    rasgos: (pj.rasgos as string[] | null) ?? [],
  };
  const magicas = new Set(inv.filter((x) => x.arma).map((x) => normalizar(x.nombre)));
  const cosas = [...(pj.equipo as string[]), ...inv.map((x) => x.nombre)];

  const lineas = [
    ...ataquesConLoQueSabe((pj.ataques as string[] | null) ?? [], quien),
    ...inv.flatMap((x) => (x.arma ? [lineaAtaqueMagico(x.nombre, x.arma, ficha, quien)] : [])),
  ];
  const anotadas = new Set(lineas.map((l) => reconocerArma(l)).filter(Boolean));
  for (const x of cosas) {
    const arma = reconocerArma(x);
    const suya = arma && !anotadas.has(arma) && ataqueDelManual(arma.nombre, "", quien);
    if (suya) {
      anotadas.add(arma);
      lineas.push(suya.linea);
    }
  }
  const armas = lineas.flatMap((l) => {
    const a = leerLineaDeAtaque(l);
    const arma = a && reconocerArma(a.nombre);
    return a ? [{ ...a, tipo: tipoDe(a.tipo) ?? arma?.tipo ?? "contundente", arma }] : [];
  });
  /** El arma elegida; con las dos manos si la IA pasó el dado versátil. */
  const conArma = (a: (typeof armas)[number]): ConQue => {
    const conEscudo = !!(pj.puesto as Puesto | null)?.escudo;
    if (a.arma?.dosManos && conEscudo)
      throw new ErrorHerramienta(
        `${a.nombre} pide las dos manos y ${pj.nombre} tiene el escudo puesto: que ataque con otra cosa o que lo guarde (ponerse con escudo 'ninguno', es su acción).`,
      );
    const v = a.arma?.versatil;
    const dosManos = v && !conEscudo && sinEspacios(e.dados ?? "").startsWith(v);
    return {
      nombre: a.nombre,
      bono: a.bono,
      danio: dosManos ? a.danio.replace(/^\d+d\d+/, v) : a.danio,
      tipo: a.tipo,
      ...(a.arma && { alcance: alcanceDe(a.arma, lejos) }),
      ...(magicas.has(normalizar(a.nombre)) && { magica: true }),
    };
  };
  const desarmado = (): ConQue => {
    const g = ataqueDelManual("Golpe desarmado", "", quien)!;
    const fauces = !!efectosDe(pj).fauces;
    return {
      nombre: "Golpe desarmado",
      bono: g.bono,
      danio: g.danio,
      tipo: fauces ? "fuego" : "contundente",
      alcance: { normal: fauces ? 15 : 5 },
    };
  };
  const tiene = () =>
    `Puede atacar con: ${[...armas.map((a) => `${a.nombre} (${signo(a.bono)}, ${a.danio})`), "golpe desarmado", "arma improvisada"].join("; ")}` +
    `${(pj.conjuros as string[]).length ? `. Conjuros: ${(pj.conjuros as string[]).join(", ")}` : ""}.`;

  if (!e.con) {
    // Sin decir con qué: vale si los números son los de una línea de su hoja.
    const dado = sinEspacios(e.dados ?? "");
    const igual = armas.find(
      (a) =>
        a.bono === e.bono &&
        [a.danio, a.arma?.versatil && a.danio.replace(/^\d+d\d+/, a.arma.versatil)].includes(dado),
    );
    if (igual) return conArma(igual);
    throw new ErrorHerramienta(
      `Decí con qué ataca ${pj.nombre} en 'con': esos números no son de su hoja. ${tiene()}`,
    );
  }

  const n = normalizar(e.con);
  const { companero } = efectosDe(pj);
  if (companero && (/companero|bestia/.test(n) || n.includes(normalizar(companero.nombre))))
    return {
      ...companero.ataque,
      nombre: `${companero.nombre} (${companero.ataque.nombre})`,
      companero: true,
    };
  const arma = reconocerArma(e.con);
  const elegida =
    armas.find((a) => normalizar(a.nombre) === n) ??
    armas.find((a) => normalizar(a.nombre).includes(n) || n.includes(normalizar(a.nombre))) ??
    (arma && armas.find((a) => a.arma === arma));
  if (elegida) return conArma(elegida);
  if (/desarmad|\bpuno|punetazo|patada|cabezazo/.test(n)) return desarmado();
  if (/improvisad/.test(n)) {
    const mod = modificador(ficha.atributos[lejos > 5 ? "des" : "fue"]);
    return {
      nombre: "Arma improvisada",
      bono: mod,
      danio: `1d4${mod ? signo(mod) : ""}`,
      tipo: tipoDe(e.tipo ?? "") ?? "contundente",
      alcance: lejos > 5 ? { normal: 20, largo: 60 } : { normal: 5 },
    };
  }
  const frasco = ARROJABLES.find(([re]) => re.test(n));
  if (frasco && cosas.some((x) => frasco[0].test(normalizar(x)))) {
    return {
      nombre: e.con,
      bono: modificador(ficha.atributos.des),
      danio: frasco[1],
      tipo: frasco[2],
      alcance: { normal: 20 },
    };
  }
  if (/aliento/.test(n) && /draconid|dragonborn/.test(normalizar(pj.raza as string)))
    return {
      nombre: "Aliento de dragón",
      bono: 0,
      danio: `${nivel >= 16 ? 5 : nivel >= 11 ? 4 : nivel >= 6 ? 3 : 2}d6`,
      tipo: tipoDe(e.tipo ?? "") ?? "fuego",
      alcance: { normal: 30 },
      sinTirar: true,
    };
  // Una bestia de antes, sin anotar con usar_rasgo companero: valen los números del DM.
  if (/companero|bestia/.test(n) && /bestias/.test(normalizar(quien.subclase ?? "")) && e.dados)
    return {
      nombre: e.con,
      bono: e.bono ?? bonoCompetencia(nivel) + 2,
      danio: sinEspacios(e.dados),
      tipo: tipoDe(e.tipo ?? "") ?? "perforante",
    };

  const cj = buscarConjuro(nombreDeConjuro(e.con));
  // De su hoja, o de un pergamino o una varita que lleva.
  const suyo =
    cj &&
    ((pj.conjuros as string[]).find((x) => buscarConjuro(nombreDeConjuro(x))?.nombre === cj.nombre) ??
      cosas.find((x) => normalizar(x).includes(normalizar(cj.nombre))));
  if (cj && suyo) {
    if (!e.dados) throw new ErrorHerramienta(`Pasá en 'dados' el daño de ${cj.nombre}.`);
    const clase = reconocerClase(claseDelConjuro(suyo) ?? quien.clase);
    const mod = modificador(ficha.atributos[clase ? ATRIBUTO_DE_CONJUROS[clase] : "intel"]);
    const pies = /^(\d+) pies/.exec(cj.alcance);
    return {
      nombre: cj.nombre,
      bono: mod + bonoCompetencia(nivel),
      danio: sinEspacios(e.dados),
      tipo: tipoDe(e.tipo ?? "") ?? "fuerza",
      ...(pies && { alcance: { normal: Number(pies[1]) } }),
      sinTirar: true,
      conjuro: true,
    };
  }
  throw new ErrorHerramienta(`${pj.nombre} no tiene "${e.con}": decíselo y ofrecele lo suyo. ${tiene()}`);
}

/**
 * Lo que se suma a un golpe por un conjuro activo, un objeto que lleva, su subclase o una dote (Marca del cazador,
 * Bendecir, Francotirador): tiene que existir en la mesa. Uno de concentración vale solo si alguien lo sostiene.
 */
export async function verExtra(c: Contexto, pj: Record<string, unknown>, por: string) {
  const n = normalizar(por);
  const grupo = await c.tx<{ conjuros: string[]; concentracion: string | null }[]>`
    select conjuros, preparados, rasgos, clase, subclase, nivel, otras_clases, concentracion from personaje where campania_id = ${c.campaniaId} and estado <> 'muerto'`;
  const cj = buscarConjuro(nombreDeConjuro(por));
  if (cj && CONJUROS_CON_EFECTO[cj.nombre])
    throw new ErrorHerramienta(
      `${cj.nombre} lo suma solo el sistema a quienes lo recibieron con lanzar_conjuro ('sobre'): atacá de nuevo sin 'extra'.`,
    );
  if (cj) {
    const vale = grupo.some((p) =>
      cj.concentracion
        ? p.concentracion === cj.nombre
        : conjurosListos(p as never).some((x) => buscarConjuro(nombreDeConjuro(x))?.nombre === cj.nombre),
    );
    if (vale) return;
    throw new ErrorHerramienta(
      `${cj.nombre} no está activo: ${cj.concentracion ? "nadie se está concentrando en él. Primero lanzar_conjuro" : "nadie del grupo lo tiene"}.`,
    );
  }
  const inv = await c.tx<{ nombre: string }[]>`select o.nombre from inventario i
    join objeto o on o.id = i.objeto_id where i.personaje_id = ${pj.id as string}`;
  const suyo = [
    pj.subclase as string | null,
    ...((pj.rasgos as string[] | null) ?? []),
    ...(pj.equipo as string[]),
    ...inv.map((x) => x.nombre),
  ];
  if (n.length < 4 || !suyo.some((x) => x && normalizar(x).includes(n)))
    throw new ErrorHerramienta(
      `${pj.nombre} no tiene "${por}" en su hoja (ni conjuro, ni rasgo, ni objeto): no se suma nada.`,
    );
}
