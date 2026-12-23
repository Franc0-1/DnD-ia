import type { Condicion } from "./condiciones";
import type { TipoDanio } from "./danio";
import type { Atributo } from "./ficha";
import { distanciaPies, esPared, lineaDeVision, tamanio, type Casilla, type Mapa } from "./grilla";

// Los conjuros que se quedan en el mapa: una nube, un muro, un piso que se vuelve trampa. Qué casillas ocupan y qué le
// hacen a quien las pisa. El Tsunami no está: tarda 1 minuto en lanzarse, así que nunca
// cae en plena pelea.

/** Lo que le hace a una criatura: con `atributo` salva; sin él, lo recibe y listo. */
export interface GolpeDeZona {
  atributo?: Atributo;
  dados?: string;
  /** Lo que suma cada nivel por encima del suyo. */
  porNivel?: string;
  tipo?: TipoDanio;
  /** Lo que recibe el que la pasa ("nada" sin el dato, si no hay daño). */
  siPasa?: "mitad" | "nada";
  condicion?: Condicion;
  /** La condición le dura solo este turno (las arcadas). */
  unTurno?: boolean;
  /** Rondas que le dura la condición; sin el dato, mientras esté el conjuro. */
  turnos?: number;
  /** Lo empuja estos pies, lejos del lanzador. */
  empuja?: number;
  /** El que falla no recibe daño: le pasa esto. Se salva una sola vez. */
  dice?: string;
  /** Alcanza a esta cantidad, elegidos entre los enemigos (los rayos de la tormenta). */
  maximo?: number;
}

export interface DefZona {
  /** `radio`: alrededor de un punto; `cuadrado`: de ese lado; `linea`: sale del lanzador; `muro`: de un punto a otro. */
  forma: "radio" | "cuadrado" | "linea" | "muro";
  /** El radio, el lado o el largo máximo. */
  pies: number;
  radioPorNivel?: number;
  /** El ancho de la línea. */
  ancho?: number;
  /** Un muro que también se puede cerrar en círculo, con este radio. */
  anillo?: number;
  /** Moverse ahí cuesta el doble, o cuatro veces más. */
  dificil?: boolean;
  trabada?: boolean;
  /** No se puede pasar. */
  cierra?: boolean;
  /** No deja ver a través ni adentro. `oscura`: salvo a quien ve en la oscuridad mágica. */
  tapa?: boolean;
  oscura?: boolean;
  /** Da cobertura de tres cuartos a lo que queda del otro lado. */
  cubre?: boolean;
  /** Desvía las flechas. */
  viento?: boolean;
  /** Adentro no se oye nada: no hay conjuros con palabras ni daño de trueno. */
  silencio?: boolean;
  /** Los conjuros lanzados de afuera, hasta este nivel, no les hacen nada a los de adentro. */
  frena?: number;
  /** Adentro no hay magia: nadie lanza conjuros. */
  antimagia?: boolean;
  /** Sale alrededor del lanzador, pero no lo sigue. */
  propio?: boolean;
  /** No se puede poner donde ya hay alguien. */
  vacio?: boolean;
  /** Lo que le hace a los de adentro en cada turno del lanzador después de lanzarlo; el último se repite. */
  porTurno?: GolpeDeZona[];
  /** Cómo cambia desde ese turno. */
  luego?: Pick<DefZona, "dificil" | "tapa" | "vendaval"> & { turno: number };
  /** Adentro no se puede tirar con armas a distancia. */
  vendaval?: boolean;
  /** En cada turno del lanzador muerde a un enemigo pegado. */
  muerde?: { dados: string; tipo: TipoDanio };
  /** Al que empieza su turno a esta distancia, sin estar adentro. */
  cerca?: { pies: number; golpe: GolpeDeZona };
  /** Está en el piso: al que vuela no le hace nada. */
  suelo?: boolean;
  /** Se mueve con el lanzador. */
  sigue?: boolean;
  /** Solo les hace algo a los del otro bando. */
  soloEnemigos?: boolean;
  /** Ilumina como una antorcha. */
  alumbra?: boolean;
  /** Los que no respiran o son inmunes al veneno ni lo notan. */
  veneno?: boolean;
  lanzar?: GolpeDeZona;
  /** La primera vez en un turno que entra, o cuando empieza su turno ahí. */
  entrar?: GolpeDeZona;
  empezar?: GolpeDeZona;
  terminar?: GolpeDeZona;
  /** Por cada casilla que pisa. */
  paso?: GolpeDeZona;
  /** Lo de terminar el turno también vale a esta distancia, de un solo lado del muro. */
  calor?: number;
  /** Se apaga después de tantas rondas, de hacer tanto daño o de tantos golpes. */
  rondas?: number;
  tope?: number;
  usos?: number;
  usosPorNivel?: number;
  /** El lanzador lo mueve con su acción (o la adicional), hasta estos pies. */
  mueve?: { pies: number; adicional?: boolean };
  /** Se aleja solo del lanzador cada turno suyo. */
  deriva?: number;
  /** Con qué pruebas se zafa, con su acción, el que quedó restringido. */
  escapa?: Atributo[];
}

const LUNA: GolpeDeZona = {
  atributo: "con",
  dados: "2d10",
  porNivel: "1d10",
  tipo: "radiante",
  siPasa: "mitad",
};
const DAGAS: GolpeDeZona = { dados: "4d4", porNivel: "2d4", tipo: "cortante" };
const FUEGO: GolpeDeZona = { dados: "5d8", porNivel: "1d8", tipo: "fuego" };
const PLAGA: GolpeDeZona = {
  atributo: "con",
  dados: "4d10",
  porNivel: "1d10",
  tipo: "perforante",
  siPasa: "mitad",
};
const ESPIRITUS: GolpeDeZona = {
  atributo: "sab",
  dados: "3d8",
  porNivel: "1d8",
  tipo: "radiante",
  siPasa: "mitad",
};
const TENTACULOS: GolpeDeZona = {
  atributo: "des",
  dados: "3d6",
  tipo: "contundente",
  siPasa: "nada",
  condicion: "restringido",
};
const NIEBLA_MORTAL: GolpeDeZona = {
  atributo: "con",
  dados: "5d8",
  porNivel: "1d8",
  tipo: "veneno",
  siPasa: "mitad",
};
const CUCHILLAS: GolpeDeZona = { atributo: "des", dados: "6d10", tipo: "cortante", siPasa: "mitad" };
const BRASAS: GolpeDeZona = { atributo: "des", dados: "10d8", tipo: "fuego", siPasa: "mitad" };
const ESPINAS: GolpeDeZona = {
  atributo: "des",
  dados: "7d8",
  porNivel: "1d8",
  tipo: "cortante",
  siPasa: "mitad",
};
const VERDAD: GolpeDeZona = { atributo: "car", dice: "no puede mentir a sabiendas mientras siga ahí" };
const RESBALA: GolpeDeZona = { atributo: "des", condicion: "derribado" };
const PEGOTE: GolpeDeZona = { atributo: "des", condicion: "restringido" };
const GUARDIAN: GolpeDeZona = { atributo: "des", dados: "20", tipo: "radiante", siPasa: "mitad" };
const FLECHA: GolpeDeZona = { atributo: "des", dados: "1d6", tipo: "perforante", siPasa: "nada" };

export const ZONAS: Record<string, DefZona> = {
  Enmarañar: {
    forma: "cuadrado",
    pies: 20,
    dificil: true,
    suelo: true,
    lanzar: { atributo: "fue", condicion: "restringido" },
    escapa: ["fue"],
    rondas: 10,
  },
  Grasa: {
    forma: "cuadrado",
    pies: 10,
    dificil: true,
    suelo: true,
    lanzar: RESBALA,
    entrar: RESBALA,
    terminar: RESBALA,
    rondas: 10,
  },
  "Nube brumosa": { forma: "radio", pies: 20, radioPorNivel: 20, tapa: true },
  "Brote de espinas": {
    forma: "radio",
    pies: 20,
    dificil: true,
    suelo: true,
    paso: { dados: "2d4", tipo: "perforante" },
  },
  "Cordón de flechas": {
    forma: "radio",
    pies: 30,
    soloEnemigos: true,
    entrar: FLECHA,
    terminar: FLECHA,
    usos: 4,
    usosPorNivel: 2,
  },
  "Esfera flamígera": {
    forma: "radio",
    pies: 5,
    alumbra: true,
    terminar: { atributo: "des", dados: "2d6", porNivel: "1d6", tipo: "fuego", siPasa: "mitad" },
    mueve: { pies: 30, adicional: true },
    rondas: 10,
  },
  "Nube de dagas": { forma: "cuadrado", pies: 5, entrar: DAGAS, empezar: DAGAS, rondas: 10 },
  Oscuridad: { forma: "radio", pies: 15, tapa: true, oscura: true },
  "Ráfaga de viento": {
    forma: "linea",
    pies: 60,
    ancho: 10,
    dificil: true,
    sigue: true,
    empezar: { atributo: "fue", empuja: 15 },
    mueve: { pies: 0, adicional: true },
    rondas: 10,
  },
  "Rayo de luna": {
    forma: "cuadrado",
    pies: 10,
    entrar: LUNA,
    empezar: LUNA,
    mueve: { pies: 60 },
    rondas: 10,
  },
  Silencio: { forma: "radio", pies: 20, silencio: true },
  Telaraña: {
    forma: "cuadrado",
    pies: 20,
    dificil: true,
    entrar: PEGOTE,
    empezar: PEGOTE,
    escapa: ["fue"],
  },
  "Crecimiento vegetal": { forma: "radio", pies: 100, trabada: true, suelo: true },
  "Espíritus guardianes": {
    forma: "radio",
    pies: 15,
    sigue: true,
    soloEnemigos: true,
    dificil: true,
    entrar: ESPIRITUS,
    empezar: ESPIRITUS,
  },
  "Hambre de Hadar": {
    forma: "radio",
    pies: 20,
    tapa: true,
    dificil: true,
    empezar: { dados: "2d6", tipo: "frio" },
    terminar: { atributo: "des", dados: "2d6", tipo: "acido", siPasa: "nada" },
    rondas: 10,
  },
  "Muro de viento": {
    forma: "muro",
    pies: 50,
    viento: true,
    lanzar: { atributo: "fue", dados: "3d8", tipo: "contundente", siPasa: "mitad" },
    rondas: 10,
  },
  "Nube apestosa": {
    forma: "radio",
    pies: 20,
    tapa: true,
    veneno: true,
    empezar: { atributo: "con", condicion: "incapacitado", unTurno: true },
    rondas: 10,
  },
  "Tormenta de granizo": {
    forma: "radio",
    pies: 40,
    tapa: true,
    dificil: true,
    entrar: RESBALA,
    empezar: RESBALA,
    rondas: 10,
  },
  "Guardián de la fe": {
    forma: "radio",
    pies: 10,
    soloEnemigos: true,
    entrar: GUARDIAN,
    empezar: GUARDIAN,
    tope: 60,
  },
  "Muro de fuego": {
    forma: "muro",
    pies: 60,
    anillo: 10,
    tapa: true,
    lanzar: { ...FUEGO, atributo: "des", siPasa: "mitad" },
    entrar: FUEGO,
    terminar: FUEGO,
    calor: 10,
    rondas: 10,
  },
  "Tentáculos negros de Evard": {
    forma: "cuadrado",
    pies: 20,
    dificil: true,
    entrar: TENTACULOS,
    empezar: TENTACULOS,
    escapa: ["fue", "des"],
    rondas: 10,
  },
  "Tormenta de hielo": {
    forma: "radio",
    pies: 20,
    dificil: true,
    // shortcut: los 2d8 del granizo son contundentes; acá todo es frío, para que el jugador lo tire de una vez.
    lanzar: { atributo: "des", dados: "2d8+4d6", porNivel: "1d8", tipo: "frio", siPasa: "mitad" },
    rondas: 1,
  },
  "Muro de fuerza": { forma: "muro", pies: 100, anillo: 10, cierra: true },
  "Muro de piedra": { forma: "muro", pies: 100, cierra: true, tapa: true },
  "Nube aniquiladora": {
    forma: "radio",
    pies: 20,
    tapa: true,
    entrar: NIEBLA_MORTAL,
    empezar: NIEBLA_MORTAL,
    deriva: 10,
  },
  "Plaga de insectos": {
    forma: "radio",
    pies: 20,
    dificil: true,
    lanzar: PLAGA,
    entrar: PLAGA,
    terminar: PLAGA,
  },
  "Barrera de cuchillas": {
    forma: "muro",
    pies: 100,
    anillo: 30,
    dificil: true,
    cubre: true,
    entrar: CUCHILLAS,
    empezar: CUCHILLAS,
  },
  "Muro de espinas": {
    forma: "muro",
    pies: 60,
    anillo: 10,
    tapa: true,
    trabada: true,
    lanzar: { ...ESPINAS, tipo: "perforante" },
    entrar: ESPINAS,
    terminar: ESPINAS,
  },
  "Muro de hielo": {
    forma: "muro",
    pies: 100,
    anillo: 10,
    cierra: true,
    tapa: true,
    lanzar: { atributo: "des", dados: "10d6", porNivel: "2d6", tipo: "frio", siPasa: "mitad" },
  },
  "Nube incendiaria": {
    forma: "radio",
    pies: 20,
    tapa: true,
    lanzar: BRASAS,
    entrar: BRASAS,
    terminar: BRASAS,
    deriva: 10,
    rondas: 10,
  },
  Terremoto: {
    forma: "radio",
    pies: 100,
    dificil: true,
    suelo: true,
    lanzar: RESBALA,
    terminar: RESBALA,
    rondas: 10,
  },
  // shortcut: en la pelea salvan solo los enemigos del que la lanza; a los suyos les daría una tirada que no cambia nada.
  "Zona de verdad": { forma: "radio", pies: 15, soloEnemigos: true, entrar: VERDAD, empezar: VERDAD },
  "Mastín fiel de Mordenkainen": {
    forma: "cuadrado",
    pies: 5,
    muerde: { dados: "4d8", tipo: "perforante" },
  },
  "Globo de invulnerabilidad": { forma: "radio", pies: 10, propio: true, frena: 5, rondas: 10 },
  // shortcut: adentro los objetos mágicos siguen dando sus números y las criaturas invocadas no desaparecen.
  "Campo antimagia": { forma: "radio", pies: 10, sigue: true, frena: 9, antimagia: true },
  "Muro prismático": {
    forma: "muro",
    pies: 90,
    anillo: 15,
    tapa: true,
    alumbra: true,
    vacio: true,
    soloEnemigos: true,
    // shortcut: las siete capas en una sola salvación, para no pedir siete tiradas seguidas.
    entrar: { atributo: "des", dados: "50d6", tipo: "fuerza", siPasa: "mitad", condicion: "restringido" },
    cerca: { pies: 20, golpe: { atributo: "con", condicion: "cegado", turnos: 10 } },
  },
  "Tormenta de venganza": {
    forma: "radio",
    pies: 360,
    lanzar: { atributo: "con", dados: "2d6", tipo: "trueno", siPasa: "nada", condicion: "ensordecido" },
    porTurno: [
      { dados: "1d6", tipo: "acido" },
      { atributo: "des", dados: "10d6", tipo: "relampago", siPasa: "mitad", maximo: 6 },
      { dados: "2d6", tipo: "contundente" },
      { dados: "1d6", tipo: "frio" },
    ],
    luego: { turno: 4, dificil: true, tapa: true, vendaval: true },
    rondas: 10,
  },
};

/** Los que se lanzan sin decir palabra: valen aun en medio de un Silencio. */
export const SIN_PALABRAS = [
  "Amigos",
  "Contraconjuro",
  "Ilusión menor",
  "Impacto verdadero",
  "Pauta hipnótica",
];

/** Los dados con lo que suman los niveles de más ("2d10" y dos niveles: "2d10+2d10"). */
export function dadosDeZona(g: GolpeDeZona, mas: number) {
  const [n, caras] = (g.porNivel ?? "0d1").split("d").map(Number);
  return [g.dados, mas > 0 && n ? `${n * mas}d${caras}` : null].filter(Boolean).join("+");
}

const misma = (a: Casilla, b: Casilla) => a.x === b.x && a.y === b.y;
export const incluye = (casillas: readonly Casilla[], c: Casilla | null) =>
  !!c && casillas.some((x) => misma(x, c));

/** Las casillas de un muro de punta a punta, sin huecos en diagonal por donde colarse. */
function tramo(a: Casilla, b: Casilla) {
  const r = [a];
  const pasos = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  for (let i = 1; i <= pasos; i++) {
    const antes = r[r.length - 1]!;
    const c = {
      x: a.x + Math.round(((b.x - a.x) * i) / pasos),
      y: a.y + Math.round(((b.y - a.y) * i) / pasos),
    };
    if (c.x !== antes.x && c.y !== antes.y) r.push({ x: c.x, y: antes.y });
    r.push(c);
  }
  return r;
}

/** Dónde se pone: `centro` es el punto elegido (o el lanzador) y `hacia`, la otra punta del muro o la dirección. */
export interface Lugar {
  centro: Casilla;
  hacia?: Casilla;
  /** El muro va en círculo alrededor de `centro`. */
  circulo?: boolean;
  /** Los niveles por encima del suyo. */
  mas?: number;
}

/** Las casillas que ocupa, sin las paredes del mapa ni lo que queda detrás de una. */
export function casillasDeZona(d: DefZona, l: Lugar, m: Mapa): Casilla[] {
  const { ancho, alto } = tamanio(m);
  const todas = Array.from({ length: ancho * alto }, (_, i) => ({ x: i % ancho, y: Math.floor(i / ancho) }));
  const { centro: o, hacia } = l;
  const lado = d.pies / 5;
  const esquina = { x: o.x - Math.floor((lado - 1) / 2), y: o.y - Math.floor((lado - 1) / 2) };
  const muro = d.forma === "muro" && !l.circulo && hacia ? tramo(o, hacia) : [];
  const v = hacia ? { x: hacia.x - o.x, y: hacia.y - o.y } : { x: 0, y: 0 };
  const largo = Math.hypot(v.x, v.y);
  const entra = (c: Casilla) => {
    if (d.forma === "radio") return distanciaPies(o, c) <= d.pies + (d.radioPorNivel ?? 0) * (l.mas ?? 0);
    if (d.forma === "cuadrado")
      return c.x >= esquina.x && c.x < esquina.x + lado && c.y >= esquina.y && c.y < esquina.y + lado;
    if (d.forma === "muro") return l.circulo ? distanciaPies(o, c) === d.anillo : incluye(muro, c);
    const u = { x: c.x - o.x, y: c.y - o.y };
    return (
      largo > 0 &&
      distanciaPies(o, c) <= d.pies &&
      (u.x * v.x + u.y * v.y) / largo > 0 &&
      Math.abs(u.x * v.y - u.y * v.x) / largo <= (d.ancho ?? 5) / 10 + 1e-9
    );
  };
  return todas.filter((c) => entra(c) && !esPared(m, c) && (d.forma === "muro" || lineaDeVision(m, o, c)));
}

/** Las casillas de un lado del muro (el de `lado`) a las que llega su calor. */
export function calorDeZona(d: DefZona, l: Lugar, lado: Casilla, m: Mapa): Casilla[] {
  if (!d.calor) return [];
  const muro = casillasDeZona(d, l, m);
  const de = (c: Casilla) =>
    l.circulo
      ? Math.sign(distanciaPies(l.centro, c) - d.anillo!)
      : Math.sign(
          (l.hacia!.x - l.centro.x) * (c.y - l.centro.y) - (l.hacia!.y - l.centro.y) * (c.x - l.centro.x),
        );
  const { ancho, alto } = tamanio(m);
  return Array.from({ length: ancho * alto }, (_, i) => ({ x: i % ancho, y: Math.floor(i / ancho) })).filter(
    (c) =>
      !esPared(m, c) &&
      !incluye(muro, c) &&
      de(c) === de(lado) &&
      muro.some((x) => distanciaPies(x, c) <= d.calor!),
  );
}
