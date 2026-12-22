import { db } from "@/modulos/db";
import {
  aplicarElecciones,
  ATRIBUTO_DE_DOTE,
  ATRIBUTOS,
  CATALOGO_ELECCIONES,
  CLASES_INICIALES,
  clasesDe,
  CONJUROS_INICIALES,
  conjurosSiempreListos,
  dotesDe,
  ELECCIONES_DE_DOTE,
  eleccionesHasta,
  enClase,
  ErrorReglas,
  hasta,
  leerRasgos,
  magiaDelNivel,
  mejoraDeDote,
  modificador,
  NOMBRE_ATRIBUTO,
  NOMBRE_CLASE,
  NOMBRE_HABILIDAD,
  nivelMaximoDeConjuro,
  pendiente,
  PERICIA_LADRON,
  piesDeMas,
  pvDeMas,
  RASGOS_DE_CLASE,
  rasgosHasta,
  RAZAS,
  resistenciasDeRaza,
  SUBCLASES,
  subclaseDe,
  subclasesDe,
  tieneSubclase,
  type Atributo,
  type Clase,
  type ConEquipo,
  type Eleccion,
  type Habilidad,
  type Pendiente,
} from "@/modulos/reglas";
import { CONJUROS, type Conjuro } from "./conjuros";
import { ajustarCa, anotarPuesto } from "./equipo";
import {
  anotarConjuro,
  ataquesAlDia,
  atributosDe,
  canonico,
  claseDelConjuro,
  comoOpcion,
  esTruco,
  estadoDe,
} from "./nivel";
import { ErrorImportacion } from "./pdf";

// Las elecciones que un personaje tendría que haber hecho y no están en su hoja: las del nivel 1 (dominio, estilo,
// enemigo predilecto…), las de su raza, su subclase y sus dotes. Se deducen de la hoja, así sirve igual para uno
// recién creado, uno importado o uno que viene jugando de antes.

export type ConHoja = ConEquipo & {
  raza: string;
  rasgos: string[];
  competencias: string[];
  conjuros: string[];
  atributos: Record<Atributo, number>;
};

const llana = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** Cómo puede decir lo mismo una hoja importada (sin tildes ni mayúsculas). */
const TAMBIEN: Record<string, RegExp> = {
  "Estilo de combate": /^(fighting style|estilo de lucha)/,
  "Enemigo predilecto": /^(favored enemy|enemigo favorito)/,
  "Explorador nato": /^(natural explorer|explorador natural|terreno predilecto)/,
  "Don del pacto": /^pact (boon|of)/,
};
/** Lo que anota el sistema con ese título sin decir qué se eligió ("Metamagia: dos formas de…"). */
const SIN_ELEGIR = new Set(
  [
    ...Object.values(RASGOS_DE_CLASE).flatMap((x) => Object.values(x).flat()),
    ...Object.keys(NOMBRE_CLASE).flatMap((c) => subclasesDe(c as Clase).flatMap((s) => rasgosHasta(s, 20))),
  ].map(llana),
);

/** Cuántas opciones con ese prefijo ya tiene: "Prefijo: algo", o un rasgo que se llama como una de ellas. */
function yaElegidos(p: ConHoja, prefijo: string, opciones: string[]) {
  const lineas = p.rasgos.filter((r) => !SIN_ELEGIR.has(llana(r)));
  return leerRasgos(lineas).filter(({ nombre, queHace }) => {
    const n = llana(nombre);
    return (
      ((n === llana(prefijo) || TAMBIEN[prefijo]?.test(n)) && queHace) ||
      opciones.some((o) => n === llana(o) || n === `${llana(prefijo)} ${llana(o)}`)
    );
  }).length;
}

/** Cuántos conjuros quedaron anotados como elegidos por eso ("Trucos del tomo: Luz, Mensaje"). */
const yaAnotados = (p: ConHoja, prefijo: string) =>
  p.rasgos.filter((r) => r.startsWith(`${prefijo}: `)).flatMap((r) => r.split(", ")).length;

const claseElegida = (p: ConHoja, prefijo: string) =>
  (Object.keys(NOMBRE_CLASE) as Clase[]).find((c) => p.rasgos.includes(`${prefijo}: ${NOMBRE_CLASE[c]}`));

/** Los conjuros de nivel 1 o más que conocen el caballero y el bribón arcanos, por nivel (Manual). */
const CONOCIDOS_ARCANO = [0, 0, 3, 4, 4, 4, 5, 6, 6, 7, 8, 8, 9, 10, 10, 11, 11, 11, 12, 13];

/** Lo que le falta elegir. Vacío si está todo. */
export function faltantesDe(p: ConHoja): Pendiente[] {
  const clases = clasesDe(p).flatMap((c) =>
    c.id ? [{ ...c, id: c.id, sub: subclaseDe(c.id, c.subclase) }] : [],
  );
  // Una clase que no es del Manual: no se sabe qué le toca.
  if (clases.length !== clasesDe(p).length) return [];
  const estado = estadoDe(p);
  const dotes = dotesDe(p.rasgos);
  const faltan: Pendiente[] = clases
    .filter((c) => !c.subclase && c.nivel >= SUBCLASES[c.id].nivel)
    .map((c) => ({
      id: `subclase:${c.id}`,
      titulo: `Tu subclase de ${NOMBRE_CLASE[c.id]}`,
      ayuda:
        "El camino que sigue tu personaje: le da rasgos propios en algunos niveles. La primera es la recomendada.",
      tipo: "subclase",
      clase: c.id,
      cuantos: 1,
      opciones: subclasesDe(c.id).map((s) => ({
        valor: s.nombre,
        nombre: s.nombre,
        texto: rasgosHasta(s, c.nivel).join(" · "),
      })),
    }));

  const raza = llana(p.raza);
  const debe: Eleccion[] = [
    ...(/semielf|half-elf/.test(raza) ? [["habilidades_semielfo", 2] as Eleccion] : []),
    ...(/draconid|dragonborn/.test(raza) && !resistenciasDeRaza(p).length ? [["linaje", 1] as Eleccion] : []),
    ...clases.flatMap((c, i) => eleccionesHasta(c.id, c.nivel, i === 0)),
    ...clases.flatMap((c) => hasta(c.sub?.elecciones, c.nivel)),
    ...dotes.flatMap((d) => ELECCIONES_DE_DOTE[d] ?? []),
  ];
  /** El nivel con el que se miran los requisitos: el de la clase que da esa elección. */
  const nivelDe = (id: string) =>
    clases.find((c, i) =>
      [...eleccionesHasta(c.id, c.nivel, i === 0), ...hasta(c.sub?.elecciones, c.nivel)].some(
        ([x]) => x === id,
      ),
    )?.nivel ?? p.nivel;

  // Lo que ya tiene se descuenta en el orden en que lo fue ganando.
  const quedan = new Map<string, number>();
  const descontar = (bolsa: string, cuantos: number, tiene: () => number) => {
    const hay = quedan.get(bolsa) ?? tiene();
    quedan.set(bolsa, Math.max(0, hay - cuantos));
    return Math.max(0, cuantos - hay);
  };
  const conPericia = (de: Habilidad[]) => de.filter((h) => p.competencias.includes(`pericia:${h}`)).length;
  const expertas = debe.some(([id]) => id === "bendicion_conocimiento")
    ? Math.min(2, conPericia((CATALOGO_ELECCIONES.bendicion_conocimiento as { de: Habilidad[] }).de))
    : 0;
  const habilidades = () => {
    const suyas = p.competencias.filter((c) => c.startsWith("habilidad:"));
    const deRaza = Object.values(RAZAS)
      .filter((r) => llana(r.nombre) === raza)
      .flatMap((r) => r.habilidades as readonly string[]);
    const base =
      CLASES_INICIALES[clases[0]!.id].cuantas +
      2 +
      deRaza.length +
      (p.rasgos.some((r) => r.startsWith("Invocación: Influencia seductora")) ? 2 : 0);
    return Math.max(0, suyas.length - base - expertas);
  };

  const juntas = new Map<string, number>();
  for (const [id, n] of debe) juntas.set(id, (juntas.get(id) ?? 0) + n);
  for (const [id, cuantos] of juntas) {
    const c = CATALOGO_ELECCIONES[id]!;
    let falta = 0;
    if (c.tipo === "rasgo")
      falta = descontar(c.prefijo, cuantos, () =>
        yaElegidos(
          p,
          c.prefijo,
          c.opciones.map((o) => o.nombre),
        ),
      );
    else if (c.tipo === "habilidad") falta = descontar("habilidad", cuantos, habilidades);
    else if (c.tipo === "experto") falta = cuantos - expertas;
    else if (c.tipo === "pericia")
      falta = descontar(
        "pericia",
        cuantos,
        () =>
          p.competencias.filter((x) => x.startsWith("pericia:")).length -
          expertas +
          Number(p.rasgos.includes(PERICIA_LADRON)),
      );
    if (falta > 0) faltan.push(pendiente([id, falta], nivelDe(id), estado));
  }
  for (const d of dotes)
    if (ATRIBUTO_DE_DOTE[d] && !p.rasgos.some((r) => r.startsWith(`Mejora de ${d}: `)))
      faltan.push(mejoraDeDote(d, p.atributos));
  faltan.push(...conjurosQueFaltan(p, clases, debe, dotes));
  return faltan.filter((x) => x.cuantos > 0);
}

type ClaseConocida = { id: Clase; nivel: number; sub: ReturnType<typeof subclaseDe> };

/** Los trucos y conjuros que dan la raza, la subclase, el pacto y las dotes, aparte de los de cada nivel. */
function conjurosQueFaltan(
  p: ConHoja,
  clases: ClaseConocida[],
  debe: Eleccion[],
  dotes: string[],
): Pendiente[] {
  const suyos = new Set([...p.conjuros.map(canonico), ...conjurosSiempreListos(p).map((c) => c.nombre)]);
  const deClase = (clase: Clase) => (c: Conjuro) => c.clases.includes(clase);
  const armar = (id: string, cuantos: number, clase: Clase | undefined, sirve: (c: Conjuro) => boolean) => ({
    ...pendiente(
      [id, cuantos],
      0,
      estadoDe(p),
      CONJUROS.filter((c) => !suyos.has(c.nombre) && sirve(c))
        .sort((a, b) => a.nivel - b.nivel || a.nombre.localeCompare(b.nombre))
        .map(comoOpcion)
        .map((o) => ({
          valor: o.nombre,
          nombre: o.nombre,
          texto: [o.nivel && `nivel ${o.nivel}`, o.queHace].filter(Boolean).join(" · "),
        })),
    ),
    clase,
  });
  const cuantos = (id: string) => debe.filter(([x]) => x === id).reduce((n, [, c]) => n + c, 0);
  const quienDebe = (id: string) =>
    clases.find((c) => hasta(c.sub?.elecciones, c.nivel).some(([x]) => x === id))?.id;
  const raza = llana(p.raza);
  const iniciado = claseElegida(p, "Iniciado en la magia");
  const ritualista = claseElegida(p, "Ritualista");
  const ATAQUE = [
    "Estallido arcano",
    "Látigo de espinas",
    "Rayo de escarcha",
    "Saeta de fuego",
    "Toque gélido",
  ];

  const trucos: [id: string, cuantos: number, clase: Clase | undefined, sirve: (c: Conjuro) => boolean][] = [
    ["truco_elfo", /^(alto )?elf[oa]$|alto elfo|high elf/.test(raza) ? 1 : 0, "mago", deClase("mago")],
    ["truco_tierra", cuantos("truco_tierra"), "druida", deClase("druida")],
    ["acolito_truco", cuantos("acolito_truco"), "clerigo", deClase("druida")],
    // Solo si ya sabía el que da la escuela.
    [
      "truco_ilusion",
      p.conjuros.some((c) => esTruco(c) && canonico(c) === "Ilusión menor") ? cuantos("truco_ilusion") : 0,
      "mago",
      deClase("mago"),
    ],
    ["trucos_arcano", cuantos("trucos_arcano"), quienDebe("trucos_arcano"), deClase("mago")],
    [
      "trucos_tomo",
      p.rasgos.some((r) => /pacto del tomo|pact of the tome/.test(llana(r))) ? 3 : 0,
      "brujo",
      () => true,
    ],
    ["iniciado_trucos", iniciado ? 2 : 0, iniciado, deClase(iniciado ?? "mago")],
    [
      "truco_francotirador",
      dotes.includes("Francotirador de conjuros") ? 1 : 0,
      undefined,
      (c) => ATAQUE.includes(c.nombre) || c.nombre === "Contacto electrizante",
    ],
  ];
  // Los que ya trae de más sobre los de su clase cuentan como elegidos, aunque la hoja no diga por qué los tiene.
  const mods = Object.fromEntries(ATRIBUTOS.map((a) => [a, modificador(p.atributos[a])])) as Record<
    Atributo,
    number
  >;
  const deSuClase = clases.reduce(
    (n, c) =>
      n +
      (CONJUROS_INICIALES[c.id]?.trucos ?? 0) +
      [4, 10].filter((x) => x <= c.nivel).reduce((m, x) => m + magiaDelNivel(c.id, x, mods).trucos, 0),
    0,
  );
  const marcados = trucos.reduce((n, [id]) => n + yaAnotados(p, prefijoDe(id)), 0);
  let deMas = Math.max(0, p.conjuros.filter(esTruco).length - deSuClase - marcados);
  const r: Pendiente[] = [];
  for (const [id, n, clase, sirve] of trucos) {
    let falta = Math.max(0, n - yaAnotados(p, prefijoDe(id)));
    const usa = Math.min(falta, deMas);
    deMas -= usa;
    falta -= usa;
    if (falta) r.push(armar(id, falta, clase, (c) => c.nivel === 0 && sirve(c)));
  }

  // Caballero y bribón arcanos: dos escuelas, y algunos libres (uno en el 3, y los del 8, 14 y 20).
  for (const c of clases) {
    if (!tieneSubclase(p, c.id, c.id === "guerrero" ? "Caballero arcano" : "Bribón arcano", 3)) continue;
    const escuelas = c.id === "guerrero" ? ["abjuración", "evocación"] : ["encantamiento", "ilusión"];
    const sabe = CONOCIDOS_ARCANO[c.nivel - 1]!;
    const libres = 1 + [8, 14, 20].filter((n) => n <= c.nivel).length;
    const marca = c === clases[0] ? undefined : NOMBRE_CLASE[c.id];
    const tiene = p.conjuros.filter((x) => !esTruco(x) && claseDelConjuro(x) === marca).map(canonico);
    const deEscuela = CONJUROS.filter((x) => tiene.includes(x.nombre) && escuelas.includes(x.escuela)).length;
    const faltan = Math.max(0, sabe - tiene.length);
    const estrictos = Math.min(faltan, Math.max(0, sabe - libres - deEscuela));
    const puede = (x: Conjuro) =>
      x.nivel >= 1 && x.nivel <= nivelMaximoDeConjuro(c.id, c.nivel, true) && x.clases.includes("mago");
    if (estrictos)
      r.push(armar("conjuros_arcanos", estrictos, c.id, (x) => puede(x) && escuelas.includes(x.escuela)));
    if (faltan > estrictos) r.push(armar("conjuros_arcanos_libres", faltan - estrictos, c.id, puede));
  }

  const conjuros: [string, number, Clase | undefined, (c: Conjuro) => boolean][] = [
    [
      "secretos_saber",
      cuantos("secretos_saber"),
      "bardo",
      (c) => c.nivel >= 1 && c.nivel <= nivelMaximoDeConjuro("bardo", enClase(p, "bardo").nivel),
    ],
    ["iniciado_conjuro", iniciado ? 1 : 0, iniciado, (c) => c.nivel === 1 && c.clases.includes(iniciado!)],
    [
      "ritualista_conjuros",
      ritualista ? 2 : 0,
      ritualista,
      (c) => c.nivel === 1 && c.ritual && c.clases.includes(ritualista!),
    ],
  ];
  for (const [id, n, clase, sirve] of conjuros) {
    const falta = Math.max(0, n - yaAnotados(p, prefijoDe(id)));
    if (falta) r.push(armar(id, falta, clase, sirve));
  }
  return r;
}
const prefijoDe = (id: string) => (CATALOGO_ELECCIONES[id] as { prefijo?: string }).prefijo!;

/** De una fila de `personaje`. */
export const conHoja = (f: Record<string, unknown>) =>
  ({ ...f, rasgos: f.rasgos ?? [], atributos: atributosDe(f) }) as unknown as ConHoja;

/**
 * El jugador completa lo que le faltaba elegir (todo o una parte). Suma lo que da: rasgos, habilidades, conjuros,
 * atributos, PV, CA y ataques. Queda en el registro de la mesa.
 */
export async function completarElecciones(
  perfilId: string,
  codigoSala: string,
  elegido: Record<string, string[]>,
) {
  return db().begin(async (tx) => {
    const [f] = await tx`select p.* from personaje p join campania c on c.id = p.campania_id
      where c.codigo_sala = ${codigoSala} and c.deleted_at is null and p.perfil_id = ${perfilId}
        and p.estado <> 'muerto' for update of p`;
    if (!f) throw new ErrorImportacion("Todavía no tenés personaje en esta sala.");
    await anotarPuesto(tx, f.id);
    const p = conHoja(f);
    let r;
    try {
      r = aplicarElecciones(faltantesDe(p), elegido, true);
    } catch (e) {
      if (e instanceof ErrorReglas) throw new ErrorImportacion(e.message);
      throw e;
    }
    const nuevo: ConHoja = { ...p, rasgos: [...p.rasgos, ...r.rasgos], atributos: { ...p.atributos } };
    for (const { clase, subclase } of r.subclases) {
      const s = subclaseDe(clase, subclase)!;
      nuevo.rasgos.push(...rasgosHasta(s, enClase(p, clase).nivel).filter((x) => !nuevo.rasgos.includes(x)));
      if (clasesDe(p)[0]!.id === clase) nuevo.subclase = subclase;
      else nuevo.otras_clases = nuevo.otras_clases!.map((o) => (o.clase === clase ? { ...o, subclase } : o));
    }
    for (const a of r.atributos) nuevo.atributos[a] = Math.min(20, nuevo.atributos[a] + 1);
    const conjuros = r.conjuros.map((c) =>
      anotarConjuro(p, c.clase ?? clasesDe(p)[0]!.id!, c.nombre, c.truco ? "truco" : undefined),
    );
    if (new Set(r.conjuros.map((c) => c.nombre)).size < conjuros.length)
      throw new ErrorImportacion("Elegiste dos veces el mismo conjuro.");
    if (!r.rasgos.length && !r.competencias.length && !conjuros.length && !r.subclases.length)
      throw new ErrorImportacion("No elegiste nada.");
    // Más Constitución, o un linaje dracónico, valen por todos sus niveles.
    const pvDe = (q: ConHoja) => {
      const x = pvDeMas(q);
      return (
        (modificador(q.atributos.con) + x.porNivel) * q.nivel + x.porHechicero * enClase(q, "hechicero").nivel
      );
    };
    const pv = pvDe(nuevo) - pvDe(p);
    const idiomas = r.rasgos.flatMap((x) => /^Idioma: (.+)$/.exec(x)?.[1] ?? []);
    await tx`update personaje set ${tx(nuevo.atributos)},
        pv_max = pv_max + ${pv}, pv_actual = case when estado = 'consciente' then pv_actual + ${pv} else pv_actual end,
        velocidad = velocidad + ${piesDeMas(nuevo) - piesDeMas(p)}, subclase = ${nuevo.subclase},
        otras_clases = ${tx.json((nuevo.otras_clases ?? []) as never)}, rasgos = ${tx.json(nuevo.rasgos)},
        competencias = ${[...new Set([...p.competencias, ...r.competencias])]},
        conjuros = ${[...p.conjuros, ...conjuros]}, ataques = ${ataquesAlDia(f.ataques, nuevo)},
        idiomas = ${[...new Set([...f.idiomas, ...idiomas])]}, version = version + 1, updated_at = now()
      where id = ${f.id}`;
    const ca = await ajustarCa(tx, f.id);
    const cambios = [
      ...r.subclases.map((s) => s.subclase),
      ...r.rasgos.map((x) => x.replace(/ \(.*\)$/, "")),
      ...r.competencias
        .filter((x) => x.startsWith("habilidad:"))
        .map((x) => NOMBRE_HABILIDAD[x.slice("habilidad:".length) as Habilidad]),
      ...r.competencias
        .filter((x) => x.startsWith("pericia:"))
        .map((x) => `pericia en ${NOMBRE_HABILIDAD[x.slice("pericia:".length) as Habilidad]}`),
      ...[...new Set(r.atributos)].map((a) => `${NOMBRE_ATRIBUTO[a]} ${nuevo.atributos[a]}`),
      ...(pv ? [`+${pv} PV`] : []),
      ...(ca !== f.ca ? [`CA ${ca}`] : []),
    ];
    const texto = `${f.nombre} completó su hoja: ${cambios.join(", ")}`;
    await tx`insert into evento (campania_id, tipo, actor, datos) values (${f.campania_id}, 'nivel', ${f.id},
      ${tx.json({ texto })})`;
    return { texto };
  });
}
