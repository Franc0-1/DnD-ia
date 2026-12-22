import "server-only";
import { ErrorSala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import {
  ATRIBUTOS,
  caDe,
  clasesDe,
  dadoDeGolpe,
  deducirPuesto,
  enClase,
  leerLineaDeAtaque,
  modificador,
  NOMBRE_ATRIBUTO,
  puestosPosibles,
  tieneRasgo,
  type Atributo,
  type ConEquipo,
  type Puesto,
} from "@/modulos/reglas";
import { buscarConjuro } from "./conjuros";
import { ajustarCa, anotarPuesto } from "./equipo";
import { nombreDeConjuro } from "./nivel";
import { ataqueDelManual, esPoderInventado, esRazaDelManual, motivoProhibido, puedeSaber } from "./permitido";

// Los personajes de antes de que la creación controlara todo: qué tienen que no sale del Manual. Decide quien creó la
// sala, cosa por cosa. Lo que les dio el DM jugando está en el inventario y no se mira.

/** Los números de la fila que se miran. */
export interface Revisable {
  raza: string;
  atributos: Record<Atributo, number>;
  pv_max: number;
  ca: number;
  puesto: Puesto | null;
  equipo: string[];
  ataques: string[];
  conjuros: string[];
  rasgos: string[];
}

export interface Raro {
  /** Lo identifica con su contenido: si después cambia, se vuelve a mirar. */
  id: string;
  que: string;
  motivo: string;
  /** Qué se puede hacer si no se queda; null si no hay un arreglo solo. */
  arreglo: { tipo: "sacar" } | { tipo: "corregir"; por: string } | null;
}

/** El daño promedio de "2d6+3". */
const promedio = (danio: string) =>
  [...danio.replace(/\s/g, "").matchAll(/([+-]?)(?:(\d*)d(\d+)|(\d+))/gi)].reduce(
    (s, [, signo, n, caras, fijo]) => {
      const x = caras ? (Number(n || 1) * (Number(caras) + 1)) / 2 : Number(fijo);
      return s + (signo === "-" ? -x : x);
    },
    0,
  );

/** Los PV más altos que puede tener a su nivel: el máximo en cada dado, su Constitución, su raza y sus dotes. */
export function pvPosibles(p: ConEquipo & { atributos: Record<Atributo, number> }) {
  const porNivel =
    modificador(p.atributos.con) +
    (tieneRasgo(p, /(^|: ?)duro\b|\btough\b/) ? 2 : 0) +
    (/(enan|dwarf).*(colina|hill)|(colina|hill).*(enan|dwarf)/i.test(p.raza ?? "") ? 1 : 0);
  return (
    clasesDe(p).reduce((n, c) => n + dadoDeGolpe(c.clase) * c.nivel, 0) +
    porNivel * p.nivel +
    enClase(p, "hechicero").nivel
  );
}

/** Lo que tiene que no sale del Manual o no le corresponde a su nivel. */
export function loRaro(p: ConEquipo & Revisable): Raro[] {
  const raros: Raro[] = [];
  const sacar = (tipo: string, que: string, motivo: string) =>
    raros.push({ id: `${tipo}:${que}`, que, motivo, arreglo: { tipo: "sacar" } });

  if (!esRazaDelManual(p.raza))
    raros.push({
      id: `raza:${p.raza}`,
      que: `Raza: ${p.raza}`,
      motivo: "no está en el Manual",
      arreglo: null,
    });
  const tope = enClase(p, "barbaro").nivel >= 20 ? 24 : 20;
  for (const a of ATRIBUTOS)
    if (p.atributos[a] > tope)
      raros.push({
        id: `atributo:${a}:${p.atributos[a]}`,
        que: `${NOMBRE_ATRIBUTO[a]} ${p.atributos[a]}`,
        motivo: `el tope es ${tope}`,
        arreglo: { tipo: "corregir", por: `${tope}` },
      });
  // Con una clase de otro libro no se sabe qué le corresponde.
  const conocida = clasesDe(p).every((c) => c.id);
  const pv = pvPosibles(p);
  if (conocida && p.pv_max > pv)
    raros.push({
      id: `pv:${p.pv_max}`,
      que: `${p.pv_max} PV`,
      motivo: `a su nivel no puede pasar de ${pv}`,
      arreglo: { tipo: "corregir", por: `${pv}` },
    });
  if (
    conocida &&
    !p.puesto &&
    !deducirPuesto(p, p.equipo, p.ca) &&
    !puestosPosibles(p, p.ca).length &&
    p.ca > caDe(p, { armadura: null, escudo: null })
  )
    raros.push({
      id: `ca:${p.ca}`,
      que: `CA ${p.ca}`,
      motivo: "no sale de ninguna armadura que sepa usar",
      arreglo: { tipo: "corregir", por: `${caDe(p, { armadura: null, escudo: null })}` },
    });

  for (const linea of p.ataques) {
    const a = leerLineaDeAtaque(linea);
    const nombre = a?.nombre ?? linea;
    const prohibido = motivoProhibido(nombre);
    const suyo = a && ataqueDelManual(a.nombre, a.danio, p);
    const cj = buscarConjuro(nombreDeConjuro(nombre));
    if (prohibido) sacar("ataque", linea, prohibido);
    else if (suyo && a && (a.bono > suyo.bono || promedio(a.danio) > promedio(suyo.danio)))
      raros.push({
        id: `ataque:${linea}`,
        que: linea,
        motivo: "los números son más altos de lo que le da su hoja",
        arreglo: { tipo: "corregir", por: suyo.linea },
      });
    else if (!suyo && !(cj && puedeSaber({ ...p, rasgos: p.rasgos }, cj)))
      sacar("ataque", linea, "no es un arma del Manual ni un conjuro que pueda saber");
  }
  for (const x of conocida ? p.conjuros : []) {
    const cj = buscarConjuro(nombreDeConjuro(x));
    if (!cj) sacar("conjuro", x, "no está en el Manual");
    else if (!puedeSaber({ ...p, rasgos: p.rasgos }, cj))
      sacar("conjuro", x, "no es de su clase o de su nivel");
  }
  for (const x of p.rasgos)
    if (esPoderInventado(x)) sacar("rasgo", x, "es un poder que no existe en las reglas");
  for (const x of p.equipo) {
    const motivo = motivoProhibido(x);
    if (motivo) sacar("equipo", x, motivo);
  }
  return raros.filter((x, i) => raros.findIndex((y) => y.id === x.id) === i);
}

/** Lo raro de una fila de `personaje` que quien creó la sala todavía no miró. */
export const sinRevisar = (fila: Record<string, unknown>): Raro[] => {
  const p = {
    ...fila,
    atributos: Object.fromEntries(ATRIBUTOS.map((a) => [a, fila[a]])),
    rasgos: fila.rasgos ?? [],
  } as unknown as ConEquipo & Revisable;
  return loRaro(p).filter((x) => !(fila.revisado as string[]).includes(x.id));
};

export interface PorRevisar {
  id: string;
  nombre: string;
  raros: Raro[];
}

/** Los personajes de la sala con algo por mirar. Solo para quien la creó. */
export async function personajesPorRevisar(duenioId: string, campaniaId: string): Promise<PorRevisar[]> {
  const filas = await db()`select p.* from personaje p join campania c on c.id = p.campania_id
    where c.id = ${campaniaId} and c.duenio_id = ${duenioId} and p.estado <> 'muerto' order by p.created_at`;
  return filas
    .map((p) => ({ id: p.id as string, nombre: p.nombre as string, raros: sinRevisar(p) }))
    .filter((p) => p.raros.length);
}

/** Quien creó la sala decide sobre una cosa: se queda como está, o se saca o corrige. */
export async function decidirRaro(
  duenioId: string,
  codigoSala: string,
  personajeId: string,
  raroId: string,
  queda: boolean,
) {
  await db().begin(async (tx) => {
    const [p] = await tx`select p.* from personaje p join campania c on c.id = p.campania_id
      where p.id = ${personajeId} and c.codigo_sala = ${codigoSala} and c.duenio_id = ${duenioId}
        and c.deleted_at is null for update of p`;
    if (!p) throw new ErrorSala("Solo quien creó la sala puede revisar los personajes.");
    const raro = sinRevisar(p).find((x) => x.id === raroId);
    if (!raro) throw new ErrorSala("Eso ya se revisó o cambió: actualizá la página.");
    if (queda) {
      await tx`update personaje set revisado = array_append(revisado, ${raro.id}) where id = ${p.id}`;
      return;
    }
    if (!raro.arreglo) throw new ErrorSala("Eso no se puede corregir solo: hablalo con el jugador.");
    const [tipo] = raro.id.split(":");
    const por = raro.arreglo.tipo === "corregir" ? raro.arreglo.por : null;
    await anotarPuesto(tx, p.id);
    if (tipo === "atributo") {
      const a = raro.id.split(":")[1] as Atributo;
      await tx`update personaje set ${tx({ [a]: Number(por) })} where id = ${p.id}`;
    } else if (tipo === "pv")
      await tx`update personaje set pv_max = ${Number(por)}, pv_actual = least(pv_actual, ${Number(por)})
        where id = ${p.id}`;
    else if (tipo === "ca")
      await tx`update personaje set puesto = ${tx.json({ armadura: null, escudo: null })} where id = ${p.id}`;
    else {
      const columna = { ataque: "ataques", conjuro: "conjuros", rasgo: "rasgos", equipo: "equipo" }[tipo!]!;
      const lista = (p[columna] as string[]).flatMap((x) => (x !== raro.que ? [x] : por ? [por] : []));
      const valor = columna === "rasgos" ? tx.json(lista) : lista;
      await tx`update personaje set ${tx({ [columna]: valor })} where id = ${p.id}`;
    }
    await ajustarCa(tx, p.id);
    await tx`insert into evento (campania_id, tipo, actor, datos) values (${p.campania_id}, 'equipo', ${p.id},
      ${tx.json({ texto: `Revisión de ${p.nombre}: ${por ? `${raro.que} pasa a ${por}` : `se saca ${raro.que}`}` })})`;
  });
}
