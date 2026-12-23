import { bonoDeTirada } from "@/modulos/personajes";
import { clasesDe, enClase, type ConClases, type Ficha, type Habilidad } from "@/modulos/reglas";

export interface Sugerencia {
  /** Lo que se manda tal cual al DM. */
  texto: string;
  /** Qué se tiraría, para quien no sabe las reglas: "Percepción +3". */
  detalle: string | null;
}

export interface Sugerible extends ConClases {
  nombre: string;
  pv: number;
  pvMax: number;
  estado: string;
  ficha: Ficha;
  objetos: { nombre: string; tipo: string }[];
}

interface Combatiente {
  nombre: string;
  enemigo: boolean;
  estado: string;
}

// Qué se puede hacer fuera de combate con cada habilidad, dicho como lo diría un jugador.
const FUERA_DE_COMBATE: Partial<Record<Habilidad, string>> = {
  percepcion: "Miro bien a mi alrededor por si hay algo raro",
  investigacion: "Reviso el lugar buscando pistas",
  persuasion: "Hablo con alguien para conseguir su ayuda",
  perspicacia: "Me fijo si alguien está mintiendo",
  sigilo: "Me adelanto sin hacer ruido para ver qué hay",
  atletismo: "Trepo o fuerzo el paso para seguir",
  arcanos: "Examino si hay magia en este lugar",
  supervivencia: "Busco huellas o rastros",
  historia: "Trato de recordar qué sé de este lugar",
  intimidacion: "Amenazo a alguien para que hable",
  engano: "Invento una historia para que me crean",
  naturaleza: "Miro las plantas y los animales de la zona",
  interpretacion: "Llamo la atención con una canción o un show",
  juego_de_manos: "Trato de agarrar algo sin que me vean",
};

const LANZADORES = ["mago", "hechicero", "brujo", "clerigo", "druida"];

function tirada(p: Sugerible, habilidad: Habilidad) {
  const b = bonoDeTirada(p.ficha, { tipo: "habilidad", habilidad });
  return `${b.nombre} ${b.bono >= 0 ? "+" : ""}${b.bono}`;
}

/**
 * Hasta 3 ideas de qué hacer, desde la ficha y el momento. En combate solo en tu turno.
 * shortcut: reglas fijas sin mirar la escena, cuando haga falta más contexto se le pide a la IA.
 */
export function sugerirAcciones(
  p: Sugerible,
  combate: { turnoDe: string; participantes: Combatiente[] } | null,
): Sugerencia[] {
  if (p.estado !== "consciente") return [];
  const pocion = p.pv <= p.pvMax / 2 && p.objetos.find((o) => /poci[oó]n/i.test(o.nombre));
  const curarse: Sugerencia[] = pocion ? [{ texto: `Me tomo la ${pocion.nombre}`, detalle: null }] : [];

  if (!combate) {
    const habilidades = (Object.keys(FUERA_DE_COMBATE) as Habilidad[])
      .map((h) => ({ h, bono: bonoDeTirada(p.ficha, { tipo: "habilidad", habilidad: h }).bono }))
      .sort((a, b) => b.bono - a.bono);
    // Herido y sin pelea: lo que más le sirve es descansar (el DM decide si se puede).
    const descansar: Sugerencia[] =
      p.pv >= p.pvMax
        ? []
        : p.pv <= p.pvMax / 2
          ? [{ texto: "Propongo acampar y hacer un descanso largo", detalle: "8 horas: recuperás todo" }]
          : [
              {
                texto: "Propongo parar a hacer un descanso corto",
                detalle: "una hora: tirás un dado de golpe",
              },
            ];
    return [
      ...curarse,
      ...descansar,
      ...habilidades.map(({ h }) => ({ texto: FUERA_DE_COMBATE[h]!, detalle: tirada(p, h) })),
    ].slice(0, 3);
  }

  if (combate.turnoDe !== p.nombre) return [];
  const enPie = combate.participantes.filter((c) => c.enemigo && c.estado !== "caído" && c.estado !== "huyó");
  // Primero el más golpeado: es el que se puede tumbar este turno.
  const objetivo = enPie.find((c) => c.estado === "muy herido") ?? enPie[0];
  const caido = combate.participantes.find((c) => !c.enemigo && c.estado === "inconsciente");
  const arma = p.objetos.find((o) => o.tipo === "arma");
  const ideas: Sugerencia[] = [...curarse];
  if (objetivo) {
    ideas.push(
      clasesDe(p).some((c) => LANZADORES.includes(c.id ?? "")) && !arma
        ? { texto: `Le lanzo un conjuro de ataque a ${objetivo.nombre}`, detalle: null }
        : {
            texto: `Ataco a ${objetivo.nombre} con ${arma ? `mi ${arma.nombre.toLowerCase()}` : "mi arma"}`,
            detalle: null,
          },
    );
  }
  if (caido)
    ideas.push({
      texto: `Corro a ayudar a ${caido.nombre}, que está en el piso`,
      detalle: tirada(p, "medicina"),
    });
  if (objetivo && enClase(p, "picaro").nivel > 0)
    ideas.push({ texto: `Me escondo para sorprender a ${objetivo.nombre}`, detalle: tirada(p, "sigilo") });
  ideas.push(
    p.pv <= p.pvMax / 2
      ? { texto: "Me pongo a la defensiva y me cubro", detalle: null }
      : { texto: "Me muevo para cubrir a un compañero", detalle: null },
  );
  return ideas.slice(0, 3);
}
