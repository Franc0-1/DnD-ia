import { distanciaPies, lineaDeVision, tamanio, type Casilla, type Mapa } from "./grilla";

/** La luz de un lugar (SRD 5.1): con luz tenue cuesta ver detalles; en la oscuridad no se ve nada. */
export const LUCES = ["brillante", "tenue", "oscuridad"] as const;
export type Luz = (typeof LUCES)[number];

/** Lo que alumbra: pies de luz brillante y, después, otros tantos de luz tenue. */
export const FUENTES_DE_LUZ = {
  vela: { nombre: "una vela", brillante: 5, tenue: 5 },
  antorcha: { nombre: "una antorcha", brillante: 20, tenue: 20 },
  linterna: { nombre: "una linterna", brillante: 30, tenue: 30 },
  luz: { nombre: "el conjuro Luz", brillante: 20, tenue: 20 },
} as const;
export type FuenteDeLuz = keyof typeof FUENTES_DE_LUZ;
/** Lo que dura encendida cada una; la linterna, con un frasco de aceite. */
export const HORAS_DE_LUZ: Record<FuenteDeLuz, number> = { vela: 1, antorcha: 1, linterna: 6, luz: 1 };
export const esFuenteDeLuz = (s: unknown): s is FuenteDeLuz => typeof s === "string" && s in FUENTES_DE_LUZ;

/**
 * Cuánta luz tiene cada casilla, fila por fila: "2" brillante, "1" tenue, "0" oscuridad. Parte de la luz del
 * lugar y suma la de cada fuente hasta donde llega, si nada la tapa.
 */
export function iluminacion(
  m: Mapa,
  ambiente: Luz,
  fuentes: readonly { pos: Casilla; fuente: FuenteDeLuz }[],
) {
  const { ancho, alto } = tamanio(m);
  const base = ambiente === "brillante" ? 2 : ambiente === "tenue" ? 1 : 0;
  let r = "";
  for (let y = 0; y < alto; y++)
    for (let x = 0; x < ancho; x++) {
      let n = base;
      for (const f of fuentes) {
        if (n === 2) break;
        const d = distanciaPies(f.pos, { x, y });
        const { brillante, tenue } = FUENTES_DE_LUZ[f.fuente];
        if (d <= brillante + tenue && lineaDeVision(m, f.pos, { x, y }))
          n = Math.max(n, d <= brillante ? 2 : 1);
      }
      r += n;
    }
  return r;
}

/**
 * Si alguien en `ojo` ve la casilla: que nada la tape y que tenga algo de luz, o que esté al alcance de su visión
 * en la oscuridad (en pies; 0 si no tiene).
 */
export function veCasilla(m: Mapa, luces: string, ojo: Casilla, oscuridad: number, c: Casilla) {
  const luz = luces[c.y * tamanio(m).ancho + c.x];
  // La línea se mira de los dos lados: si uno ve al otro, el otro también lo ve.
  return (
    (luz !== "0" || distanciaPies(ojo, c) <= oscuridad) &&
    (lineaDeVision(m, ojo, c) || lineaDeVision(m, c, ojo))
  );
}

/** Lo que ve un grupo, casilla por casilla ("1" o "0"), con la luz que hay y la visión de cada uno. */
export function aLaVistaConLuz(m: Mapa, luces: string, ojos: readonly { pos: Casilla; oscuridad: number }[]) {
  const { ancho, alto } = tamanio(m);
  let r = "";
  for (let y = 0; y < alto; y++)
    for (let x = 0; x < ancho; x++)
      r += ojos.some((o) => veCasilla(m, luces, o.pos, o.oscuridad, { x, y })) ? "1" : "0";
  return r;
}

/** Visión en la oscuridad de las razas del manual, en pies (elfos, enanos, gnomos, semielfos, semiorcos y tiflin). */
export function visionDeRaza(raza: string) {
  const r = raza
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
  if (/drow|elfo oscuro|dark elf/.test(r)) return 120;
  return /elf|enan|dwarf|gnom|semiorc|half-orc|tiflin|tiefling/.test(r) ? 60 : 0;
}
