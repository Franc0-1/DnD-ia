import type { Clase } from "./clases";
import type { Condicion } from "./condiciones";
import type { TipoDanio } from "./danio";
import { modificador, type Atributo } from "./ficha";
import { enClase, type ConClases } from "./multiclase";
import type { Descanso, Quien } from "./rasgos";
import { tieneSubclase } from "./subclases";

// Los rasgos de subclase y las dotes que se usan a propósito, con sus números: qué gastan, qué salvación piden y qué
// hacen. El DM los usa con usar_rasgo y el sistema los resuelve con estos datos. Los que siempre están (una
// resistencia, un golpe divino) no van acá: los aplica cada cuenta.

export interface RasgoActivo {
  nombre: string;
  /** De una subclase desde ese nivel de la clase, o de una dote. */
  de: { clase: Clase; subclase: string; nivel: number } | { dote: string };
  gasta: "accion" | "adicional" | "reaccion" | "nada";
  /** Usos propios, o lo que gasta de otro rasgo (canalizar divinidad, ki, superioridad). */
  usos?: { max: number | ((q: Quien) => number); recupera: Descanso };
  costo?: { recurso: string; cuanto: number };
  /** Fuera de combate nomás. */
  enPaz?: true;
  salva?: {
    atributo: Atributo;
    /** Con qué atributo suyo se calcula la CD. */
    cd: Atributo;
    /** Todos los enemigos a esa distancia; sin esto, uno solo (`alcance`). */
    radio?: number;
    alcance?: number;
    /** Solo a criaturas de estos tipos. */
    solo?: string[];
    /** Lo que le queda si falla; con dos, elige. */
    condicion?: [Condicion, ...Condicion[]];
    dura?: "repite" | "un_turno" | "minuto";
    danio?: { dados: (nivel: number) => string; tipo: TipoDanio };
  };
  /** Se teletransporta hasta esa distancia (a la casilla que diga). */
  teleporta?: number;
  /** Queda invisible: hasta que empiece o hasta que termine su próximo turno, o mientras quiera. */
  invisible?: "un_turno" | "siempre";
  /** Su próxima tirada de d20 (o la del aliado): con ventaja, o con esto sumado. */
  proxima?: { ventaja?: true; bono?: number; dados?: string; aOtro?: true };
  /** Ataca con ventaja a ese enemigo: toda la pelea, o este turno. */
  contra?: { dura: "pelea" | "turno"; alcance: number };
  /** Qué pasa, para que el DM lo cuente. */
  texto: string;
}

const un = (recupera: Descanso, max: number | ((q: Quien) => number) = 1) => ({ max, recupera });
const canalizar = { recurso: "canalizar_divinidad", cuanto: 1 };
const de = (clase: Clase, subclase: string, nivel: number) => ({ clase, subclase, nivel });

const ACTIVOS = {
  presencia_feerica: {
    nombre: "Presencia feérica",
    de: de("brujo", "La Archihada", 1),
    gasta: "accion",
    usos: un("corto"),
    salva: { atributo: "sab", cd: "car", radio: 10, condicion: ["asustado", "hechizado"], dura: "un_turno" },
    texto:
      "quienes están a 10 pies y fallan quedan hechizados o asustados hasta el final de su próximo turno",
  },
  escape_brumoso: {
    nombre: "Escape brumoso",
    de: de("brujo", "La Archihada", 6),
    gasta: "reaccion",
    usos: un("corto"),
    teleporta: 60,
    invisible: "un_turno",
    texto: "al recibir daño desaparece en la niebla y reaparece hasta a 60 pies, invisible",
  },
  delirio_oscuro: {
    nombre: "Delirio oscuro",
    de: de("brujo", "La Archihada", 14),
    gasta: "accion",
    usos: un("corto"),
    salva: { atributo: "sab", cd: "car", alcance: 60, condicion: ["hechizado", "asustado"], dura: "minuto" },
    texto: "hunde a una criatura en un reino de ilusión durante un minuto, o hasta que la dañen",
  },
  conocimiento_de_las_edades: {
    nombre: "Conocimiento de las edades",
    de: de("clerigo", "Dominio del Conocimiento", 2),
    gasta: "accion",
    costo: canalizar,
    texto: "durante 10 minutos tiene competencia en la habilidad o herramienta que eligió",
  },
  leer_pensamientos: {
    nombre: "Leer pensamientos",
    de: de("clerigo", "Dominio del Conocimiento", 6),
    gasta: "accion",
    costo: canalizar,
    salva: { atributo: "sab", cd: "sab", alcance: 60 },
    texto: "si falla, le lee la mente un minuto y puede cortarlo para sugerirle algo sin otra salvación",
  },
  bendicion_del_dios_de_la_guerra: {
    nombre: "Bendición del dios de la guerra",
    de: de("clerigo", "Dominio de la Guerra", 6),
    gasta: "reaccion",
    costo: canalizar,
    proxima: { bono: 10, aOtro: true },
    texto: "un aliado a 30 pies suma 10 a su ataque",
  },
  resplandor_del_alba: {
    nombre: "Resplandor del alba",
    de: de("clerigo", "Dominio de la Luz", 2),
    gasta: "accion",
    costo: canalizar,
    salva: {
      atributo: "con",
      cd: "sab",
      radio: 30,
      danio: { dados: (n) => `2d10+${n}`, tipo: "radiante" },
    },
    texto: "disipa la oscuridad mágica a 30 pies y quema a los enemigos; si salvan, la mitad",
  },
  corona_de_luz: {
    nombre: "Corona de luz",
    de: de("clerigo", "Dominio de la Luz", 17),
    gasta: "accion",
    texto:
      "un minuto de luz de sol a 60 pies: ahí los enemigos salvan con desventaja contra fuego y radiante (pasá modo desventaja)",
  },
  hechizar_animales_y_plantas: {
    nombre: "Hechizar animales y plantas",
    de: de("clerigo", "Dominio de la Naturaleza", 2),
    gasta: "accion",
    costo: canalizar,
    salva: {
      atributo: "sab",
      cd: "sab",
      radio: 30,
      solo: ["bestia", "planta"],
      condicion: ["hechizado"],
      dura: "minuto",
    },
    texto: "los animales y plantas que fallan quedan amistosos un minuto o hasta que los dañen",
  },
  bendicion_del_tramposo: {
    nombre: "Bendición del tramposo",
    de: de("clerigo", "Dominio de la Superchería", 1),
    gasta: "accion",
    texto: "otro personaje tiene ventaja en Sigilo durante una hora",
  },
  invocar_duplicidad: {
    nombre: "Invocar duplicidad",
    de: de("clerigo", "Dominio de la Superchería", 2),
    gasta: "accion",
    costo: canalizar,
    contra: { dura: "pelea", alcance: 30 },
    texto:
      "una copia ilusoria por un minuto (concentración): se pone al lado del enemigo elegido y lo ataca con ventaja",
  },
  capa_de_sombras_del_dominio: {
    nombre: "Capa de sombras (dominio)",
    de: de("clerigo", "Dominio de la Superchería", 6),
    gasta: "accion",
    costo: canalizar,
    invisible: "un_turno",
    texto: "invisible hasta el final de su próximo turno, o hasta que ataque o lance un conjuro",
  },
  carga_arcana: {
    nombre: "Carga arcana",
    de: de("guerrero", "Caballero arcano", 15),
    gasta: "nada",
    teleporta: 30,
    texto: "al usar Oleada de acción se teletransporta hasta 30 pies",
  },
  mareas_del_caos: {
    nombre: "Mareas de caos",
    de: de("hechicero", "Magia salvaje", 1),
    gasta: "nada",
    usos: un("largo"),
    proxima: { ventaja: true },
    texto: "su próxima tirada de d20 es con ventaja",
  },
  curvar_la_suerte: {
    nombre: "Curvar la suerte",
    de: de("hechicero", "Magia salvaje", 6),
    gasta: "reaccion",
    costo: { recurso: "puntos_de_hechiceria", cuanto: 2 },
    proxima: { dados: "1d4", aOtro: true },
    texto: "suma o resta 1d4 a la próxima tirada de otra criatura",
  },
  transposicion_benigna: {
    nombre: "Transposición benigna",
    de: de("mago", "Escuela de Conjuración", 6),
    gasta: "accion",
    usos: un("largo"),
    teleporta: 30,
    texto: "se teletransporta hasta 30 pies; vuelve a poder al lanzar una conjuración con espacio",
  },
  mirada_hipnotica: {
    nombre: "Mirada hipnótica",
    de: de("mago", "Escuela de Encantamiento", 2),
    gasta: "accion",
    salva: { atributo: "sab", cd: "intel", alcance: 5, condicion: ["incapacitado"], dura: "un_turno" },
    texto:
      "si falla queda quieto e incapacitado hasta el final de su próximo turno; con la acción lo mantiene",
  },
  comandar_muertos_vivientes: {
    nombre: "Comandar muertos vivientes",
    de: de("mago", "Escuela de Nigromancia", 14),
    gasta: "accion",
    salva: {
      atributo: "car",
      cd: "intel",
      alcance: 60,
      solo: ["muerto viviente"],
      condicion: ["hechizado"],
      dura: "minuto",
    },
    texto: "si falla, el muerto viviente lo obedece",
  },
  tercer_ojo: {
    nombre: "El tercer ojo",
    de: de("mago", "Escuela de Adivinación", 10),
    gasta: "accion",
    usos: un("corto"),
    texto:
      "hasta el próximo descanso ve en la oscuridad 60 pies, lo etéreo, lo invisible a 10 pies, o lee todo idioma",
  },
  paso_sombrio: {
    nombre: "Paso sombrío",
    de: de("monje", "Camino de la Sombra", 6),
    gasta: "adicional",
    teleporta: 60,
    proxima: { ventaja: true },
    texto: "salta de una sombra a otra hasta 60 pies, y su próximo ataque de cerca es con ventaja",
  },
  capa_de_sombras: {
    nombre: "Capa de sombras",
    de: de("monje", "Camino de la Sombra", 11),
    gasta: "accion",
    invisible: "siempre",
    texto: "en la penumbra o a oscuras, invisible hasta que ataque, lance un conjuro o lo alcance la luz",
  },
  ira_de_la_naturaleza: {
    nombre: "Ira de la naturaleza",
    de: de("paladin", "Juramento de los Ancestros", 3),
    gasta: "accion",
    costo: canalizar,
    salva: { atributo: "fue", cd: "car", alcance: 10, condicion: ["restringido"], dura: "repite" },
    texto: "enredaderas espectrales apresan a una criatura a 10 pies",
  },
  expulsar_a_los_infieles: {
    nombre: "Expulsar a los infieles",
    de: de("paladin", "Juramento de los Ancestros", 3),
    gasta: "accion",
    costo: canalizar,
    salva: {
      atributo: "sab",
      cd: "car",
      radio: 30,
      solo: ["feerico", "infernal", "demonio", "diablo"],
      condicion: ["asustado"],
      dura: "minuto",
    },
    texto: "los feéricos e infernales a 30 pies que fallan huyen un minuto o hasta que los dañen",
  },
  campeon_ancestral: {
    nombre: "Campeón ancestral",
    de: de("paladin", "Juramento de los Ancestros", 20),
    gasta: "accion",
    usos: un("largo"),
    texto:
      "un minuto: recupera 10 PV al empezar cada turno (usá curar), lanza conjuros de acción con la adicional y los enemigos a 10 pies salvan con desventaja contra él",
  },
  renunciar_al_enemigo: {
    nombre: "Renunciar al enemigo",
    de: de("paladin", "Juramento de Venganza", 3),
    gasta: "accion",
    costo: canalizar,
    salva: { atributo: "sab", cd: "car", alcance: 60, condicion: ["asustado"], dura: "minuto" },
    texto: "si falla queda asustado y sin poder moverse; si salva, se mueve a la mitad un minuto",
  },
  voto_de_enemistad: {
    nombre: "Voto de enemistad",
    de: de("paladin", "Juramento de Venganza", 3),
    gasta: "adicional",
    costo: canalizar,
    contra: { dura: "pelea", alcance: 10 },
    texto: "un minuto de ventaja en los ataques contra esa criatura",
  },
  angel_vengador: {
    nombre: "Ángel vengador",
    de: de("paladin", "Juramento de Venganza", 20),
    gasta: "accion",
    usos: un("largo"),
    salva: { atributo: "sab", cd: "car", radio: 30, condicion: ["asustado"], dura: "minuto" },
    texto: "una hora con alas (vuela 60 pies) y un aura a 30 pies que asusta",
  },
  bribon_versatil: {
    nombre: "Bribón versátil",
    de: de("picaro", "Bribón arcano", 13),
    gasta: "adicional",
    contra: { dura: "turno", alcance: 30 },
    texto: "su Mano de mago distrae a uno: lo ataca con ventaja hasta el final del turno",
  },
  ladron_de_conjuros: {
    nombre: "Ladrón de conjuros",
    de: de("picaro", "Bribón arcano", 17),
    gasta: "reaccion",
    usos: un("largo"),
    texto:
      "quien le lanzó el conjuro salva con su atributo de conjuros; si falla, el conjuro no le hace nada y el pícaro lo sabe por 8 horas",
  },
  lider_inspirador: {
    nombre: "Líder inspirador",
    de: { dote: "Líder inspirador" },
    gasta: "nada",
    usos: un("corto"),
    enPaz: true,
    texto: "10 minutos de charla: hasta seis personajes ganan PV temporales",
  },
  sanador: {
    nombre: "Sanador",
    de: { dote: "Sanador" },
    gasta: "accion",
    texto: "con un kit de sanador, cura a alguien una vez por descanso, o lo levanta con 1 PV",
  },
} satisfies Record<string, RasgoActivo>;

export type IdActivo = keyof typeof ACTIVOS;
export const RASGOS_ACTIVOS: Record<IdActivo, RasgoActivo> = ACTIVOS;
export const IDS_ACTIVOS = Object.keys(ACTIVOS) as [IdActivo, ...IdActivo[]];

type ConRasgos = ConClases & { rasgos?: readonly string[] | null };

export const tieneDote = (p: Pick<ConRasgos, "rasgos">, dote: string) =>
  (p.rasgos ?? []).includes(`Dote: ${dote}`);

/** Si eligió eso: "Táctica defensiva: Escapar de la horda". */
export const eligio = (p: Pick<ConRasgos, "rasgos">, prefijo: string, cual: string) =>
  (p.rasgos ?? []).includes(`${prefijo}: ${cual}`);

export function tieneActivo(p: ConRasgos, id: IdActivo) {
  const r = RASGOS_ACTIVOS[id].de;
  return "dote" in r ? tieneDote(p, r.dote) : tieneSubclase(p, r.clase, r.subclase, r.nivel);
}
export const activosDe = (p: ConRasgos) => IDS_ACTIVOS.filter((id) => tieneActivo(p, id));

/** El nivel de la clase que le da ese rasgo (el total, si es una dote). */
export const nivelDelActivo = (p: ConRasgos, id: IdActivo) => {
  const r = RASGOS_ACTIVOS[id].de;
  return "dote" in r ? p.nivel : enClase(p, r.clase).nivel;
};

/** Si tiene con qué usar su reacción en el turno de otro: cuidar a un aliado, contraatacar, un rasgo de la tabla. */
export const tieneReaccionPropia = (p: ConRasgos) =>
  activosDe(p).some((id) => RASGOS_ACTIVOS[id].gasta === "reaccion") ||
  tieneDote(p, "Centinela") ||
  tieneSubclase(p, "clerigo", "Dominio de la Naturaleza", 6) ||
  tieneSubclase(p, "clerigo", "Dominio de la Luz", 6) ||
  tieneSubclase(p, "mago", "Escuela de Abjuración", 6) ||
  (p.rasgos ?? []).some((x) => /^Maniobra: Contraataque|Azote de gigantes|combate: protecci[oó]n/i.test(x));

/** Los dados de superioridad: del Maestro de batalla y de Adepto marcial (uno más, o un d6). */
export function superioridad(p: ConRasgos) {
  const n = enClase(p, "guerrero").nivel;
  const adepto = tieneDote(p, "Adepto marcial") ? 1 : 0;
  if (!tieneSubclase(p, "guerrero", "Maestro de batalla", 3)) return adepto ? { cuantos: 1, caras: 6 } : null;
  return { cuantos: (n >= 15 ? 6 : n >= 7 ? 5 : 4) + adepto, caras: n >= 18 ? 12 : n >= 10 ? 10 : 8 };
}

/** Lo que hace cada maniobra que se suma a un golpe que pegó. */
export const MANIOBRAS_DE_GOLPE: Record<
  string,
  { salva?: Atributo; condicion?: Condicion; empuja?: number; marca?: "provocado" | "distraido"; que: string }
> = {
  "Ataque amenazante": { salva: "sab", condicion: "asustado", que: "si falla Sabiduría, queda asustado" },
  "Ataque de arremetida": { que: "5 pies más de alcance" },
  "Ataque de barrido": { que: "el dado se lo lleva otro enemigo pegado" },
  "Ataque de derribo": { salva: "fue", condicion: "derribado", que: "si falla Fuerza, cae" },
  "Ataque de desarme": { salva: "fue", que: "si falla Fuerza, suelta lo que tiene en la mano" },
  "Ataque de empujón": { salva: "fue", empuja: 15, que: "si falla Fuerza, lo empuja 15 pies" },
  "Ataque de provocación": {
    salva: "sab",
    marca: "provocado",
    que: "si falla Sabiduría, ataca a los demás con desventaja",
  },
  "Ataque táctico": { que: "un aliado se mueve la mitad de su velocidad con su reacción" },
  "Golpe de distracción": { marca: "distraido", que: "el próximo ataque de otro contra él tiene ventaja" },
};

/** La CD de las maniobras: 8 + competencia + Fuerza o Destreza, la mejor. */
export const cdDeManiobra = (q: Quien, competencia: number) =>
  8 + competencia + Math.max(modificador(q.atributos.fue), modificador(q.atributos.des));

/** Con Evasión, una salvación de Destreza que pasa no recibe nada y una que falla, la mitad. */
export const tieneEvasion = (p: ConRasgos) =>
  enClase(p, "picaro").nivel >= 7 ||
  enClase(p, "monje").nivel >= 7 ||
  eligio(p, "Defensa superior", "Evasión");

/** Talento confiable: en lo que sabe hacer, un 9 o menos en el dado cuenta como 10. */
export const talentoConfiable = (p: ConClases) => enClase(p, "picaro").nivel >= 11;

/** Los daños que resiste por su subclase; `enFuria`, los del Tótem del Oso. */
export function resistenciasDeSubclase(p: ConRasgos, enFuria: boolean): TipoDanio[] {
  const r: TipoDanio[] = [];
  if (tieneSubclase(p, "brujo", "El Gran Antiguo", 10)) r.push("psiquico");
  if (tieneSubclase(p, "mago", "Escuela de Nigromancia", 10)) r.push("necrotico");
  if (tieneSubclase(p, "clerigo", "Dominio de la Guerra", 17))
    r.push("contundente", "perforante", "cortante");
  if (enFuria && eligio(p, "Tótem", "Oso"))
    r.push("acido", "frio", "fuego", "fuerza", "necrotico", "radiante", "relampago", "trueno", "veneno");
  return r;
}

/** Los elementales que puede ser un druida de la Luna desde el nivel 10 (SRD 5.1), con dos usos. */
export const ELEMENTALES = [
  {
    nombre: "Elemental de agua",
    pv: 114,
    ca: 14,
    velocidad: 30,
    nado: 90,
    ataque: { nombre: "Golpe", bono: 7, danio: "2d8+4", tipo: "contundente" },
  },
  {
    nombre: "Elemental de aire",
    pv: 90,
    ca: 15,
    velocidad: 90,
    ataque: { nombre: "Golpe", bono: 8, danio: "2d8+5", tipo: "contundente" },
  },
  {
    nombre: "Elemental de fuego",
    pv: 102,
    ca: 13,
    velocidad: 50,
    ataque: { nombre: "Toque", bono: 6, danio: "2d6+3", tipo: "fuego" },
  },
  {
    nombre: "Elemental de tierra",
    pv: 126,
    ca: 17,
    velocidad: 30,
    ataque: { nombre: "Golpe", bono: 8, danio: "2d8+5", tipo: "contundente" },
  },
];

/** Qué desata la magia salvaje: un efecto cada cinco puntos del d100 (el Manual trae cincuenta). */
export const OLEADAS = [
  "le crece una barba de plumas hasta que estornude",
  "un unicornio de humo lo mira un minuto y se va",
  "su piel se vuelve azul brillante hasta el próximo descanso largo",
  "recupera el espacio de conjuro más bajo que haya gastado",
  "aparecen mariposas y pétalos en 10 pies a la redonda",
  "queda invisible un minuto, o hasta que ataque o lance un conjuro",
  "solo puede hablar a los gritos durante un minuto",
  "se teletransporta hasta 60 pies, adonde quiera",
  "todos a 30 pies quedan un poco transparentes y vulnerables al daño perforante un minuto",
  "recupera 2d10 PV",
  "una bola de fuego (nivel 3) estalla con él en el centro",
  "envejece o rejuvenece 1d10 años",
  "lanza Proyectil mágico de nivel 5 sin gastar nada",
  "el pelo se le cae y le vuelve a crecer al día siguiente",
  "crece un tamaño durante un minuto",
  "recupera todos sus puntos de hechicería",
  "tres criaturas a 30 pies reciben 1d10 de daño necrótico, y él se cura esa suma",
  "queda rodeado de música suave y etérea durante un minuto",
  "su próximo conjuro de este minuto que haga daño hace el máximo",
  "se convierte en una planta en maceta hasta su próximo turno: no puede actuar y todo daño le duele el doble",
] as const;
