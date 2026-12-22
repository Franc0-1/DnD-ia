import type { Atributo } from "./ficha";
import type { Puesto } from "./competencias";
import type { Efectos } from "./rasgos";

// Los conjuros que cambian números mientras duran (SRD 5.1): la CA, un dado en ataques y salvaciones, la velocidad.
// Quedan en `efectos.conjuros` de quien los recibe; los de concentración los saca la base cuando se suelta.

export interface EfectoDeConjuro {
  /** Quién lo recibe; `max` a nivel base (uno más por cada nivel de espacio de más si `crece`). */
  sobre: "uno mismo" | "aliados" | "enemigos";
  max?: number;
  crece?: boolean;
  /** El enemigo salva con esto para que no lo afecte. */
  salva?: Atributo;
  /** Suma (o resta) 1d4 a sus ataques y salvaciones. */
  d4?: 1 | -1;
  /** Un d4 en la próxima prueba o salvación, y se gasta. */
  unaVez?: "prueba" | "salvacion";
  ca?: number;
  /** La CA no baja de esto. */
  caMinima?: number;
  /** Sin armadura, la CA es esto más la Destreza. */
  caSinArmadura?: number;
  /** Lo que cambia en las salvaciones de Destreza. */
  salvacionDes?: number;
  ventajaDes?: boolean;
  /** Por cuánto multiplica la velocidad. */
  velocidad?: number;
  /** Lo atacan con desventaja; con `contra`, solo esos tipos de criatura. */
  borroso?: { contra?: string[] };
  /** Suma al daño de sus golpes con armas. */
  danio?: string;
  /** Suma al ataque y al daño con armas, según el espacio. */
  arma?: (nivel: number) => number;
}

export const CONJUROS_CON_EFECTO: Record<string, EfectoDeConjuro> = {
  Bendecir: { sobre: "aliados", max: 3, crece: true, d4: 1 },
  Perdición: { sobre: "enemigos", max: 3, crece: true, d4: -1, salva: "car" },
  "Orientación divina": { sobre: "aliados", max: 1, unaVez: "prueba" },
  Resistencia: { sobre: "aliados", max: 1, unaVez: "salvacion" },
  "Armadura de mago": { sobre: "aliados", max: 1, caSinArmadura: 13 },
  "Escudo de la fe": { sobre: "aliados", max: 1, ca: 2 },
  "Piel robliza": { sobre: "aliados", max: 1, caMinima: 16 },
  Acelerar: { sobre: "aliados", max: 1, ca: 2, ventajaDes: true, velocidad: 2 },
  Ralentizar: { sobre: "enemigos", max: 6, ca: -2, salvacionDes: -2, velocidad: 0.5, salva: "sab" },
  "Contorno borroso": { sobre: "uno mismo", borroso: {} },
  "Protección contra el bien y el mal": {
    sobre: "aliados",
    max: 1,
    borroso: { contra: ["aberracion", "celestial", "elemental", "feerico", "infernal", "muerto viviente"] },
  },
  "Favor divino": { sobre: "uno mismo", danio: "1d4" },
  "Arma mágica": { sobre: "aliados", max: 1, arma: (n) => (n >= 6 ? 3 : n >= 4 ? 2 : 1) },
};

export interface ConjuroActivo {
  nombre: string;
  /** El personaje que lo lanzó. */
  de: string;
  concentracion: boolean;
  /** El espacio que gastó. */
  nivel: number;
  /** Contra qué salva de nuevo el que quiere sacárselo (Ralentizar). */
  cd?: number;
}

const sinTildes = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Lo que le hacen, todos juntos, los conjuros que tiene encima. */
export function sumaDeConjuros(e: Pick<Efectos, "conjuros">) {
  // Dos veces el mismo conjuro no se acumula.
  const suyos = new Map((e.conjuros ?? []).map((x) => [x.nombre, x]));
  const con = [...suyos.values()].flatMap((x) => {
    const y = CONJUROS_CON_EFECTO[x.nombre];
    return y ? [{ ...y, nombre: x.nombre, nivel: x.nivel }] : [];
  });
  const suma = (f: (x: (typeof con)[number]) => number | undefined) =>
    con.reduce((n, x) => n + (f(x) ?? 0), 0);
  return {
    d4: con.flatMap((x) => (x.d4 ? [{ por: x.nombre, signo: x.d4 }] : [])),
    unaVez: con.flatMap((x) => (x.unaVez ? [{ por: x.nombre, en: x.unaVez }] : [])),
    ca: suma((x) => x.ca),
    caMinima: Math.max(0, ...con.map((x) => x.caMinima ?? 0)),
    caSinArmadura: Math.max(0, ...con.map((x) => x.caSinArmadura ?? 0)),
    salvacionDes: suma((x) => x.salvacionDes),
    ventajaDes: con.some((x) => x.ventajaDes),
    velocidad: con.reduce((n, x) => n * (x.velocidad ?? 1), 1),
    /** Si a esa criatura le cuesta pegarle. */
    borroso: (tipo: string) =>
      con.some(
        (x) => x.borroso && (!x.borroso.contra || x.borroso.contra.some((t) => sinTildes(tipo).includes(t))),
      ),
    danio: con.flatMap((x) => (x.danio ? [x.danio] : [])),
    arma: Math.max(0, ...con.map((x) => x.arma?.(x.nivel) ?? 0)),
  };
}

/** La CA de hoy: la de su hoja (con sus objetos mágicos) y lo que cambian los conjuros y Escudo. */
export function caDeHoy(
  ca: number,
  e: Efectos,
  q: { modDes: number; puesto: Puesto | null | undefined; magia: number },
) {
  const s = sumaDeConjuros(e);
  const conMago =
    s.caSinArmadura && !q.puesto?.armadura && !e.forma
      ? s.caSinArmadura + q.modDes + (q.puesto?.escudo ? 2 : 0) + q.magia
      : 0;
  return (
    Math.max(ca, conMago, s.caMinima) + s.ca + (e.escudo ? 5 : 0) + (e.dos_armas ? 1 : 0) + (e.ca_extra ?? 0)
  );
}
