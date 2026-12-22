import {
  bonoCompetencia,
  clasesDe,
  CLASES_INICIALES,
  CONJUROS_INICIALES,
  conjurosPorSubclase,
  dadoArtesMarciales,
  enClase,
  esSubclaseArcana,
  leerLineaDeAtaque,
  magiaDelNivel,
  modDeArma,
  modificador,
  nivelMaximoDeConjuro,
  PREFIJOS_DE_CONJUROS,
  reconocerArma,
  SIMPLES,
  type Atributo,
  sabeUsarArma,
  type ConClases,
  type ConEquipo,
} from "@/modulos/reglas";
import type { Conjuro } from "./conjuros";

// Qué puede traer un personaje nuevo: solo lo del Manual del Jugador y a su nivel. Los objetos mágicos y los poderes
// raros se consiguen jugando (los da el DM con dar_objeto), no anotándolos en la hoja.

const clave = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const PODER = /inmortal|invencib|invulnerab|indestructib|todopoderos|omnipot|omniscien|infinit|ilimitad/;
const MAGICO =
  /\+\s*\d|\bmagic[oa]s?\b|encantad|hechizad|legendari|artefacto|teletransport|invisib|\bpocion|\bque (da|otorga|permite|concede|cura|lanza|dispara|mata|revive|controla|absorbe)\b/;
const DE_OTRA_EPOCA =
  /pistola|rifle|fusil|escopeta|ametrallad|revolver|granadas?\b|dinamita|\bbombas?\b|laser|misil|explosivo|sable de luz|celular/;

/** Por qué no puede empezar con eso, o null si es equipo común. */
export function motivoProhibido(linea: string): string | null {
  const t = clave(linea);
  if (PODER.test(t)) return "es un poder que no existe en las reglas";
  if (DE_OTRA_EPOCA.test(t)) return "no existe en este mundo";
  if (MAGICO.test(t)) return "los objetos mágicos se consiguen jugando";
  return null;
}
/** Un rasgo anotado en la hoja que no puede ser ("Inmortal", "daño infinito"). */
export const esPoderInventado = (rasgo: string) => PODER.test(clave(rasgo));

/** Lo que da un trasfondo: cosas comunes, sin armas, armaduras ni magia (esas vienen con la clase o jugando). */
export function esDeTrasfondo(linea: string) {
  const arma = reconocerArma(linea);
  return (
    !motivoProhibido(linea) &&
    (!arma || arma.nombre === "Bastón") &&
    !/armadura|\bcota\b|coraza|\bescudo\b(?! de armas)/.test(clave(linea))
  );
}

const RAZAS_DEL_MANUAL =
  /human|elf|drow|enan|dwarf|median|halfling|draconid|dragonborn|gnom|semiorc|half-?orc|tiflin|tiefling/;
export const esRazaDelManual = (raza: string) => RAZAS_DEL_MANUAL.test(clave(raza));

/** Los que da la raza: a los elfos altos un truco de mago; a tiflins, gnomos de los bosques y drows, los suyos. */
function deRaza(raza: string, nivel: number, c: Conjuro) {
  const r = clave(raza);
  const suyos: [RegExp, [string, number][]][] = [
    [
      /tiflin|tiefling/,
      [
        ["Taumaturgia", 1],
        ["Reprensión infernal", 3],
        ["Oscuridad", 5],
      ],
    ],
    [/gnom/, [["Ilusión menor", 1]]],
    [
      /drow|oscuro/,
      [
        ["Luces danzantes", 1],
        ["Fuego feérico", 3],
        ["Oscuridad", 5],
      ],
    ],
  ];
  if (/elf/.test(r) && !/semi|half/.test(r) && c.nivel === 0 && c.clases.includes("mago")) return true;
  return suyos.some(
    ([raza, lista]) => raza.test(r) && lista.some(([n, min]) => n === c.nombre && nivel >= min),
  );
}

/** Si lo puede saber con sus clases, su nivel, su raza y sus dotes. */
export function puedeSaber(p: ConClases & { raza: string; rasgos: string[] }, c: Conjuro): boolean {
  if (deRaza(p.raza, p.nivel, c)) return true;
  // Los que eligió por una dote, su pacto o su subclase quedan anotados en un rasgo.
  if (
    p.rasgos.some((r) =>
      PREFIJOS_DE_CONJUROS.some(
        (x) =>
          r.startsWith(`${x}: `) &&
          r
            .slice(x.length + 2)
            .split(", ")
            .includes(c.nombre),
      ),
    )
  )
    return true;
  if (c.nivel <= 1 && p.rasgos.some((r) => /iniciado en la magia|magic initiate/.test(clave(r)))) return true;
  return clasesDe(p).some(({ id, nivel, subclase }) => {
    if (!id) return false;
    // Caballero arcano y bribón arcano: conjuros de mago desde el nivel 3 (en el PDF no figura la subclase).
    if ((id === "guerrero" || id === "picaro") && nivel >= 3 && (!subclase || esSubclaseArcana(id, subclase)))
      return c.clases.includes("mago") && c.nivel <= nivelMaximoDeConjuro(id, nivel, true);
    const lanza = c.nivel === 0 ? !!CONJUROS_INICIALES[id] : nivelMaximoDeConjuro(id, nivel) > 0;
    // Arcano místico del brujo: del 6 al 9.
    const tope =
      id === "brujo" && nivel >= 11 ? Math.min(9, Math.ceil(nivel / 2)) : nivelMaximoDeConjuro(id, nivel);
    const deSuLista =
      c.clases.includes(id) ||
      conjurosPorSubclase(id).includes(c.nombre) ||
      (id === "bardo" && nivel >= 10) ||
      (id === "brujo" && nivel >= 3 && c.nivel === 0);
    return lanza && c.nivel <= tope && deSuLista;
  });
}

/**
 * El tope de trucos y de conjuros que puede traer anotados. Es generoso (cuenta los que podrían sumar la raza, la
 * subclase y las dotes, y el doble para el libro del mago): corta el exceso, no discute por uno.
 */
export function topeDeConjuros(p: ConClases, mod: Record<Atributo, number>) {
  let trucos = 3;
  let conjuros = 1;
  for (const { id, nivel } of clasesDe(p)) {
    if (!id) continue;
    const inicial = CONJUROS_INICIALES[id];
    trucos += inicial?.trucos ?? 0;
    let sabe = typeof inicial?.conjuros === "number" ? inicial.conjuros : 0;
    for (let n = 2; n <= nivel; n++) {
      const m = magiaDelNivel(id, n, mod);
      trucos += m.trucos;
      sabe += m.conjuros + (m.arcano ? 1 : 0);
    }
    if (id === "mago") sabe *= 2;
    const preparados = magiaDelNivel(id, nivel, mod).preparados;
    if (preparados !== null) sabe = preparados + 2 * Math.min(5, nivelMaximoDeConjuro(id, nivel));
    if ((id === "guerrero" || id === "picaro") && nivel >= 3) {
      trucos += 3;
      sabe += nivel;
    }
    conjuros += sabe;
  }
  return { trucos, conjuros };
}

/** Cuántas habilidades con competencia puede tener: las de su clase, su trasfondo, su raza y lo que suma subiendo. */
export const topeDeHabilidades = (p: ConClases) =>
  clasesDe(p).reduce((n, c, i) => n + (i === 0 && c.id ? CLASES_INICIALES[c.id].cuantas : 1), 0) +
  4 +
  (p.nivel >= 3 ? 3 : 0) +
  (enClase(p, "clerigo").nivel ? 2 : 0);

/** Lo más que puede traer en monedas (en oro) según su nivel: la riqueza inicial del SRD. */
export const topeDeOro = (nivel: number) =>
  nivel >= 17 ? 22500 : nivel >= 11 ? 7500 : nivel >= 5 ? 750 : 250;

/**
 * Un ataque de la hoja con los números que le corresponden: el dado del arma del manual, su atributo y la
 * competencia (más el estilo de combate, si lo tiene). null si no es un arma: los conjuros van en su lista.
 */
export function ataqueDelManual(
  nombre: string,
  danio: string,
  p: ConEquipo & { atributos: Record<Atributo, number>; rasgos: string[] },
): { linea: string; bono: number; danio: string } | null {
  const conEstilo = (["guerrero", "paladin", "explorador"] as const).some((c) => enClase(p, c).nivel > 0);
  const estilo = (patron: RegExp) => conEstilo && p.rasgos.some((r) => patron.test(clave(r)));
  const arma = reconocerArma(nombre);
  // Con un arma que no sabe usar, pega sin la competencia.
  const prof = !arma || sabeUsarArma(p, arma) ? bonoCompetencia(p.nivel) : 0;
  const signo = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
  const armar = (dado: string, mod: number, tipo: string, extra = 0, extraDanio = 0) => {
    const suma = mod + extraDanio;
    const d = `${dado}${suma ? signo(suma) : ""}`;
    const bono = mod + prof + extra;
    const limpio = nombre.replace(/\s*\+\s*\d+/g, "").trim();
    return { linea: `${limpio}: ${signo(bono)}, ${d} ${tipo}`, bono, danio: d };
  };
  if (arma) {
    const mod = modDeArma(arma, p.atributos);
    const aDosManos = !!arma.versatil && danio.replace(/\s/g, "").includes(arma.versatil);
    const monje = enClase(p, "monje").nivel;
    // Artes marciales: las armas de monje pegan con Destreza si es mejor.
    const deMonje =
      monje > 0 &&
      !arma.largo &&
      // La espada corta y las simples cuerpo a cuerpo que no piden las dos manos.
      (arma.nombre === "Espada corta" || (SIMPLES.includes(arma.nombre) && arma.nombre !== "Gran garrote"));
    return armar(
      aDosManos ? arma.versatil! : arma.dado,
      deMonje ? Math.max(mod, modificador(p.atributos.des)) : mod,
      arma.tipo,
      arma.largo && estilo(/arqueria|archery/) ? 2 : 0,
      !arma.largo && !aDosManos && !/^2d6|^1d1[02]/.test(arma.dado) && estilo(/duelo|dueling/) ? 2 : 0,
    );
  }
  if (/desarmad|punetazo|\bpuno|patada|unarmed/.test(clave(nombre))) {
    const monje = enClase(p, "monje").nivel;
    const mod = monje
      ? Math.max(modificador(p.atributos.fue), modificador(p.atributos.des))
      : modificador(p.atributos.fue);
    return armar(monje ? `1d${dadoArtesMarciales(monje)}` : "1", mod, "contundente");
  }
  return null;
}

/** Sus ataques anotados; los de un arma que no sabe usar, con sus números sin la competencia. */
export const ataquesConLoQueSabe = (ataques: string[], p: Parameters<typeof ataqueDelManual>[2]) =>
  ataques.map((linea) => {
    const a = leerLineaDeAtaque(linea);
    const arma = a && reconocerArma(a.nombre);
    return arma && !sabeUsarArma(p, arma) ? ataqueDelManual(a.nombre, a.danio, p)!.linea : linea;
  });

/** Si una línea suelta de la hoja es un ataque (trae dados o bono) y no una nota. */
export const pareceAtaque = (linea: string) => !!leerLineaDeAtaque(linea) || /\d+d\d+/i.test(linea);
