import {
  ATRIBUTOS,
  bonoAtaque,
  bonoCompetencia,
  calcularFicha,
  claseArmadura,
  dadoDeGolpe,
  HABILIDADES,
  modificador,
  nivelPorXp,
  NOMBRE_ATRIBUTO,
  reconocerArmadura,
  reconocerClase,
  type Atributo,
  type Ficha,
  type Habilidad,
} from "@/modulos/reglas";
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
  nivel: number;
  xp: number;
  trasfondo: string;
  alineamiento: string;
  atributos: Record<Atributo, number>;
  pvMax: number;
  pvActual: number;
  pvTemp: number;
  ca: number;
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
  const claseNivel = (t.ClassLevel ?? "").match(/^(.*?)\s*(?:lvl|nivel|niv\.?|level)?\s*(\d+)\s*$/i);
  const clase = claseNivel?.[1]?.trim() ?? "";
  const nivel = Number(claseNivel?.[2]);
  if (!clase || !Number.isInteger(nivel) || nivel < 1 || nivel > 20)
    faltan.push("clase y nivel (ej.: Guerrero 1)");
  if (clase.includes("/")) faltan.push("una sola clase (todavía no hay multiclase)");
  const atributos = {} as Record<Atributo, number>;
  for (const a of ATRIBUTOS) {
    const v = numero(t[`${ATRIBUTO_PDF[a]}score`]);
    if (v === null || v < 1 || v > 30) faltan.push(NOMBRE_ATRIBUTO[a]);
    else atributos[a] = v;
  }
  if (faltan.length > 0) {
    throw new ErrorImportacion(`A la hoja le falta o tiene mal: ${faltan.join(", ")}.`);
  }

  const prof = bonoCompetencia(nivel);
  const ficha: Ficha = {
    nivel,
    atributos,
    salvacionesCompetentes: ATRIBUTOS.filter((a) => marcados.has(`${ATRIBUTO_PDF[a]}savePROF`)),
    habilidadesCompetentes: (Object.keys(HABILIDAD_PDF) as Habilidad[]).filter((h) =>
      marcados.has(HABILIDAD_PDF[h][1]),
    ),
  };
  // La hoja no tiene casilla de pericia: si el total es competencia doble, es pericia.
  ficha.pericias = ficha.habilidadesCompetentes.filter(
    (h) => numero(t[HABILIDAD_PDF[h][0]]) === modificador(atributos[HABILIDADES[h]]) + 2 * prof,
  );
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
  const claseSrd = reconocerClase(clase);
  let pvMax = numero(t.HPMax);
  if (claseSrd) {
    const caras = dadoDeGolpe(claseSrd);
    const minimo = Math.max(1, caras + modCon) + (nivel - 1) * Math.max(1, 1 + modCon);
    const maximo = Math.max(1, caras + modCon) + (nivel - 1) * Math.max(1, caras + modCon);
    const promedio = Math.max(1, caras + modCon) + (nivel - 1) * Math.max(1, caras / 2 + 1 + modCon);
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
  } else {
    avisar(
      "Clase",
      clase,
      "—",
      `No reconozco la clase "${clase}": los PV y el dado de golpe no se pudieron revisar.`,
    );
  }
  if (pvMax === null || pvMax < 1) throw new ErrorImportacion("A la hoja le faltan los PV máximos.");

  // CA: se recalcula si se reconoce la armadura.
  const textoArmadura = t.ArmorWorn ?? "";
  const armadura = reconocerArmadura(textoArmadura);
  const escudo = marcados.has("shieldyes") || /escudo|shield/i.test(textoArmadura);
  const caHoja = numero(t.AC) ?? numero(t.ACworn);
  let ca = caHoja;
  if (textoArmadura && !armadura) {
    avisar(
      "Armadura",
      textoArmadura,
      "—",
      `No reconozco la armadura "${textoArmadura}": revisá la CA a mano.`,
    );
  } else if (!(armadura === null && (claseSrd === "barbaro" || claseSrd === "monje"))) {
    // shortcut: bárbaros y monjes sin armadura usan Defensa sin armadura; se agrega con los rasgos de clase.
    const caCalculada = claseArmadura({ armadura, modDes: calc.modificadores.des, escudo });
    if (caHoja !== caCalculada) {
      const detalle = armadura ? `${textoArmadura}${escudo ? " con escudo" : ""}` : "sin armadura";
      avisar(
        "Clase de armadura",
        String(caHoja ?? "vacía"),
        String(caCalculada),
        `${detalle} y tu Destreza dan ${caCalculada}.`,
      );
    }
    ca = caCalculada;
  }
  if (ca === null) throw new ErrorImportacion("A la hoja le falta la clase de armadura (CA).");

  // Ataques: se guardan como texto para el DM y, si el bono no cuadra, se avisa.
  const ataques: string[] = [];
  for (const n of [1, 2, 3]) {
    const arma = t[`Attack${n}`] ?? "";
    if (!arma) continue;
    const detalle = [t[`AtkBonus${n}`], t[`Damage${n}`]].filter(Boolean).join(", ");
    ataques.push(detalle ? `${arma}: ${detalle}` : arma);
    const opciones = { fue: bonoAtaque(ficha, "fue"), des: bonoAtaque(ficha, "des") };
    const bono = numero(t[`AtkBonus${n}`]);
    const usa = (Object.keys(opciones) as ("fue" | "des")[]).filter((a) => opciones[a] === bono);
    if (bono !== null && usa.length === 0) {
      avisar(
        `Ataque: ${arma}`,
        conSigno(bono),
        opciones.fue === opciones.des
          ? conSigno(opciones.fue)
          : `${conSigno(opciones.fue)} (Fuerza) o ${conSigno(opciones.des)} (Destreza)`,
        "No coincide con tu atributo más competencia. Si tenés un estilo de combate como Arquería (+2 a distancia), puede estar bien.",
      );
    }
    const danio = (t[`Damage${n}`] ?? "").replace(/\s+/g, "").match(/\d*d\d+([+-]\d+)?/i);
    if (danio) {
      const mod = Number(danio[1] ?? 0);
      const validos = (usa.length > 0 ? usa : (["fue", "des"] as const)).map((a) => calc.modificadores[a]);
      if (!validos.includes(mod)) {
        avisar(
          `Daño: ${arma}`,
          danio[0],
          [...new Set(validos)].map(conSigno).join(" o "),
          "Al daño se le suma el mismo atributo que al ataque. Si tenés el estilo Duelo (+2), puede estar bien.",
        );
      }
    }
  }

  const xp = numero(t.ExperiencePoints) ?? 0;
  if (xp > 0 && nivelPorXp(Math.max(0, xp)) !== nivel) {
    avisar(
      "Experiencia",
      String(xp),
      `nivel ${nivelPorXp(Math.max(0, xp))}`,
      `Con ${xp} XP corresponde otro nivel que ${nivel}.`,
    );
  }
  const raza = t.Race ?? "";
  if (!raza || numero(raza) !== null)
    avisar("Raza", raza || "vacía", "—", "No entendí la raza: completala a mano.");

  const monedas = {} as Borrador["monedas"];
  for (const [clave, campo] of Object.entries(MONEDAS) as [keyof typeof MONEDAS, string][]) {
    monedas[clave] = Math.max(0, numero(t[campo]) ?? 0);
  }

  return {
    borrador: {
      nombre,
      raza: numero(raza) === null ? raza : "",
      clase: claseSrd ?? clase,
      nivel,
      xp: Math.max(0, xp),
      trasfondo: t.Background ?? "",
      alineamiento: t.Alignment ?? "",
      atributos,
      pvMax,
      pvActual: Math.min(pvMax, Math.max(0, numero(t.CurrentHP) ?? pvMax)),
      pvTemp: Math.max(0, numero(t.TempHP) ?? 0),
      ca,
      velocidad: numero(t.Speed) ?? 30,
      competencias: [
        ...ficha.salvacionesCompetentes.map((a) => `salvacion:${a}`),
        ...ficha.habilidadesCompetentes.map((h) => `habilidad:${h}`),
        ...ficha.pericias.map((h) => `pericia:${h}`),
      ],
      rasgos: [...new Set([...lineas(t.FeaturesTraits), ...lineas(t.ProfsLangs)])],
      equipo: lineas(t.Equipment),
      ataques: [...ataques, ...lineas(t.AttacksSpellsMisc)],
      // La hoja numera un campo por conjuro ("Spells1014", "Spells 3"…); se juntan los que tienen algo.
      conjuros: Object.keys(t)
        .filter((k) => /^spells? ?\d+$/i.test(k))
        .flatMap((k) => lineas(t[k])),
      monedas,
      historia: t.Backstory ?? "",
      inspiracion: marcados.has("InspYes"),
    },
    avisos,
  };
}
