import {
  ATRIBUTOS,
  bonoCompetencia,
  calcularFicha,
  armaduraEn,
  caDe,
  esEscudo,
  nombreArmadura,
  type Puesto,
  dadoDeGolpe,
  HABILIDADES,
  modificador,
  nivelPorXp,
  NOMBRE_ATRIBUTO,
  reconocerArmadura,
  reconocerClase,
  type Atributo,
  type Ficha,
  leerLineaDeAtaque,
  CLASES_INICIALES,
  enClase,
  xpParaNivel,
  type Habilidad,
  clasesDe,
  type ConClases,
  type OtraClase,
} from "@/modulos/reglas";
import { buscarConjuro } from "./conjuros";
import {
  ataqueDelManual,
  esPoderInventado,
  esRazaDelManual,
  motivoProhibido,
  pareceAtaque,
  puedeSaber,
  topeDeConjuros,
  topeDeHabilidades,
  topeDeOro,
} from "./permitido";
import { anotarConjuro, nombreDeConjuro } from "./nivel";
import { ErrorImportacion, type CamposPdf } from "./pdf";

// Nombres de campo de la hoja oficial rellenable de 5e (la que usan D&D Beyond y sus traducciones).
const ATRIBUTO_PDF: Record<Atributo, string> = {
  fue: "STR",
  des: "DEX",
  con: "CON",
  intel: "INT",
  sab: "WIS",
  car: "CHA",
};
/** Habilidad → [campo con el total, casilla de competencia]. */
const HABILIDAD_PDF: Record<Habilidad, [string, string]> = {
  acrobacias: ["Acrobatics", "acroPROF"],
  trato_animales: ["AnHan", "anhanPROF"],
  arcanos: ["Arcana", "arcanaPROF"],
  atletismo: ["Athletics", "athPROF"],
  engano: ["Deception", "decepPROF"],
  historia: ["History", "histPROF"],
  perspicacia: ["Insight", "insightPROF"],
  intimidacion: ["Intimidation", "intimPROF"],
  investigacion: ["Investigation", "investPROF"],
  medicina: ["Medicine", "medPROF"],
  naturaleza: ["Nature", "naturePROF"],
  percepcion: ["Perception", "perPROF"],
  interpretacion: ["Performance", "perfPROF"],
  persuasion: ["Persuasion", "persPROF"],
  religion: ["Religion", "religPROF"],
  juego_de_manos: ["SleightofHand", "sohPROF"],
  sigilo: ["Stealth", "stealthPROF"],
  supervivencia: ["Survival", "survPROF"],
};
const MONEDAS = {
  cobre: "Copper",
  plata: "Silver",
  electro: "Electrum",
  oro: "Gold",
  platino: "Platinum",
} as const;

/** Un número de la hoja que no coincide con lo que calculan las reglas. */
export interface Aviso {
  campo: string;
  enHoja: string;
  calculado: string;
  mensaje: string;
}

/** Lo que se va a guardar como personaje, para que el jugador lo revise antes de confirmar. */
export interface Borrador {
  nombre: string;
  raza: string;
  clase: string;
  /** El total, con multiclase. */
  nivel: number;
  /** Las que suma a `clase` ("Guerrero 3 / Mago 2"). */
  otrasClases?: OtraClase[];
  xp: number;
  trasfondo: string;
  alineamiento: string;
  atributos: Record<Atributo, number>;
  pvMax: number;
  pvActual: number;
  pvTemp: number;
  ca: number;
  /** La armadura y el escudo que lleva puestos, como figuran en su equipo. Sin el dato, se deduce de la CA. */
  puesto?: Puesto;
  velocidad: number;
  /** Con el formato de la columna `personaje.competencias` (salvacion:, habilidad:, pericia:). */
  competencias: string[];
  rasgos: string[];
  /** Lo que lleva encima, sus ataques ("Espada larga: +5, 1d8+3 cortante") y conjuros, como texto. */
  equipo: string[];
  ataques: string[];
  conjuros: string[];
  monedas: Record<keyof typeof MONEDAS, number>;
  historia: string;
  inspiracion: boolean;
}

export interface Importacion {
  borrador: Borrador;
  avisos: Aviso[];
}

const numero = (texto: string | undefined): number | null => {
  const t = (texto ?? "").replace(/\s+/g, "");
  return /^[+-]?\d+$/.test(t) ? Number(t) : null;
};
const conSigno = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
const lineas = (texto: string | undefined) =>
  (texto ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

/** Con multiclase, un conjuro que no es de la lista de la primera clase se anota con la suya: "Escudo (mago)". */
function deSuClase(p: ConClases, conjuro: string) {
  const c = buscarConjuro(nombreDeConjuro(conjuro));
  const lanzan = clasesDe(p).flatMap((x) => x.id ?? []);
  const suya = c && !c.clases.includes(lanzan[0]!) && lanzan.find((x) => c.clases.includes(x));
  return suya ? anotarConjuro(p, suya, c.nombre, c.nivel === 0 ? "truco" : undefined) : conjuro;
}

/** Arma el borrador del personaje a partir de los campos del PDF y anota cada número que no cuadra. */
export function importarHoja({ textos: t, marcados }: CamposPdf): Importacion {
  const avisos: Aviso[] = [];
  const avisar = (campo: string, enHoja: string, calculado: string, mensaje: string) =>
    avisos.push({ campo, enHoja, calculado, mensaje });
  /** Compara un número de la hoja con el calculado; si la hoja lo deja vacío, no avisa. */
  const comparar = (campo: string, nombre: string, calculado: number, signo = true) => {
    const enHoja = numero(t[campo]);
    if (enHoja !== null && enHoja !== calculado) {
      const f = signo ? conSigno : String;
      avisar(
        nombre,
        f(enHoja),
        f(calculado),
        `Tu hoja dice ${f(enHoja)}, pero con tus números da ${f(calculado)}.`,
      );
    }
  };

  // Lo imprescindible: sin esto no hay personaje.
  const faltan: string[] = [];
  const nombre = t.CharacterName ?? "";
  if (!nombre) faltan.push("nombre");
  // Con multiclase, "Guerrero 3 / Mago 2": la primera es con la que empezó.
  const partes = (t.ClassLevel ?? "").split(/[/,+]/).map((parte) => {
    const m = parte.trim().match(/^(.*?)\s*(?:lvl|nivel|niv\.?|level)?\s*(\d+)\s*$/i);
    return { clase: m?.[1]?.trim() ?? "", nivel: Number(m?.[2]) };
  });
  const clase = partes[0]!.clase;
  const nivel = partes.reduce((n, p) => n + p.nivel, 0);
  if (partes.some((p) => !p.clase || !(p.nivel >= 1)) || nivel > 20)
    faltan.push("clase y nivel (ej.: Guerrero 1, o Guerrero 3 / Mago 2)");
  const ids = partes.map((p) => reconocerClase(p.clase));
  if (partes.length > 1 && (ids.includes(null) || new Set(ids).size < ids.length))
    faltan.push("clases del manual, sin repetir (ej.: Guerrero 3 / Mago 2)");
  const otrasClases: OtraClase[] = partes
    .slice(1)
    .map((p, i) => ({ clase: ids[i + 1]!, subclase: null, nivel: p.nivel }));
  const atributos = {} as Record<Atributo, number>;
  for (const a of ATRIBUTOS) {
    const v = numero(t[`${ATRIBUTO_PDF[a]}score`]);
    if (v === null || v < 1 || v > 30) faltan.push(NOMBRE_ATRIBUTO[a]);
    else atributos[a] = v;
  }
  if (clase && !ids[0]) faltan.push(`una clase del manual ("${clase}" no es ninguna)`);
  if (faltan.length > 0) {
    throw new ErrorImportacion(`A la hoja le falta o tiene mal: ${faltan.join(", ")}.`);
  }
  const claseSrd = ids[0]!;
  const quien = { clase, subclase: null, nivel, otras_clases: otrasClases };
  // Nadie pasa de 20 (el bárbaro de nivel 20 llega a 24), y ni la mejor suerte con los dados da todo tan alto.
  const topeAtributo = enClase(quien, "barbaro").nivel >= 20 ? 24 : 20;
  const altos = ATRIBUTOS.filter((a) => atributos[a] > topeAtributo);
  if (altos.length)
    throw new ErrorImportacion(
      `Ningún atributo puede pasar de ${topeAtributo}: revisá ${altos.map((a) => NOMBRE_ATRIBUTO[a]).join(", ")}.`,
    );
  const suma = ATRIBUTOS.reduce((n, a) => n + atributos[a], 0);
  const topeSuma = 90 + 2 * Math.floor(nivel / 4);
  if (suma > topeSuma)
    throw new ErrorImportacion(
      `Tus atributos suman ${suma} y en el nivel ${nivel} no pueden pasar de ${topeSuma}: revisalos con tu grupo.`,
    );

  const prof = bonoCompetencia(nivel);
  const ficha: Ficha = {
    nivel,
    atributos,
    salvacionesCompetentes: ATRIBUTOS.filter((a) => marcados.has(`${ATRIBUTO_PDF[a]}savePROF`)),
    habilidadesCompetentes: (Object.keys(HABILIDAD_PDF) as Habilidad[]).filter((h) =>
      marcados.has(HABILIDAD_PDF[h][1]),
    ),
  };
  // Las salvaciones las da la clase con la que empezó; desde el nivel 4 una dote puede sumar otra, y el monje de
  // nivel 14 las tiene todas.
  const salvaciones = CLASES_INICIALES[claseSrd].salvaciones;
  const deMas = ficha.salvacionesCompetentes.filter((a) => !salvaciones.includes(a));
  if (enClase(quien, "monje").nivel < 14 && deMas.length > (nivel >= 4 ? 1 : 0)) {
    avisar(
      "Salvaciones",
      ficha.salvacionesCompetentes.map((a) => NOMBRE_ATRIBUTO[a]).join(", "),
      salvaciones.map((a) => NOMBRE_ATRIBUTO[a]).join(" y "),
      `Son las dos en las que es competente un ${claseSrd}.`,
    );
    ficha.salvacionesCompetentes = [...salvaciones];
  }
  const topeHabilidades = topeDeHabilidades(quien);
  if (ficha.habilidadesCompetentes.length > topeHabilidades)
    throw new ErrorImportacion(
      `Marcaste ${ficha.habilidadesCompetentes.length} habilidades con competencia y a tu personaje le tocan como mucho ${topeHabilidades}: desmarcá algunas en el PDF.`,
    );
  // La hoja no tiene casilla de pericia: si el total es competencia doble y su clase la da, es pericia.
  const topePericias =
    (enClase(quien, "picaro").nivel >= 6 ? 4 : enClase(quien, "picaro").nivel ? 2 : 0) +
    (enClase(quien, "bardo").nivel >= 10 ? 4 : enClase(quien, "bardo").nivel >= 3 ? 2 : 0) +
    (enClase(quien, "clerigo").nivel ? 2 : 0);
  ficha.pericias = ficha.habilidadesCompetentes
    .filter((h) => numero(t[HABILIDAD_PDF[h][0]]) === modificador(atributos[HABILIDADES[h]]) + 2 * prof)
    .slice(0, topePericias);
  const calc = calcularFicha(ficha);

  comparar("ProfBonus", "Bono de competencia", calc.bonoCompetencia);
  for (const a of ATRIBUTOS) {
    comparar(`${ATRIBUTO_PDF[a]}bonus`, `Modificador de ${NOMBRE_ATRIBUTO[a]}`, calc.modificadores[a]);
    comparar(`${ATRIBUTO_PDF[a]}save`, `Salvación de ${NOMBRE_ATRIBUTO[a]}`, calc.salvaciones[a]);
  }
  for (const h of Object.keys(HABILIDAD_PDF) as Habilidad[]) {
    comparar(HABILIDAD_PDF[h][0], `Habilidad ${h.replaceAll("_", " ")}`, calc.habilidades[h]);
  }
  comparar("PWP", "Percepción pasiva", calc.percepcionPasiva, false);
  comparar("Init", "Iniciativa", calc.iniciativa);

  // Puntos de golpe: en nivel 1 son fijos; después pueden haberse tirado, así que solo se revisa el rango posible.
  const modCon = calc.modificadores.con;
  let pvMax = numero(t.HPMax);
  const caras = dadoDeGolpe(claseSrd);
  // El nivel 1 es el máximo del dado de la primera clase; cada uno de los demás, el dado de la suya.
  const pvCon = (porNivel: (caras: number) => number) =>
    partes.reduce(
      (n, p, i) => n + (p.nivel - (i === 0 ? 1 : 0)) * Math.max(1, porNivel(dadoDeGolpe(p.clase)) + modCon),
      Math.max(1, caras + modCon),
    );
  const minimo = pvCon(() => 1);
  const maximo = pvCon((d) => d);
  const promedio = pvCon((d) => d / 2 + 1);
  if (pvMax === null || pvMax < minimo || pvMax > maximo) {
    const rango = minimo === maximo ? String(minimo) : `entre ${minimo} y ${maximo}`;
    avisar(
      "PV máximos",
      String(pvMax ?? "vacío"),
      String(promedio),
      `Con tu clase y Constitución tienen que ser ${rango}.`,
    );
    pvMax = promedio;
  }
  if (pvMax === null || pvMax < 1) throw new ErrorImportacion("A la hoja le faltan los PV máximos.");

  // CA: se recalcula si se reconoce la armadura.
  const textoArmadura = t.ArmorWorn ?? "";
  const armadura = reconocerArmadura(textoArmadura);
  const escudo = marcados.has("shieldyes") || /escudo|shield/i.test(textoArmadura);
  const caHoja = numero(t.AC) ?? numero(t.ACworn);
  // Una armadura que no es del manual no protege: cuenta como si no llevara.
  if (textoArmadura && !armadura && !/escudo|shield|ningun|sin armadura|ropa|t[uú]nica/i.test(textoArmadura))
    avisar(
      "Armadura",
      textoArmadura,
      "sin armadura",
      `"${textoArmadura}" no es una armadura del manual: tu CA se cuenta sin ella.`,
    );
  const raza = t.Race ?? "";
  const razaValida = numero(raza) === null && esRazaDelManual(raza);
  if (!razaValida)
    avisar(
      "Raza",
      raza || "vacía",
      "—",
      raza && numero(raza) === null
        ? `"${raza}" no es una raza del manual: contale al DM cuál es la tuya.`
        : "No entendí la raza: completala a mano.",
    );

  const rasgos = [...new Set([...lineas(t.FeaturesTraits), ...lineas(t.ProfsLangs)])].filter((r) => {
    if (!esPoderInventado(r)) return true;
    avisar(`Rasgo: ${r}`, r, "no se guarda", "Es un poder que no existe en las reglas.");
    return false;
  });
  const deQuien = { ...quien, atributos, rasgos, raza };

  // Lo que lleva puesto queda también en su equipo: si lo vende o lo pierde, la CA cambia sola.
  const suArmadura =
    armadura && (armaduraEn(textoArmadura) ? textoArmadura.trim() : nombreArmadura(armadura));
  const puesto: Puesto = { armadura: suArmadura, escudo: escudo ? "Escudo" : null };
  const ca = caDe(deQuien, puesto);
  if (caHoja !== ca) {
    const detalle = armadura ? `${textoArmadura}${escudo ? " con escudo" : ""}` : "sin armadura";
    avisar("Clase de armadura", String(caHoja ?? "vacía"), String(ca), `${detalle} y tu Destreza dan ${ca}.`);
  }

  // Ataques: las armas del manual, con el dado, el atributo y la competencia que les tocan. Lo demás no se guarda.
  const ataques: string[] = [];
  const revisarAtaque = (arma: string, bonoTexto: string, danioTexto: string) => {
    const r = ataqueDelManual(arma, danioTexto, deQuien);
    const enHoja = [bonoTexto, danioTexto].filter(Boolean).join(", ") || "sin números";
    if (!r)
      return avisar(
        `Ataque: ${arma}`,
        enHoja,
        "no se guarda",
        buscarConjuro(nombreDeConjuro(arma))
          ? "Es un conjuro: va en tu lista de conjuros, no en los ataques."
          : "No es un arma del manual. Si es algo especial, conseguilo jugando.",
      );
    if (numero(bonoTexto) !== r.bono || motivoProhibido(arma))
      avisar(
        `Ataque: ${arma}`,
        bonoTexto || "vacío",
        conSigno(r.bono),
        "Al dado se le suma tu atributo más la competencia (y el estilo de combate, si lo tenés).",
      );
    const danio = danioTexto.replace(/\s+/g, "").match(/^\d*d?\d+([+-]\d+)?/i)?.[0];
    if (danio !== r.danio)
      avisar(
        `Daño: ${arma}`,
        danioTexto || "vacío",
        r.danio,
        "Es el dado de esa arma en el manual más el atributo con el que pega.",
      );
    ataques.push(r.linea);
  };
  for (const n of [1, 2, 3])
    if (t[`Attack${n}`]) revisarAtaque(t[`Attack${n}`]!, t[`AtkBonus${n}`] ?? "", t[`Damage${n}`] ?? "");
  for (const l of lineas(t.AttacksSpellsMisc)) {
    const a = leerLineaDeAtaque(l);
    if (a) revisarAtaque(a.nombre, conSigno(a.bono), a.danio);
    // Una nota ("Ataque furtivo 1d6") se guarda tal cual solo si no es un ataque con dados propios.
    else if (!pareceAtaque(l) && !esPoderInventado(l)) ataques.push(l);
    else avisar(`Ataque: ${l}`, l, "no se guarda", "No es un arma del manual con sus números.");
  }

  // Conjuros: del manual, de su clase (o su raza) y que ya pueda lanzar en su nivel.
  const conjuros: string[] = [];
  const anotados = Object.keys(t)
    // La hoja numera un campo por conjuro ("Spells1014", "Spells 3"…); se juntan los que tienen algo.
    .filter((k) => /^spells? ?\d+$/i.test(k))
    .flatMap((k) => lineas(t[k]))
    .flatMap((l) => (buscarConjuro(nombreDeConjuro(l)) ? [l] : l.split(/[,;]/).map((x) => x.trim())))
    .filter(Boolean);
  for (const x of new Set(anotados)) {
    const c = buscarConjuro(nombreDeConjuro(x));
    if (c && puedeSaber(deQuien, c)) conjuros.push(deSuClase(quien, x));
    else
      avisar(
        `Conjuro: ${x}`,
        x,
        "no se guarda",
        c
          ? `${c.nombre} (${c.nivel === 0 ? "truco" : `nivel ${c.nivel}`}) no lo puede saber ${clase} de nivel ${nivel}.`
          : "No está en el Manual del Jugador.",
      );
  }
  const tope = topeDeConjuros(quien, calc.modificadores);
  const trucos = conjuros.filter((x) => buscarConjuro(nombreDeConjuro(x))!.nivel === 0).length;
  if (trucos > tope.trucos || conjuros.length - trucos > tope.conjuros)
    throw new ErrorImportacion(
      `Anotaste ${trucos} trucos y ${conjuros.length - trucos} conjuros, y a tu personaje le tocan como mucho ${tope.trucos} y ${tope.conjuros}: sacá los que sobran del PDF.`,
    );

  const equipo = lineas(t.Equipment).filter((x) => {
    const motivo = motivoProhibido(x);
    if (motivo) avisar(`Equipo: ${x}`, x, "no se guarda", `No podés empezar con eso: ${motivo}.`);
    return !motivo;
  });
  // La que ya figura en su equipo no se repite.
  puesto.armadura = armadura && (equipo.find((x) => armaduraEn(x) === armadura) ?? puesto.armadura);
  puesto.escudo = escudo ? (equipo.find(esEscudo) ?? puesto.escudo) : null;
  for (const x of [puesto.armadura, puesto.escudo]) if (x && !equipo.includes(x)) equipo.push(x);

  let xp = Math.max(0, numero(t.ExperiencePoints) ?? 0);
  if (nivelPorXp(xp) !== nivel) {
    if (xp > 0)
      avisar(
        "Experiencia",
        String(xp),
        String(xpParaNivel(nivel)),
        `Con ${xp} XP corresponde el nivel ${nivelPorXp(xp)}, no el ${nivel}.`,
      );
    xp = xpParaNivel(nivel);
  }

  const monedas = {} as Borrador["monedas"];
  for (const [clave, campo] of Object.entries(MONEDAS) as [keyof typeof MONEDAS, string][]) {
    monedas[clave] = Math.max(0, numero(t[campo]) ?? 0);
  }
  const enOro =
    monedas.cobre / 100 + monedas.plata / 10 + monedas.electro / 2 + monedas.oro + monedas.platino * 10;
  const topeOro = topeDeOro(nivel);
  if (enOro > topeOro) {
    avisar(
      "Monedas",
      `${Math.round(enOro)} de oro`,
      `${topeOro} de oro`,
      `Es lo más que puede tener al empezar un personaje de nivel ${nivel}: el resto se gana jugando.`,
    );
    Object.assign(monedas, { cobre: 0, plata: 0, electro: 0, oro: topeOro, platino: 0 });
  }

  // La raza más veloz anda a 35 pies; el monje y el bárbaro ganan velocidad con los niveles.
  const nivelMonje = enClase(quien, "monje").nivel;
  const topeVelocidad =
    35 +
    (nivelMonje >= 2 ? 10 + 5 * Math.floor((nivelMonje - 2) / 4) : 0) +
    (enClase(quien, "barbaro").nivel >= 5 ? 10 : 0) +
    (nivel >= 4 ? 10 : 0);
  let velocidad = numero(t.Speed) ?? 30;
  if (velocidad < 5 || velocidad > topeVelocidad) {
    avisar("Velocidad", String(velocidad), "30", `En tu nivel no puede pasar de ${topeVelocidad} pies.`);
    velocidad = 30;
  }

  return {
    borrador: {
      nombre,
      raza: razaValida ? raza : "",
      clase: claseSrd,
      nivel,
      ...(otrasClases.length && { otrasClases }),
      xp,
      trasfondo: t.Background ?? "",
      alineamiento: t.Alignment ?? "",
      atributos,
      pvMax,
      pvActual: Math.min(pvMax, Math.max(0, numero(t.CurrentHP) ?? pvMax)),
      pvTemp: Math.max(0, numero(t.TempHP) ?? 0),
      ca,
      puesto,
      velocidad,
      competencias: [
        ...ficha.salvacionesCompetentes.map((a) => `salvacion:${a}`),
        ...ficha.habilidadesCompetentes.map((h) => `habilidad:${h}`),
        ...ficha.pericias.map((h) => `pericia:${h}`),
      ],
      rasgos,
      equipo,
      ataques,
      conjuros,
      monedas,
      historia: t.Backstory ?? "",
      inspiracion: marcados.has("InspYes"),
    },
    avisos,
  };
}
