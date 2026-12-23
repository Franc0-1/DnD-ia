// Los materiales con precio que piden algunos conjuros: hay que tenerlos (el bolsón de componentes no los reemplaza).
// Solo los datos de juego del Manual del Jugador: qué, cuánto vale y si se gasta al lanzarlo.

export interface Componente {
  que: string;
  /** Lo que vale, en piezas de oro. */
  po: number;
  /** Cómo reconocerlo en lo que lleva. */
  patron: RegExp;
  seGasta: boolean;
}

const c = (que: string, po: number, patron: RegExp, seGasta = false): Componente => ({
  que,
  po,
  patron,
  seGasta,
});
const DIAMANTE = /diamante/;
const RUBI = /rubi/;

const COMPONENTES: Record<string, Componente> = {
  Adivinación: c("incienso y una ofrenda", 25, /incienso|ofrenda/, true),
  Augurio: c("palillos, huesos o fichas marcadas", 25, /palillos|huesos|fichas|runas/),
  "Aura sagrada": c("un relicario con una reliquia", 1000, /relicario|reliquia/),
  "Boca mágica": c("jade en polvo", 10, /jade/, true),
  "Cambiar de forma": c("una diadema de jade", 1500, /diadema/),
  Cautiverio: c("una estatuilla del objetivo y su componente especial", 500, /estatuilla/),
  "Cerradura arcana": c("polvo de oro", 25, /polvo de oro|oro en polvo/, true),
  "Círculo de muerte": c("el polvo de una perla negra", 500, /perla negra/),
  "Círculo de teletransporte": c("tizas y tintas con gemas", 50, /tiza|tinta/, true),
  "Círculo mágico": c("agua bendita o plata y hierro en polvo", 100, /agua (bendita|sagrada)|plata/, true),
  Clarividencia: c("un cuerno enjoyado o un ojo de cristal", 100, /cuerno|ojo de cristal|foco/),
  Clonar: c("un diamante", 1000, DIAMANTE, true),
  "Cofre secreto de Leomund": c("un cofre exquisito y su réplica", 5050, /cofre/),
  "Conocimiento de leyendas": c("incienso (además de cuatro tiras de marfil)", 250, /incienso/, true),
  Contingencia: c("una estatuilla tuya de marfil", 1500, /estatuilla/),
  "Crear muerto viviente": c("un ónice negro por cadáver", 150, /onice|onix/),
  "Desplazamiento de plano": c("una horquilla de metal afinada con ese plano", 250, /horquilla|diapason/),
  "Dotar de consciencia": c("un ágata", 1000, /agata/, true),
  "Encontrar familiar": c("carboncillo, incienso y hierbas", 10, /carbon|incienso|hierbas/, true),
  "Encontrar la senda": c("herramientas de adivinación", 100, /adivinacion|huesos|cartas|runas/),
  "Escritura ilusoria": c("tinta con base de plomo", 10, /tinta/, true),
  Escudriñamiento: c("una bola de cristal, un espejo de plata o una pila", 1000, /cristal|espejo|pila|foco/),
  "Espada de Mordenkainen": c("una espada de platino en miniatura", 250, /miniatura|platino/),
  "Festín de los héroes": c("un tazón de gemas", 1000, /tazon|cuenco/, true),
  "Frasco mágico": c("una gema, un cristal o un relicario", 500, /gema|cristal|relicario|rubi|diamante/),
  "Glifo custodio": c("incienso y polvo de diamante", 200, DIAMANTE, true),
  "Guardas y custodias": c("una vara de plata", 10, /vara de plata|vara pequena/),
  Identificar: c("una perla", 100, /perla/),
  "Ilusión programada": c("polvo de jade", 25, /jade/),
  Indetectabilidad: c("polvo de diamante", 25, DIAMANTE, true),
  Interdicción: c("un rubí en polvo", 1000, RUBI),
  "Invocación instantánea de Drawmij": c("un zafiro", 1000, /zafiro/),
  "Jaula de fuerza": c("polvo de rubí", 1500, RUBI),
  "Ligadura de los planos": c("una joya", 1000, /joya|gema|diamante|rubi|zafiro|esmeralda/, true),
  "Llama continua": c("polvo de rubí", 50, RUBI, true),
  "Magnifica mansión de Mordenkainen": c("un portal de marfil y una cuchara de plata", 15, /marfil|portal/),
  "Orbe cromático": c("un diamante", 50, DIAMANTE),
  "Piel pétrea": c("polvo de diamante", 100, DIAMANTE, true),
  "Proyección astral": c("un jacinto y una barra de plata por viajero", 1100, /jacinto/, true),
  "Proyectar imagen": c("una réplica tuya", 5, /replica/),
  Recluir: c("polvo de diamante, esmeralda, rubí y zafiro", 5000, /polvo|diamante/, true),
  Reencarnar: c("aceites y ungüentos raros", 1000, /aceite|unguento/, true),
  "Restablecimiento mayor": c("polvo de diamante", 100, DIAMANTE, true),
  Resurrección: c("un diamante", 1000, DIAMANTE, true),
  "Resurrección verdadera": c("agua bendita y diamantes", 25000, DIAMANTE, true),
  Revivir: c("diamantes", 300, DIAMANTE, true),
  "Revivir a los muertos": c("un diamante", 500, DIAMANTE, true),
  Sacralizar: c("hierbas, aceites e incienso", 1000, /hierbas|aceite|incienso/, true),
  Simulacro: c("polvo de rubí", 1500, RUBI, true),
  Símbolo: c("mercurio, fósforo, diamante y ópalo en polvo", 1000, /mercurio|opalo|diamante/, true),
  Umbral: c("un diamante", 5000, DIAMANTE),
  "Vínculo protector": c("un par de anillos de platino", 100, /anillos? de platino/),
  "Visión verdadera": c("un ungüento para los ojos", 25, /unguento/, true),
};

export const componenteDe = (conjuro: string): Componente | null => COMPONENTES[conjuro] ?? null;
export const CON_COMPONENTE = Object.keys(COMPONENTES);

const clave = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Lo que dice que vale: "Diamante (300 po)", "diamante de 1.000 po"; null si no lo dice. */
export function valorEn(texto: string): number | null {
  const m = /(\d{1,3}(?:\.\d{3})+|\d+) ?(?:po\b|piezas de oro)/.exec(clave(texto));
  return m ? Number(m[1]!.replaceAll(".", "")) : null;
}

/**
 * Si eso le sirve para el conjuro: es el material y no vale menos de lo que pide. Lo que no dice cuánto vale
 * se toma por bueno (se lo dio el DM para eso).
 */
export const sirveDeComponente = (k: Componente, texto: string, po: number | null = valorEn(texto)) =>
  k.patron.test(clave(texto)) && (po === null || po >= k.po);
