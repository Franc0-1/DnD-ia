import "server-only";
import type { TransactionSql } from "postgres";
import { z } from "zod";
import { ErrorSala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { ataquesConLoQueSabe, buscarConjuro } from "@/modulos/personajes";
import {
  ataquesDelTurno,
  deEsteTurno,
  golpeAdicional,
  pegaBienEnElAgua,
  piesQueQuita,
  piesSinArmadura,
  porQueNoPega,
  tieneRasgo,
  type ConEquipo,
  type EsteTurno,
  type Golpe,
  puestoAjeno,
  leerLineaDeAtaque,
  reconocerArma,
  cargaDe,
  velocidadConCarga,
  esFuenteDeLuz,
  FUENTES_DE_LUZ,
  iluminacion,
  incluye,
  LUCES,
  veCasilla,
  visionDeRaza,
  type FuenteDeLuz,
  type Luz,
  ajustarDanio,
  armarEncuentro,
  dificultadDe,
  bonoFuria,
  esTipoDanio,
  lineaAgotamiento,
  velocidadConAgotamiento,
  type Defensas,
  dadosCastigo,
  dadosFurtivo,
  espaciosDe,
  distanciaPies,
  type Gente,
  entero,
  alcanzables,
  camino,
  cobertura,
  COBERTURA,
  bonoCompetencia,
  dadoArtesMarciales,
  EFECTOS_DE_COMBATE,
  sinVelocidad,
  criticoAutomatico,
  esMediano,
  esSemiorco,
  CONDICIONES,
  combinarModos,
  condicionesEfectivas,
  ErrorReglas,
  explorar,
  generarMapa,
  lineaDeVision,
  mapaLlano,
  modificador,
  modoDeAtaque,
  puedeActuar,
  nombreCasilla,
  OBSTACULO,
  pasoHacia,
  recorrido,
  rngDelSistema,
  resolverAtaque,
  siguienteTurno,
  TIPOS_DANIO,
  tirar,
  tirarDanio,
  estaEstable,
  ordenarIniciativa,
  tirarIniciativa,
  TIPOS_MAPA,
  textoEfectos,
  tamanio,
  ubicacionesIniciales,
  validarMovimiento,
  xpPorVd,
  esPared,
  armaduraEn,
  pesoArmadura,
  type Puesto,
  parsear,
  type Casilla,
  type Mapa,
  type Modo,
  type ModoMuerte,
  enClase,
  golpesDe,
  type ConClases,
  caDeHoy,
  sumaDeConjuros,
  tieneDote,
  eligio,
  tieneSubclase,
  superioridad,
  recursosDe,
  municionDe,
  MANIOBRAS_DE_GOLPE,
  type Atributo,
  fuerzaParaCargar,
  type Aliado,
  type Mandato,
} from "@/modulos/reglas";
import { hayReaccionQueEspera, ofrecerReaccion } from "./reacciones";
import {
  danioDeConjuro,
  enUnSoloRayo,
  sumaDeConjuro,
  efectosDelGolpe,
  revisarConcentracionDe,
  revisarConcentraciones,
  salvaDeNuevo,
  terminanSalvaciones,
} from "./area";
import { recuperarMuniciones, verMunicion, gastarMunicion } from "./municion";
import {
  alPisar,
  aplicarZonas,
  avanzanZonas,
  casillasDe,
  cuchillasEnMedio,
  defDe,
  enSilencio,
  frenosDe,
  loAtrapa,
  ojosDe,
  pisar,
  seZafa,
  tocanZonas,
  sinMagia,
  verQueLlega,
  vientoEnMedio,
  zonasDe,
  zonasQueTraen,
} from "./zonas";
import {
  atacaCriatura,
  companeroEnPelea,
  duenoDe,
  entranLasDeTodos,
  esFamiliar,
  guardarCriaturas,
  jugarAliado,
  ordenesDe,
  revisarInvocadas,
  trasSuDueno,
} from "./criaturas";
import {
  dados,
  daniarMontura,
  daniarPersonaje,
  efectosDe,
  ErrorHerramienta,
  guardarEfectos,
  bonoDe,
  modoPorRasgos,
  herramienta,
  normalizar,
  pedirTirada,
  personaje,
  quienDe,
  encender,
  textoPedido,
  vidaDe,
  type Contexto,
  type Efectos,
  type Extra,
  type Pedido,
} from "./herramienta";
import { conQueAtaca, verExtra, type ConQue } from "./con-que";
import {
  alcanceDe,
  ataqueDeReaccion,
  empiezaElEnemigo,
  golpear,
  huir,
  jugarEnemigo,
  legendarias,
  type ComoPelea,
} from "./enemigos";

interface Ataque {
  nombre: string;
  bono: number;
  danio: string;
  tipo: string;
}
export interface DatosMonstruo extends ComoPelea {
  pv: number;
  ca: number;
  iniciativa: number;
  ataque: Ataque;
  /** En pies; sin el dato, 30. */
  velocidad?: number;
  /** Modificadores de Fuerza, Destreza y Sabiduría, bono de Percepción y tamaño (para agarrar, empujar y buscar). */
  fue?: number;
  des?: number;
  sab?: number;
  intel?: number;
  car?: number;
  /** "2d8+4": de lo que suma cada dado sale su Constitución. */
  dados_pv?: string;
  percepcion?: number;
  tamanio?: string;
  /** Lo que vuela, en pies: usa la mejor de sus velocidades y pasa por encima de los demás. */
  velocidad_vuelo?: number;
  /** Lo que nada, en pies; sin el dato no sabe nadar. */
  velocidad_nado?: number;
  /** Hasta dónde ve en la oscuridad, en pies. */
  vision_oscuridad?: number;
  /** Daño que resiste (mitad), que no le hace nada o que le hace el doble, y condiciones que no le entran. */
  resistencias?: string[];
  inmunidades?: string[];
  vulnerabilidades?: string[];
  inmune_condiciones?: string[];
}

/** Las defensas de un monstruo del catálogo, como las usa `ajustarDanio`. */
const defensasDe = (m: Partial<DatosMonstruo>): Defensas => ({
  resistencias: (m.resistencias ?? []).filter(esTipoDanio),
  inmunidades: (m.inmunidades ?? []).filter(esTipoDanio),
  vulnerabilidades: (m.vulnerabilidades ?? []).filter(esTipoDanio),
});

/** Las defensas de un monstruo en palabras, para el DM; "" si no tiene. */
const FISICO = ["contundente", "perforante", "cortante"] as const;

const textoDefensas = (m: Partial<DatosMonstruo>) =>
  [
    m.vulnerabilidades?.length && `vulnerable a ${m.vulnerabilidades.join(", ")}`,
    m.resistencias?.length && `resiste ${m.resistencias.join(", ")}`,
    m.inmunidades?.length && `inmune a ${m.inmunidades.join(", ")}`,
    m.inmune_condiciones?.length && `no puede quedar ${m.inmune_condiciones.join(", ")}`,
  ]
    .filter(Boolean)
    .join("; ");

/** Hasta dónde llega un ataque cuerpo a cuerpo, en pies. */
export const ALCANCE_CUERPO_A_CUERPO = 5;

/** De menor a mayor: se puede agarrar o empujar a alguien de hasta un tamaño más que uno. */
export const TAMANIOS = ["pequeno", "mediano", "grande", "enorme"] as const;
export const indiceTamanio = (t: string) => Math.max(0, TAMANIOS.indexOf(t as never));
/** Medianos (halflings) y gnomos son pequeños; el resto de las razas, medianas. */
export const tamanioDeRaza = (raza: string) => (/mediano|halfling|gnom/i.test(raza) ? "pequeno" : "mediano");

export interface Participante {
  id: string;
  nombre: string;
  personajeId: string | null;
  ca: number;
  pv: number;
  pvMax: number;
  /** consciente, inconsciente o muerto para personajes; consciente o caido para enemigos. */
  estado: string;
  ataque: Ataque | null;
  vd: number;
  /** Su casilla en la grilla; null en un combate empezado antes de que hubiera grilla. */
  pos: Casilla | null;
  velocidad: number;
  /** Pies de movimiento que ya gastó en su turno. */
  movido: number;
  /** Un jefe tiene el doble de PV y, a mitad de vida, pasa a la fase 2 (ver `Fase2`). */
  jefe: boolean;
  fase: number;
  /** Qué hace el jefe al pasar a la fase 2; null en los demás (y en los jefes de antes: furia). */
  fase2: Fase2 | null;
  /** Las que puso el DM (los personajes las llevan en su ficha; los enemigos, solo en este combate). */
  condiciones: string[];
  /** Por dónde caminó en su último turno, sin la casilla donde quedó. */
  huella: Casilla[];
  /** El tipo del monstruo ("muerto viviente", "bestia"…); "" para los personajes. */
  tipo: string;
  /** Lo que tiene activo por sus rasgos (furia, forma salvaje…); {} para los enemigos. */
  efectos: Efectos;
  /** Una criatura que pelea para un personaje; null en los demás. */
  aliado: Aliado | null;
  /** Ya usó su reacción en esta ronda (la recupera al empezar su turno). */
  reaccion: boolean;
  /** pequeno, mediano o grande. */
  tamanio: string;
  /** Un mediano (de los personajes): pasa por el lugar de cualquiera más grande. */
  mediano?: boolean;
  /** Los modificadores del monstruo para agarrar, empujar y buscar escondidos; null en los personajes. */
  stats: { fue: number; des: number; percepcion: number } | null;
  /** Nivel de agotamiento (0 en los enemigos). */
  agotamiento: number;
  /** Los datos del monstruo en el catálogo (defensas incluidas); null en los personajes. */
  datos: DatosMonstruo | null;
  /** Hasta dónde ve en la oscuridad, en pies (0 si no puede). */
  oscuridad: number;
  /** Lo que lleva encendido; null si nada. */
  fuente: FuenteDeLuz | null;
  /** Su velocidad de nado, en pies (0 si no tiene). */
  nado: number;
  /** Tiene la dote Combatiente montado. */
  jineteExperto: boolean;
  /** Su clase y sus rasgos; null en los enemigos. */
  quien: (ConClases & { rasgos: string[] }) | null;
}

/** Algo que se va solo: una condición al terminar el turno de alguien, o la huida de un expulsado. */
export type Expira =
  // `alAtacar`: también se va si ataca o lanza un conjuro (la invisibilidad de un rasgo).
  | { tipo: "condicion"; quien: string; condicion: string; de: string; ronda: number; alAtacar?: boolean }
  // Falló una salvación contra algo de un personaje (`de`): le dura `turnos` suyos. `repite`: salva de nuevo al final
  // de cada uno. `alDanio`: se le va si lo lastiman. `conjuro`: se le va si `de` deja de concentrarse en él.
  | {
      tipo: "salvacion";
      quien: string;
      condicion: string;
      atributo: Atributo;
      cd: number;
      de: string | null;
      conjuro: string | null;
      turnos: number;
      repite?: boolean;
      alDanio?: boolean;
      /** Si vuelve a fallar, queda así y ya no se le pasa solo. */
      empeora?: string;
      /** El enemigo que se concentra en eso: se corta si cae o si lo lastiman y falla. */
      concentra?: string;
      /** El enemigo que se lo hizo: el asustado lo está solo mientras lo ve. */
      fuente?: string;
      /** El conjuro del mapa que lo tiene así: se le va cuando ese conjuro se termina. */
      zona?: string;
    }
  // Un conjuro que se queda en el mapa (ver `ZONAS`). `centro` y `hacia`, como se puso; `casillas`, las que ocupa (la que
  // sigue al lanzador se recalcula); `calor`, las que quema de un lado. `mas`: niveles por encima del suyo.
  | {
      tipo: "zona";
      conjuro: string;
      de: string;
      centro: Casilla;
      hacia?: Casilla;
      casillas: Casilla[];
      calor?: Casilla[];
      cd: number;
      mas: number;
      concentracion: boolean;
      /** La ronda en que se termina. */
      hasta?: number;
      /** Lo que le queda por hacer: daño o golpes. */
      queda?: number;
      /** Los turnos del lanzador que pasaron desde que lo lanzó. */
      turnos?: number;
      /** Los que ya salvaron, si es de una sola vez. */
      salvaron?: string[];
      /** A quiénes ya les hizo lo de entrar en este turno. */
      ya?: { turno: string; ids: string[] };
    }
  | { tipo: "expulsado"; quien: string; hasta: number }
  // Ayuda: `quien` ataca a `contra` con ventaja (o, sin `contra`, hace su próxima prueba con ventaja), hasta que
  // empiece el próximo turno de `de`.
  | { tipo: "ayuda"; quien: string; contra: string | null; de: string }
  // `de` tiene agarrado a `quien`: se suelta si `de` queda incapacitado o se separan.
  | { tipo: "agarre"; quien: string; de: string };

/** Muertos vivientes e infernales: los que expulsa el paladín y los que reciben más castigo divino. */
export const esMaldito = (p: { tipo: string }) => /muerto viviente|infernal|demonio|diablo/.test(p.tipo);

/** Las condiciones que cuentan en una tirada: las suyas más las de estar a 0 PV. */
export const condicionesDe = (p: Participante) =>
  condicionesEfectivas(p.estado === "inconsciente" ? [...p.condiciones, "inconsciente"] : p.condiciones);

/** Los que le dan miedo y siguen en pie; null si no se sabe de quién es (vale siempre). */
function deQuienTieneMiedo(co: Combate, p: Participante) {
  const suyas = co.expiran.filter(
    (x) => x.tipo === "salvacion" && x.quien === p.id && x.condicion === "asustado",
  ) as Extract<Expira, { tipo: "salvacion" }>[];
  if (!suyas.length || suyas.some((x) => !x.fuente && !x.de)) return null;
  return suyas.flatMap((x) =>
    [...co.participantes.values()].filter(
      (o) => enPie(o) && (o.id === x.fuente || (!!o.personajeId && o.personajeId === x.de)),
    ),
  );
}

/** Las condiciones que le cambian las tiradas ahora: el miedo, solo mientras tiene a la vista lo que lo asusta. */
export function condicionesQueCuentan(co: Combate, p: Participante) {
  const c = condicionesDe(p);
  const miedo = c.includes("asustado") ? deQuienTieneMiedo(co, p) : null;
  return miedo && !miedo.some((o) => ve(co, p, o.pos)) ? c.filter((x) => x !== "asustado") : c;
}

/** Las casillas de los que lo asustan y tiene a la vista: no se les puede acercar por su voluntad. */
const loQueTeme = (co: Combate, p: Participante) =>
  !p.condiciones.includes("asustado")
    ? []
    : (deQuienTieneMiedo(co, p) ?? []).filter((o) => o.pos && ve(co, p, o.pos));

/** Quien lo asusta, si ir a `hasta` lo dejaría más cerca. */
export const seLeAcerca = (co: Combate, p: Participante, hasta: Casilla) =>
  loQueTeme(co, p).find((o) => distanciaPies(hasta, o.pos!) < distanciaPies(p.pos!, o.pos!));

/** El personaje como queda para tirar una prueba: sin el miedo, si en la pelea no ve lo que lo asusta. */
export async function sinMiedoLejano<T extends Record<string, unknown>>(c: Contexto, pj: T): Promise<T> {
  if (!(pj.condiciones as string[]).includes("asustado")) return pj;
  const co = await combateActivo(c);
  const yo = co && [...co.participantes.values()].find((x) => x.personajeId === pj.id);
  if (!yo || condicionesQueCuentan(co, yo).includes("asustado")) return pj;
  return { ...pj, condiciones: (pj.condiciones as string[]).filter((x) => x !== "asustado") };
}

/** Derribado: pararse le cuesta la mitad de su velocidad, o 5 pies con Atleta (0 si está de pie). */
const costoDeLevantarse = (p: Participante) =>
  !p.condiciones.includes("derribado")
    ? 0
    : tieneDote(p.quien ?? {}, "Atleta")
      ? 5
      : Math.floor(p.velocidad / 2);

/** Lo que tiene encima en este combate (a un personaje, en su ficha; a un enemigo, acá). */
export async function guardarEfectosDe(c: Contexto, p: Participante, ef: Efectos) {
  p.efectos = ef;
  if (p.personajeId) await guardarEfectos(c, p.personajeId, ef);
  else await c.tx`update participante set efectos = ${c.tx.json(ef as never)} where id = ${p.id}`;
}

/** Ya jugó su primer turno de la pelea. */
const yaJugo = (co: Combate, p: Participante) => co.ronda > 1 || co.orden.indexOf(p.id) <= co.indice;

/** El bárbaro de nivel 7 no pierde el turno por la sorpresa si entra en furia antes que nada. */
export const seSacudeLaSorpresa = (p: Participante) => !!p.quien && enClase(p.quien, "barbaro").nivel >= 7;

/** Un personaje en furia, de pie y a 5 pies de esa casilla, que eligió ese animal. */
const totemCerca = (co: Combate, prefijo: string, animal: string, de: Participante) =>
  [...co.participantes.values()].filter(
    (x) =>
      x.quien &&
      enPie(x) &&
      !!x.efectos.furia &&
      eligio(x.quien, prefijo, animal) &&
      !!x.pos &&
      !!de.pos &&
      distanciaPies(x.pos, de.pos) <= ALCANCE_CUERPO_A_CUERPO,
  );

/** Se para: deja de estar derribado y gasta la mitad de su movimiento. Devuelve lo que le costó. */
async function levantarse(c: Contexto, p: Participante) {
  const costo = costoDeLevantarse(p);
  // Con la velocidad en 0 (agarrado, paralizado) no se puede parar.
  if (!costo || sinVelocidad(condicionesDe(p))) return 0;
  const condiciones = p.condiciones.filter((x) => x !== "derribado");
  if (p.personajeId)
    await c.tx`update personaje set condiciones = ${condiciones} where id = ${p.personajeId}`;
  else await c.tx`update participante set condiciones = ${condiciones} where id = ${p.id}`;
  await c.tx`update participante set movido = movido + ${costo} where id = ${p.id}`;
  Object.assign(p, { condiciones, movido: p.movido + costo });
  return costo;
}

/** Se para sin caminar, en su turno. Devuelve los pies que le costó. */
export async function pararse(c: Contexto, co: Combate, p: Participante) {
  const costo = costoDeLevantarse(p);
  if (!costo) throw new ErrorHerramienta(`${p.nombre} no está en el piso.`);
  const quedan = Math.max(0, velocidadDelTurno(co, p) - p.movido);
  if (quedan < costo)
    throw new ErrorHerramienta(
      `Levantarse cuesta ${costo} pies de movimiento y a ${p.nombre} le quedan ${quedan}.`,
    );
  return levantarse(c, p);
}

/** Ventaja o desventaja según las condiciones de los dos, combinada con la que pidió el DM. */
export function modoContra(
  co: Combate,
  atacante: Participante,
  objetivo: Participante,
  pedido: Modo = "normal",
): Modo {
  const cuerpoACuerpo =
    !atacante.pos || !objetivo.pos || distanciaPies(atacante.pos, objetivo.pos) <= ALCANCE_CUERPO_A_CUERPO;
  const porCondiciones = modoDeAtaque({
    atacante: condicionesQueCuentan(co, atacante),
    objetivo: condicionesDe(objetivo),
    cuerpoACuerpo,
    agotamiento: atacante.agotamiento,
  });
  // Ataque temerario: lo atacan con ventaja; Defensa paciente: con desventaja.
  // Escondido: el que no ve a su atacante le pega con ventaja; al escondido lo atacan con desventaja.
  // A oscuras: el que no ve a su objetivo le pega con desventaja; al que no ve a su atacante, le pegan con ventaja.
  const luces = lucesDe(co);
  const porLuz: Modo[] = [
    ve(co, atacante, objetivo.pos, luces) ? "normal" : "desventaja",
    ve(co, objetivo, atacante.pos, luces) ? "normal" : "ventaja",
  ];
  const porRasgos: Modo[] = [
    objetivo.efectos.temerario ? "ventaja" : "normal",
    objetivo.efectos.esquiva ? "desventaja" : "normal",
    atacante.efectos.escondido ? "ventaja" : "normal",
    objetivo.efectos.escondido ? "desventaja" : "normal",
    // Contorno borroso, Protección contra el bien y el mal.
    sumaDeConjuros(objetivo.efectos).borroso(atacante.tipo) ? "desventaja" : "normal",
    // Voto de enemistad, Invocar duplicidad, Ataque en finta.
    atacante.efectos.contra?.some((x) => x.quien === objetivo.id && (!x.turno || x.turno === claveTurno(co)))
      ? "ventaja"
      : "normal",
    // Ataque de provocación, y los enemigos pegados al Oso totémico: a los demás, con desventaja.
    atacante.efectos.provocado && atacante.efectos.provocado !== objetivo.id ? "desventaja" : "normal",
    esEnemigo(atacante) &&
    !objetivo.efectos.furia &&
    totemCerca(co, "Sintonía", "Oso", atacante).some((x) => x !== objetivo)
      ? "desventaja"
      : "normal",
    objetivo.efectos.distraido && atacante.personajeId && atacante.id !== objetivo.efectos.distraido
      ? "ventaja"
      : "normal",
    // Tótem del Lobo: sus aliados pegan de cerca con ventaja a quien él tiene al lado.
    cuerpoACuerpo &&
    esEnemigo(objetivo) &&
    totemCerca(co, "Tótem", "Lobo", objetivo).some((x) => x !== atacante)
      ? "ventaja"
      : "normal",
    // Asesinar: ventaja contra quien todavía no jugó.
    atacante.quien && tieneSubclase(atacante.quien, "picaro", "Asesino", 3) && !yaJugo(co, objetivo)
      ? "ventaja"
      : "normal",
  ];
  const todos = [pedido, porCondiciones, ...porRasgos, ...porLuz];
  // Escurridizo (pícaro 18): nadie lo ataca con ventaja mientras se pueda mover.
  const escurridizo =
    !!objetivo.quien && enClase(objetivo.quien, "picaro").nivel >= 18 && puedeActuar(condicionesDe(objetivo));
  return combinarModos(...(escurridizo ? todos.filter((m) => m !== "ventaja") : todos));
}

export const FASES_2 = ["furia", "refuerzos", "aguante"] as const;
type Fase2 =
  { tipo: "furia" } | { tipo: "aguante" } | { tipo: "refuerzos"; monstruoId: string; cantidad: number };

export interface Combate {
  id: string;
  ronda: number;
  indice: number;
  orden: string[];
  modo: ModoMuerte;
  participantes: Map<string, Participante>;
  /** El mapa con lo que le cambian los conjuros que hay en él; `base`, sin ellos. */
  mapa: Mapa;
  base: Mapa;
  /** El mapa para la vista (las nubes tapan como paredes) y las casillas donde no se ve: `diablo`, en la oscuridad mágica. */
  paraVer: { comun: Mapa; diablo: Mapa };
  tapadas: { comun: Casilla[]; diablo: Casilla[] };
  /** Lo que el grupo ya vio, "0" y "1" por casilla; null si todavía no se calculó. */
  explorado: string | null;
  expiran: Expira[];
  /** La luz del lugar; las antorchas y linternas de cada uno se suman. */
  luz: Luz;
  /** Pelean bajo el agua. */
  agua: boolean;
  /** Los personajes que no tiraron iniciativa; null si el orden ya está. Vacío: ya se puede ordenar. */
  faltanIniciativa: string[] | null;
  /** El orden se armó recién, en esta misma herramienta: el primero todavía no jugó. */
  recienOrdenado?: boolean;
}

/** La luz de cada casilla ("2", "1", "0"): la del lugar más lo que lleva encendido cada uno. */
const lucesDe = (co: Combate) =>
  iluminacion(co.paraVer.comun, co.luz, [
    ...[...co.participantes.values()].flatMap((p) =>
      p.pos && p.fuente ? [{ pos: p.pos, fuente: p.fuente }] : [],
    ),
    ...zonasDe(co).flatMap((x) => (defDe(x).alumbra ? [{ pos: x.centro, fuente: "antorcha" as const }] : [])),
  ]);

/** Si desde ahí se ve la casilla: ni una pared ni una nube en medio, con luz o con visión en la oscuridad. */
const veDesde = (co: Combate, a: Participante, b: Casilla, luces: string) => {
  const ojos = ojosDe(a);
  const tapado = co.tapadas[ojos];
  return (
    veCasilla(co.paraVer[ojos], luces, a.pos!, a.oscuridad, b) &&
    (!tapado.length || distanciaPies(a.pos!, b) === 0 || (!incluye(tapado, a.pos) && !incluye(tapado, b)))
  );
};

/** Si `a` ve la casilla `b`: no está cegado, sin paredes en medio y con luz, o con visión en la oscuridad. */
export const ve = (co: Combate, a: Participante, b: Casilla | null, luces = lucesDe(co)) =>
  !a.condiciones.includes("cegado") && (!a.pos || !b || veDesde(co, a, b, luces));

/** Lo que ve el grupo ahora ("1" y "0" por casilla): los personajes en pie, con su luz y su visión. */
const vistaDelGrupo = (co: Combate, luces = lucesDe(co)) => {
  const ojos = [...co.participantes.values()].filter((p) => !esEnemigo(p) && enPie(p) && p.pos);
  return co.base.filas
    .flatMap((f, y) => [...f].map((_, x) => (ojos.some((p) => veDesde(co, p, { x, y }, luces)) ? "1" : "0")))
    .join("");
};

/** Cómo ven los jugadores la vida de un enemigo: sin números. */
export function pvAproximado(pv: number, pvMax: number): string {
  if (pv <= 0) return "caído";
  if (pv >= pvMax) return "ileso";
  return pv > pvMax / 2 ? "herido" : "muy herido";
}

/** Del otro bando. Ojo: una criatura del grupo tampoco es un personaje (`personajeId` null), pero no es enemiga. */
export const esEnemigo = (p: Participante) => p.personajeId === null && !p.aliado;
export const enPie = (p: Participante) => p.estado === "consciente";

export async function cargar(
  q: Contexto["tx"] | ReturnType<typeof db>,
  campaniaId: string,
  bloquear: boolean,
): Promise<Combate | null> {
  const [c] = bloquear
    ? await q`select co.id, co.ronda, co.turno_idx, co.orden, co.mapa, co.explorado, co.expiran, co.luz, co.agua, ca.modo_muerte from combate co
        join campania ca on ca.id = co.campania_id
        where co.campania_id = ${campaniaId} and co.estado = 'activo' for update of co`
    : await q`select co.id, co.ronda, co.turno_idx, co.orden, co.mapa, co.explorado, co.expiran, co.luz, co.agua, ca.modo_muerte from combate co
        join campania ca on ca.id = co.campania_id
        where co.campania_id = ${campaniaId} and co.estado = 'activo'`;
  if (!c) return null;
  const filas =
    await q`select pa.id, pa.nombre, pa.personaje_id, pa.iniciativa, pa.ca, pa.pv_actual, pa.pv_max, m.datos, m.vd, m.tipo,
      pa.pos_x, pa.pos_y, pa.movido, pa.es_jefe, pa.fase, pa.fase2, pa.huella, pa.reaccion, pa.luz, pa.efectos as pa_efectos, p.efectos, p.raza, p.clase, p.subclase, p.nivel, p.otras_clases,
      p.des as p_des, (magia(p.id)->>'ca')::int as p_magia_ca, p.agotamiento, p.puesto, p.rasgos,
      coalesce((p.efectos->'forma'->>'velocidad')::int, p.velocidad) as p_velocidad,
      p.fue as p_fue, p.equipo as p_equipo,
      p.mo_cobre + p.mo_plata + p.mo_electro + p.mo_oro + p.mo_platino as p_monedas,
      coalesce((select jsonb_agg(jsonb_build_object('nombre', o.nombre, 'cantidad', i.cantidad))
        from inventario i join objeto o on o.id = i.objeto_id where i.personaje_id = p.id), '[]') as p_objetos,
      coalesce(p.condiciones, pa.condiciones) as condiciones,
      p.concentracion, p.pv_actual as p_pv, p.pv_tope as p_pv_max, p.estado as p_estado,
      coalesce((p.efectos->'forma'->>'ca')::int, p.ca + (magia(p.id)->>'ca')::int) as p_ca
    from participante pa
    left join monstruo m on m.id = pa.monstruo_id
    left join personaje p on p.id = pa.personaje_id
    where pa.combate_id = ${c.id}`;
  const participantes = new Map<string, Participante>(
    filas.map((f) => {
      const efectos = ((f.personaje_id ? f.efectos : f.pa_efectos) ?? {}) as Efectos;
      const conjuros = sumaDeConjuros(efectos);
      const enGrilla = {
        pos: f.pos_x === null ? null : { x: f.pos_x, y: f.pos_y },
        movido: f.movido,
        jefe: f.es_jefe,
        fase: f.fase,
        fase2: f.fase2,
        condiciones: f.condiciones,
        huella: f.huella,
        // Pasado de peso anda a 5 pies (o no se mueve); en forma salvaje, la bestia no carga el equipo.
        velocidad: Math.floor(
          conjuros.velocidad *
            (f.personaje_id
              ? f.efectos?.forma
                ? f.p_velocidad
                : f.efectos?.montura?.montado
                  ? f.efectos.montura.velocidad
                  : velocidadConCarga(
                      f.p_velocidad,
                      cargaDe(fuerzaParaCargar(f.p_fue, f), f.p_equipo, f.p_objetos, Number(f.p_monedas))
                        .velocidadMaxima,
                    ) -
                    piesQueQuita(f.raza ?? "", f.p_fue, f.puesto) -
                    piesSinArmadura(f as never, f.puesto)
              : Math.max(
                  (f.datos as DatosMonstruo).velocidad ?? 30,
                  (f.datos as DatosMonstruo).velocidad_vuelo ?? 0,
                )),
        ),
        tipo: f.tipo ?? "",
        efectos,
        aliado: (!f.personaje_id && efectos.aliado) || null,
        reaccion: f.reaccion,
      };
      const m = (f.datos ?? {}) as DatosMonstruo;
      return [
        f.id,
        f.personaje_id
          ? {
              ...enGrilla,
              id: f.id,
              nombre: f.nombre,
              personajeId: f.personaje_id,
              ca: caDeHoy(f.p_ca, efectos, {
                modDes: modificador(f.p_des),
                puesto: f.puesto,
                magia: f.p_magia_ca,
              }),
              quien: {
                clase: f.clase,
                subclase: f.subclase,
                nivel: f.nivel,
                otras_clases: f.otras_clases,
                rasgos: f.rasgos ?? [],
              },
              pv: f.p_pv,
              pvMax: f.p_pv_max,
              estado: f.p_estado,
              ataque: null,
              vd: 0,
              tamanio: tamanioDeRaza(f.raza ?? ""),
              mediano: esMediano(f.raza ?? ""),
              stats: null,
              agotamiento: f.agotamiento,
              datos: null,
              oscuridad: visionDeRaza(f.raza ?? ""),
              fuente: esFuenteDeLuz(f.efectos?.luz) ? f.efectos.luz : null,
              nado: f.efectos?.forma?.nado ?? 0,
              jineteExperto: tieneRasgo({ rasgos: f.rasgos }, /combatiente montado|mounted combatant/),
            }
          : {
              ...enGrilla,
              id: f.id,
              nombre: f.nombre,
              personajeId: null,
              quien: null,
              ca: f.ca + conjuros.ca,
              pv: f.pv_actual,
              pvMax: f.pv_max,
              estado: f.pv_actual > 0 ? "consciente" : "caido",
              ataque: m.ataque,
              vd: Number(f.vd),
              tamanio: m.tamanio ?? "mediano",
              stats: { fue: m.fue ?? 0, des: m.des ?? 0, percepcion: m.percepcion ?? m.sab ?? 0 },
              agotamiento: 0,
              datos: m,
              oscuridad: m.vision_oscuridad ?? 0,
              fuente: f.luz,
              nado: m.velocidad_nado ?? 0,
              jineteExperto: false,
            },
      ];
    }),
  );
  const base = (c.mapa as Mapa | null) ?? mapaLlano();
  const sinConcentrarse = (x: Expira) =>
    x.tipo === "zona" &&
    x.concentracion &&
    filas.some((f) => f.id === x.de && f.personaje_id && f.concentracion !== x.conjuro);
  const co: Combate = {
    id: c.id,
    ronda: c.ronda,
    indice: c.turno_idx,
    orden: c.orden,
    modo: c.modo_muerte,
    participantes,
    mapa: base,
    base,
    paraVer: { comun: base, diablo: base },
    tapadas: { comun: [], diablo: [] },
    explorado: c.explorado,
    // El que soltó la concentración ya no tiene su nube.
    expiran: (c.expiran as Expira[]).filter((x) => !sinConcentrarse(x)),
    luz: c.luz,
    agua: c.agua,
    faltanIniciativa: filas.some((f) => f.iniciativa === null)
      ? filas.filter((f) => f.iniciativa === null && f.p_estado !== "muerto").map((f) => f.nombre)
      : null,
  };
  aplicarZonas(co);
  return co;
}

/** El combate en curso, bloqueado y con su orden; null si no hay. Mientras falte iniciativa nadie hace nada. */
export async function combateActivo(c: Contexto) {
  const co = await cargar(c.tx, c.campaniaId, true);
  if (co?.faltanIniciativa?.length)
    throw new ErrorHerramienta(
      `Todavía no empezó la pelea: falta que tiren iniciativa ${co.faltanIniciativa.join(", ")}. Ya les apareció el botón: esperalos.`,
    );
  // El que faltaba murió: se empieza con los que están.
  if (co?.faltanIniciativa) await ordenarCombate(c, co);
  return co;
}

/** Ya tiraron todos: arma el orden y deja el turno en el primero. */
async function ordenarCombate(c: Contexto, co: Combate) {
  await c.tx`update participante set iniciativa = 0 where combate_id = ${co.id} and iniciativa is null`;
  const filas = await c.tx<
    { id: string; total: number; bono: number }[]
  >`select pa.id, pa.iniciativa as total,
      coalesce(floor((p.des - 10) / 2.0), (m.datos->>'iniciativa')::int)::int as bono
    from participante pa left join personaje p on p.id = pa.personaje_id left join monstruo m on m.id = pa.monstruo_id
    where pa.combate_id = ${co.id} and pa.id = any(${co.orden}::uuid[])`;
  const orden = ordenarIniciativa(filas, c.rng);
  Object.assign(co, {
    orden: trasSuDueno(
      co,
      orden.map((f) => f.id),
    ),
    indice: 0,
    faltanIniciativa: null,
    recienOrdenado: true,
  });
  await c.tx`update combate set orden = ${co.orden}::uuid[], turno_idx = 0, version = version + 1, updated_at = now()
    where id = ${co.id}`;
}

/**
 * Ya tiraron todos: arma el orden y, si le toca a un personaje, empieza su turno. Los que no juega nadie (un enemigo,
 * un caído estable) quedan para pasar_turno, así el DM los narra.
 */
export async function empezarPelea(c: Contexto, co: Combate) {
  await ordenarCombate(c, co);
  // Implacable (Maestro de batalla 15): si empieza sin dados de superioridad, recupera uno.
  for (const x of co.participantes.values())
    if (x.quien && tieneSubclase(x.quien, "guerrero", "Maestro de batalla", 15)) {
      const max = superioridad(x.quien)!.cuantos;
      await c.tx`update personaje set recursos = recursos || jsonb_build_object('superioridad', ${max - 1}::int)
        where id = ${x.personajeId} and (recursos->>'superioridad')::int >= ${max}`;
    }
  const primero = turnoActual(co);
  if (
    primero.personajeId &&
    !pierdeElTurno(primero) &&
    !estaEstable(vidaDe(await personaje(c, primero.nombre)))
  )
    await hastaUnJugador(c, co, false);
  return {
    orden: co.orden.map((id) => co.participantes.get(id)!.nombre),
    primero: primero.nombre,
    sorprendidos: [...co.participantes.values()].filter((x) => x.efectos.sorprendido).map((x) => x.nombre),
  };
}

/** Lo tomaron por sorpresa y no tiene cómo zafar: su primer turno pasa de largo. */
const pierdeElTurno = (p: Participante) => !!p.efectos.sorprendido && !seSacudeLaSorpresa(p);

/** El jugador tira su iniciativa; con la última empieza la pelea. null si todavía falta alguien. */
export async function tirarSuIniciativa(c: Contexto, personajeId: string, total: number) {
  const co = await cargar(c.tx, c.campaniaId, true);
  const yo = co && [...co.participantes.values()].find((x) => x.personajeId === personajeId);
  if (!co?.faltanIniciativa || !yo) throw new ErrorHerramienta("esa pelea ya no espera tu iniciativa.");
  await c.tx`update participante set iniciativa = ${total} where id = ${yo.id}`;
  if (co.faltanIniciativa.some((n) => n !== yo.nombre)) return null;
  return empezarPelea(c, co);
}

export async function guardarExpiran(c: Contexto, co: Combate) {
  await c.tx`update combate set expiran = ${c.tx.json(co.expiran as never)} where id = ${co.id}`;
}

/** Lo que avanza por turno: bajo el agua, lo que nada o la mitad de lo que camina. */
const velocidadDe = (co: Combate, p: Participante) =>
  co.agua ? p.nado || Math.floor(p.velocidad / 2) : p.velocidad;

/**
 * Su velocidad en este turno: 0 si algo lo frena (agarrado, restringido, incapacitado); una vez más por cada
 * carrera (la acción y una adicional); la mitad si arrastra a alguien que agarró.
 */
function velocidadDelTurno(co: Combate, p: Participante) {
  if (sinVelocidad(condicionesDe(p))) return 0;
  const carrera = p.efectos.carrera?.turno === claveTurno(co) ? p.efectos.carrera : null;
  const v =
    velocidadConAgotamiento(velocidadDe(co, p), p.efectos.montura?.montado ? 0 : p.agotamiento) *
    (1 + (carrera?.accion ? 1 : 0) + (carrera?.adicional ? 1 : 0));
  return arrastra(co, p) ? Math.floor(v / 2) : v;
}

/** Lo que le queda para moverse en este turno (pararse, si está derribado, se paga primero). */
export const restantes = (co: Combate, p: Participante) =>
  Math.max(0, velocidadDelTurno(co, p) - p.movido - costoDeLevantarse(p));

/**
 * Pegar con un arma bajo el agua: sin saber nadar, desventaja salvo con las que sirven ahí (daga, lanza, tridente…);
 * a distancia, desventaja siempre salvo ballestas y las que se arrojan como la jabalina.
 */
export function modoEnElAgua(co: Combate, a: Participante, arma: string, aDistancia: boolean): Modo {
  if (!co.agua || (!aDistancia && a.nado > 0)) return "normal";
  return pegaBienEnElAgua(reconocerArma(arma)?.nombre ?? null, aDistancia) ? "normal" : "desventaja";
}

/** Si arrastra a alguien que agarró (salvo que sea dos tamaños más chico). */
const arrastra = (co: Combate, p: Participante) =>
  co.expiran.some((x) => {
    const t = x.tipo === "agarre" && x.de === p.id ? co.participantes.get(x.quien) : undefined;
    return !!t && indiceTamanio(t.tamanio) > indiceTamanio(p.tamanio) - 2;
  });

/** Le guarda las condiciones (a un personaje en su ficha; a un enemigo, en el combate). */
export async function guardarCondiciones(c: Contexto, p: Participante, condiciones: string[]) {
  p.condiciones = condiciones;
  if (p.personajeId)
    await c.tx`update personaje set condiciones = ${condiciones} where id = ${p.personajeId}`;
  else await c.tx`update participante set condiciones = ${condiciones} where id = ${p.id}`;
}

/** Puede usar su reacción ahora: en pie, sin incapacitar, sin haberla usado en la ronda y sin estar huyendo. */
export const puedeReaccionar = (co: Combate, o: Participante) =>
  enPie(o) &&
  !o.reaccion &&
  !o.efectos.sorprendido &&
  !!o.pos &&
  puedeActuar(condicionesDe(o)) &&
  !co.expiran.some((x) => x.tipo === "expulsado" && x.quien === o.id);

/** De quién es el turno. */
export const turnoActual = (co: Combate) => co.participantes.get(co.orden[co.indice]!)!;

/**
 * En combate, cada uno hace lo suyo en su turno. Fuera de él solo vale lo que se hace con la reacción (`reaccion`)
 * o la acción que dejó preparada, y las dos gastan la reacción de la ronda. Devuelve si la usó.
 */
export async function verTurno(
  c: Contexto,
  pj: Record<string, unknown>,
  que: string,
  reaccion = false,
): Promise<boolean> {
  const co = await combateActivo(c);
  const yo = co && [...co.participantes.values()].find((x) => x.personajeId === pj.id);
  if (!co || !yo) return false;
  if (!enPie(yo) || !puedeActuar(condicionesDe(yo)))
    throw new ErrorHerramienta(
      `${yo.nombre} no puede ${que}: está ${yo.condiciones.join(", ") || yo.estado}.`,
    );
  if (reaccion) {
    await gastarReaccion(c, yo);
    return true;
  }
  const turno = turnoActual(co);
  if (yo.efectos.sorprendido && turno.id === yo.id && que !== "usar furia") throw sorprendido(yo);
  if (turno.id === yo.id) return false;
  const ef = { ...efectosDe(pj) };
  if (!ef.preparada)
    throw new ErrorHerramienta(
      `Es el turno de ${turno.nombre}: ${pj.nombre} no puede ${que} hasta el suyo. Decíselo y seguí con ${turno.nombre}.`,
    );
  await gastarReaccion(c, yo);
  delete ef.preparada;
  await guardarEfectos(c, pj.id as string, ef);
  pj.efectos = ef;
  return true;
}

const sorprendido = (p: Participante) =>
  new ErrorHerramienta(
    seSacudeLaSorpresa(p)
      ? `A ${p.nombre} lo tomaron por sorpresa: solo actúa si primero entra en furia (usar_rasgo furia); si no, pasar_turno.`
      : `A ${p.nombre} lo tomaron por sorpresa: pierde este turno y no reacciona. Contalo y usá pasar_turno.`,
  );

/** Gasta su reacción de la ronda. */
export async function gastarReaccion(c: Contexto, o: Participante) {
  if (!puedeActuar(condicionesDe(o)))
    throw new ErrorHerramienta(`${o.nombre} no puede reaccionar: está ${o.condiciones.join(", ")}.`);
  if (o.efectos.sorprendido) throw sorprendido(o);
  if (o.reaccion) throw new ErrorHerramienta(`${o.nombre} ya usó su reacción en esta ronda.`);
  o.reaccion = true;
  await c.tx`update participante set reaccion = true where id = ${o.id}`;
}

/**
 * La cobertura del objetivo contra ese atacante: la del mapa (paredes y criaturas en medio) o la que dice el DM
 * (una mesa, una carreta), la mayor. La total no deja atacar.
 */
export function coberturaDe(
  co: Combate,
  a: Participante,
  o: Participante,
  pedida: keyof typeof COBERTURA | "total" = "ninguna",
) {
  if (pedida === "total")
    throw new ErrorHerramienta(`${o.nombre} tiene cobertura total: no se lo puede atacar directamente.`);
  const enMedio = [...co.participantes.values()]
    .filter((x) => x !== a && x !== o && x.pos && x.estado !== "muerto" && x.estado !== "caido")
    .map((x) => x.pos!);
  const delMapa =
    a.pos && o.pos
      ? cuchillasEnMedio(co, a, o)
        ? COBERTURA.tres_cuartos
        : cobertura(co.mapa, a.pos, o.pos, enMedio)
      : 0;
  return Math.max(delMapa, COBERTURA[pedida]);
}

/**
 * El arma con la que reacciona un personaje (un ataque de oportunidad): la bestia en forma salvaje, si no el
 * primer ataque de cerca de su hoja ("Espada larga: +5, 1d8+3 cortante") y, sin ninguno, un golpe desarmado.
 */
function armaDe(pj: Record<string, unknown>): { bono: number; danio: string; tipo: string; con?: string } {
  const forma = efectosDe(pj).forma;
  if (forma) return forma.ataque;
  const suyos = ataquesConLoQueSabe((pj.ataques as string[] | null) ?? [], {
    ...quienDe(pj),
    raza: pj.raza as string,
    rasgos: (pj.rasgos as string[] | null) ?? [],
  });
  for (const linea of suyos) {
    const m = /([+-]\d+)\s*,\s*(\d+d\d+(?:\s*[+-]\s*\d+)?)\s*([a-záéíóúñ]+)?/i.exec(linea);
    const con = leerLineaDeAtaque(linea)?.nombre;
    // Con un arco no se hacen ataques de oportunidad.
    if (!m || reconocerArma(con ?? linea)?.largo) continue;
    const tipo = (TIPOS_DANIO as readonly string[]).find((t) => normalizar(t) === normalizar(m[3] ?? ""));
    return {
      bono: Number(m[1]),
      danio: m[2]!.replace(/\s/g, ""),
      tipo: tipo ?? "contundente",
      ...(con && { con }),
    };
  }
  const monje = enClase(pj as never, "monje").nivel;
  const mod = monje
    ? Math.max(modificador(pj.fue as number), modificador(pj.des as number))
    : modificador(pj.fue as number);
  const signo = mod < 0 ? `${mod}` : `+${mod}`;
  return {
    bono: bonoCompetencia(pj.nivel as number) + mod,
    danio: monje ? `1d${dadoArtesMarciales(monje)}${signo}` : `1${signo}`,
    tipo: "contundente",
  };
}

export async function activo(c: Contexto): Promise<Combate> {
  const co = await combateActivo(c);
  if (!co) throw new ErrorHerramienta("No hay ningún combate en curso. Empezalo con iniciar_combate.");
  return co;
}

export function buscar(co: Combate, nombre: string): Participante {
  const n = normalizar(nombre);
  const p = [...co.participantes.values()].find((x) => normalizar(x.nombre) === n);
  if (!p) {
    const nombres = [...co.participantes.values()].map((x) => x.nombre).join(", ");
    throw new ErrorHerramienta(`No hay nadie llamado "${nombre}" en el combate. Están: ${nombres}.`);
  }
  return p;
}

/** Las casillas que bloquean a `quien`: las de todos los demás que siguen en pie o tirados (los muertos no). */
export const ocupadas = (co: Combate, quien: Participante) =>
  [...co.participantes.values()]
    .filter((p) => p.id !== quien.id && p.pos && p.estado !== "muerto" && p.estado !== "caido")
    .map((p) => p.pos!);

/** Por dónde puede pasar `quien` entre los demás: no por un enemigo en pie, salvo dos tamaños de diferencia. */
export function genteDe(co: Combate, quien: Participante): Gente {
  // El que vuela pasa por encima. shortcut: la altura no se sigue, así que de cerca igual le pegan.
  const vuela = !!quien.datos?.velocidad_vuelo;
  const cierra = (p: Participante) => {
    const mas = indiceTamanio(p.tamanio) - indiceTamanio(quien.tamanio);
    return (
      esEnemigo(p) !== esEnemigo(quien) &&
      enPie(p) &&
      !vuela &&
      // El mediano se escurre entre las piernas de cualquiera más grande.
      !(quien.mediano && mas >= 1) &&
      Math.abs(mas) < 2
    );
  };
  const otros = [...co.participantes.values()].filter(
    (p) => p.id !== quien.id && p.pos && p.estado !== "muerto" && p.estado !== "caido",
  );
  const { lentas, trabadas } = frenosDe(co, quien);
  return {
    cerradas: otros.filter(cierra).map((p) => p.pos!),
    lentas: [...otros.filter((p) => !cierra(p)).map((p) => p.pos!), ...lentas],
    trabadas,
  };
}

/** Suma al mapa explorado lo que ven ahora los personajes que siguen en pie. */
async function explorarMapa(c: Contexto, co: Combate) {
  const explorado = explorar(co.explorado, vistaDelGrupo(co));
  if (explorado === co.explorado) return;
  await c.tx`update combate set explorado = ${explorado} where id = ${co.id}`;
  co.explorado = explorado;
}

/** Lo mueve a `hasta` gastando `costo` pies de su turno (en la base y en memoria). */
export async function moverA(c: Contexto, co: Combate, p: Participante, hasta: Casilla, costo: number) {
  const huella = p.pos ? [...p.huella, ...camino(co.mapa, p.pos, hasta, genteDe(co, p))] : p.huella;
  await c.tx`update participante set pos_x = ${hasta.x}, pos_y = ${hasta.y}, movido = movido + ${costo},
    huella = ${c.tx.json(huella as never)}, version = version + 1, updated_at = now() where id = ${p.id}`;
  Object.assign(p, { pos: hasta, movido: p.movido + costo, huella });
  if (!esEnemigo(p)) await explorarMapa(c, co);
}

/**
 * Camina hasta `hasta` por el camino más corto (la casilla ya validada). Al irse del alcance de alguien del otro
 * bando que tiene su reacción, ese le hace un ataque de oportunidad (salvo que se haya destrabado, o que esté
 * escondido de los monstruos): un monstruo lo tira en el acto; un personaje lo tira desde su panel. Si cae, se
 * queda donde lo golpearon. Al que tiene agarrado lo arrastra. Si entra en un conjuro del mapa, le hace lo suyo (y si
 * lo atrapa, no sigue). Devuelve lo que le pasó en el camino.
 */
export async function caminar(c: Contexto, co: Combate, p: Participante, hasta: Casilla) {
  const gente = genteDe(co, p);
  const pasos = [...camino(co.mapa, p.pos!, hasta, gente), hasta];
  const pies = recorrido(co.mapa, p.pos!, gente);
  // Hasta dónde llega cada uno que puede reaccionar: un personaje con una alabarda o un gigante, 10 pies o más.
  const llegan = new Map<string, number>();
  for (const o of co.participantes.values())
    if (!o.personajeId) llegan.set(o.id, alcanceDe(o));
    else if (esEnemigo(p) && puedeReaccionar(co, o))
      llegan.set(o.id, reconocerArma(armaDe(await personaje(c, o.nombre)).con ?? "")?.alcance ?? 5);
  const llega = (o: Participante) => llegan.get(o.id) ?? ALCANCE_CUERPO_A_CUERPO;
  const ancho = tamanio(co.mapa).ancho;
  const costo = (x: Casilla) => pies[x.y * ancho + x.x]!;
  const reacciones: unknown[] = [];
  const libre = p.efectos.destrabado === claveTurno(co);
  let gastado = 0;
  for (let i = 0; i < pasos.length - 1; i++) {
    const aca = pasos[i]!;
    const prox = pasos[i + 1]!;
    const provocan = [...co.participantes.values()].filter(
      (o) =>
        !libre &&
        esEnemigo(o) !== esEnemigo(p) &&
        puedeReaccionar(co, o) &&
        !esFamiliar(o) &&
        !(esEnemigo(o) && p.efectos.escondido) &&
        // Ágil: aquel al que atacó de cerca en este turno no lo ataca al irse.
        !(p.efectos.agil?.turno === claveTurno(co) && p.efectos.agil.de.includes(o.id)) &&
        ve(co, o, aca) &&
        distanciaPies(o.pos!, aca) <= llega(o) &&
        distanciaPies(o.pos!, prox) > llega(o),
    );
    const llegar = async (a: Casilla) => {
      await moverA(c, co, p, a, costo(a) - gastado);
      gastado = costo(a);
    };
    if (provocan.length) {
      if (i > 0 && gastado < costo(aca)) await llegar(aca);
      for (const o of provocan) if (enPie(p)) reacciones.push(await ataqueDeOportunidad(c, co, o, p, aca));
      if (!enPie(p)) return { pies: gastado, reacciones };
    }
    const pisa = alPisar(co, p, aca, prox);
    if (!pisa.length) continue;
    await llegar(prox);
    const { textos, frena } = await pisar(c, co, p, pisa);
    if (textos.length) reacciones.push({ zona: textos.join(". ") });
    if (frena) return { pies: gastado, reacciones };
  }
  if (p.pos!.x !== hasta.x || p.pos!.y !== hasta.y) await moverA(c, co, p, hasta, costo(hasta) - gastado);
  // Arrastra a los que tiene agarrados: quedan en la casilla por la que pasó antes de llegar.
  for (const x of co.expiran) {
    if (x.tipo !== "agarre" || x.de !== p.id) continue;
    const t = co.participantes.get(x.quien);
    const atras = pasos.length > 1 ? pasos[pasos.length - 2]! : null;
    if (!t?.pos || distanciaPies(t.pos, hasta) <= ALCANCE_CUERPO_A_CUERPO || !atras) continue;
    if (!ocupadas(co, t).some((o) => o.x === atras.x && o.y === atras.y)) await moverA(c, co, t, atras, 0);
  }
  await revisarAgarres(c, co);
  return { pies: costo(hasta), reacciones };
}

/** `o` usa su reacción para pegarle a `objetivo`, que se le escapa. */
async function ataqueDeOportunidad(
  c: Contexto,
  co: Combate,
  o: Participante,
  objetivo: Participante,
  desde: Casilla,
) {
  if (!o.personajeId) {
    await gastarReaccion(c, o);
    // Escapar de la horda, o el Tótem del Águila en furia: con desventaja.
    const q = objetivo.quien;
    const esquivo =
      !!q &&
      (eligio(q, "Tácticas defensivas", "Escapar de la horda") ||
        (!!objetivo.efectos.furia && eligio(q, "Tótem", "Águila")));
    const r = await golpear(
      c,
      co,
      o,
      objetivo,
      ataqueDeReaccion(o, distanciaPies(o.pos!, objetivo.pos!)),
      esquivo ? "desventaja" : "normal",
    );
    return { ataque_de_oportunidad: true, ...r };
  }
  const pj = await personaje(c, o.nombre);
  await gastarReaccion(c, o);
  const arma = armaDe(pj);
  const pedido = await pedidoDeAtaque(c, co, o, objetivo, {
    ...arma,
    modo: modoEnElAgua(co, o, arma.con ?? "", false),
    cuerpoACuerpo: true,
    cobertura: coberturaDe(co, o, objetivo),
    // Centinela: si le pega, no se va de ahí.
    ...(tieneDote(o.quien ?? {}, "Centinela") && { frena: desde }),
  });
  // Si tenía otra tirada sin hacer, esta espera su lugar.
  await pedirTirada(c, pj.id, pedido.tipo === "ataque" ? { ...pedido, espera: true } : pedido);
  return {
    ataque_de_oportunidad: o.nombre,
    contra: objetivo.nombre,
    tirada: textoPedido(pedido),
    nota: "Lo tira el jugador desde su panel: pedíselo.",
  };
}

/**
 * El ataque que tira un personaje desde su panel. Suma lo que aplica el sistema: la furia al daño cuerpo a cuerpo,
 * el arma sagrada al ataque, el ataque temerario, la ventaja de estar escondido (y deja de estarlo) y la
 * cobertura del objetivo.
 */
async function pedidoDeAtaque(
  c: Contexto,
  co: Combate,
  atacante: Participante,
  objetivo: Participante,
  a: {
    bono: number;
    danio: string;
    tipo: string;
    modo: Modo;
    cuerpoACuerpo: boolean;
    cobertura: number;
    seguro?: boolean;
    temerario?: boolean;
    con?: string;
    golpe?: Golpe;
    frena?: Casilla;
    municion?: boolean;
    conjuro?: boolean;
    magica?: boolean;
    /** Pega su compañero animal, desde ahí. */
    desde?: Participante;
  },
): Promise<Pedido> {
  const pj = await personaje(c, atacante.nombre);
  const ef = { ...efectosDe(pj) };
  if (a.temerario) {
    if (enClase(pj as never, "barbaro").nivel < 2 || !a.cuerpoACuerpo)
      throw new ErrorHerramienta("El ataque temerario es del bárbaro de nivel 2 o más, y cuerpo a cuerpo.");
    ef.temerario = true;
  }
  // Pelear con una armadura o un escudo que no sabe usar: desventaja.
  const estorba = !ef.forma && !!puestoAjeno(pj as never, pj.puesto);
  // Un arma pesada les queda grande a medianos y gnomos.
  const grandota = !ef.forma && atacante.tamanio === "pequeno" && !!reconocerArma(a.con ?? "")?.pesada;
  // Combatiente montado: ventaja de cerca contra quien va a pie y es más chico que su montura.
  const m = ef.montura;
  const desdeArriba =
    !!m?.montado &&
    a.cuerpoACuerpo &&
    atacante.jineteExperto &&
    indiceTamanio(objetivo.tamanio) < indiceTamanio(m.tamanio);
  const modo = modoContra(
    co,
    a.desde ?? atacante,
    objetivo,
    combinarModos(
      a.modo,
      a.temerario ? "ventaja" : "normal",
      estorba || grandota ? "desventaja" : "normal",
      desdeArriba ? "ventaja" : "normal",
    ),
  );
  // Atacar delata al que estaba escondido (la ventaja ya la contó modoContra). Acechador: a distancia, recién si pega.
  if (!(tieneDote(pj as never, "Acechador") && !a.cuerpoACuerpo)) delete ef.escondido;
  if (tieneDote(pj as never, "Ágil") && a.cuerpoACuerpo && !a.frena) {
    const antes = ef.agil?.turno === claveTurno(co) ? ef.agil.de : [];
    ef.agil = { turno: claveTurno(co), de: [...new Set([...antes, objetivo.id])] };
  }
  await dejarDeSerInvisible(c, co, atacante);
  if (ef.contra?.some((x) => x.quien === objetivo.id && x.una_vez))
    ef.contra = ef.contra.filter((x) => !(x.quien === objetivo.id && x.una_vez));
  // El Golpe de distracción sirvió a este ataque.
  if (objetivo.efectos.distraido && objetivo.efectos.distraido !== atacante.id) {
    const suyos = { ...objetivo.efectos };
    delete suyos.distraido;
    await guardarEfectosDe(c, objetivo, suyos);
  }
  if (JSON.stringify(ef) !== JSON.stringify(efectosDe(pj))) {
    await guardarEfectos(c, pj.id, ef);
    atacante.efectos = ef;
  }
  // Arma mágica y Favor divino, que tiene encima.
  const magia = sumaDeConjuros(ef);
  const conArma = a.conjuro ? 0 : magia.arma;
  const comun = {
    objetivoId: objetivo.id,
    objetivo: objetivo.nombre,
    ...(a.con && { con: a.con }),
    ...(a.golpe && { golpe: a.golpe }),
    danio: [
      a.danio,
      ...(ef.furia && a.cuerpoACuerpo ? [bonoFuria(enClase(pj as never, "barbaro").nivel)] : []),
      ...(conArma ? [conArma] : []),
      ...(a.conjuro ? [] : magia.danio),
    ].join("+"),
    tipoDanio: a.tipo,
  };
  return a.seguro
    ? { tipo: "danio", ...comun, critico: false }
    : {
        tipo: "ataque",
        ...comun,
        bono: a.bono + (ef.arma_sagrada?.bono ?? 0) + conArma,
        extras: extrasDelAtaque(pj, a),
        modo,
        cuerpoACuerpo: a.cuerpoACuerpo,
        criticoDesde: golpesDe(pj as never).criticoDesde,
        ...(a.cobertura && { cobertura: a.cobertura }),
        ...(a.frena && { frena: a.frena }),
        ...(a.desde?.pos &&
          objetivo.pos && { pegado: distanciaPies(a.desde.pos, objetivo.pos) <= ALCANCE_CUERPO_A_CUERPO }),
        ...(a.municion && { municion: true }),
        ...(!sinMagia(co, atacante) &&
          !sinMagia(co, objetivo) &&
          (a.magica || a.conjuro || conArma > 0 || ef.arma_sagrada || golpeaConMagia(pj, a.con)) && {
            magica: true,
          }),
      };
}

/** Sus puños (monje 6) o su forma de bestia (druida de la Luna 6) cuentan como mágicos. */
const golpeaConMagia = (pj: Record<string, unknown>, con = "") =>
  efectosDe(pj).forma
    ? tieneSubclase(pj as never, "druida", "Círculo de la Luna", 6)
    : /desarmado/i.test(con) && enClase(pj as never, "monje").nivel >= 6;

/** La invisibilidad que da un rasgo se va al atacar o lanzar un conjuro. */
export async function dejarDeSerInvisible(c: Contexto, co: Combate, p: Participante) {
  const x = co.expiran.find((y) => y.tipo === "condicion" && y.quien === p.id && y.alAtacar);
  if (x?.tipo !== "condicion") return;
  co.expiran = co.expiran.filter((y) => y !== x);
  await guardarExpiran(c, co);
  await guardarCondiciones(
    c,
    p,
    p.condiciones.filter((k) => k !== x.condicion),
  );
}

/** Lo aleja hasta `pies` en línea recta de `desde`, mientras haya lugar. Devuelve cuánto. */
export async function alejar(c: Contexto, co: Combate, o: Participante, desde: Casilla | null, pies: number) {
  if (!o.pos || !desde) return 0;
  const paso = { x: Math.sign(o.pos.x - desde.x), y: Math.sign(o.pos.y - desde.y) };
  const { ancho, alto } = tamanio(co.mapa);
  let hasta = o.pos;
  let movio = 0;
  while (movio + 5 <= pies) {
    const prox = { x: hasta.x + paso.x, y: hasta.y + paso.y };
    const libre =
      prox.x >= 0 &&
      prox.y >= 0 &&
      prox.x < ancho &&
      prox.y < alto &&
      !esPared(co.mapa, prox) &&
      !ocupadas(co, o).some((x) => x.x === prox.x && x.y === prox.y);
    if (!libre) break;
    hasta = prox;
    movio += 5;
  }
  if (movio) {
    const pisa = alPisar(co, o, o.pos, hasta);
    await moverA(c, co, o, hasta, 0);
    await pisar(c, co, o, pisa);
  }
  return movio;
}

/**
 * Si alguien ayudó a este personaje: contra ese objetivo (o, con `contraId` null, en su próxima prueba) tiene
 * ventaja. La gasta y devuelve si la había. Fuera de combate no hay ayudas guardadas.
 */
export async function usarAyuda(c: Contexto, personajeId: string, contraId: string | null) {
  const co = await cargar(c.tx, c.campaniaId, true);
  const yo = co && [...co.participantes.values()].find((x) => x.personajeId === personajeId);
  const x = yo && co.expiran.find((y) => y.tipo === "ayuda" && y.quien === yo.id && y.contra === contraId);
  if (!co || !x) return false;
  co.expiran = co.expiran.filter((y) => y !== x);
  await guardarExpiran(c, co);
  return true;
}

/** Suelta los agarres que ya no valen: el que agarra cayó o quedó incapacitado, o se separaron. */
export async function revisarAgarres(c: Contexto, co: Combate) {
  const sueltan = co.expiran.filter((x): x is Extract<Expira, { tipo: "agarre" }> => {
    if (x.tipo !== "agarre") return false;
    const g = co.participantes.get(x.de);
    const t = co.participantes.get(x.quien);
    return (
      !g?.pos ||
      !t?.pos ||
      !enPie(g) ||
      !enPie(t) ||
      !puedeActuar(condicionesDe(g)) ||
      distanciaPies(g.pos, t.pos) > (g.personajeId ? ALCANCE_CUERPO_A_CUERPO : alcanceDe(g))
    );
  });
  if (!sueltan.length) return [];
  co.expiran = co.expiran.filter((x) => !sueltan.includes(x as never));
  for (const x of sueltan) {
    const t = co.participantes.get(x.quien);
    if (t && !co.expiran.some((y) => y.tipo === "agarre" && y.quien === t.id))
      await guardarCondiciones(
        c,
        t,
        t.condiciones.filter((k) => k !== "agarrado"),
      );
  }
  await guardarExpiran(c, co);
  return sueltan.map((x) => co.participantes.get(x.quien)?.nombre);
}

/** Si el objetivo queda fuera del alcance del ataque, el error dice a cuánto está, para que el DM lo acerque. */
function verAlcance(co: Combate, atacante: Participante, objetivo: Participante, alcance: number) {
  if (!atacante.pos || !objetivo.pos) return;
  if (!lineaDeVision(co.mapa, atacante.pos, objetivo.pos))
    throw new ErrorHerramienta(
      `${atacante.nombre} no ve a ${objetivo.nombre}: hay ${OBSTACULO[co.mapa.tipo]} en medio. Que se mueva para tenerlo a la vista.`,
    );
  const d = distanciaPies(atacante.pos, objetivo.pos);
  if (d > alcance)
    throw new ErrorHerramienta(
      `${objetivo.nombre} está a ${d} pies de ${atacante.nombre} (en ${nombreCasilla(objetivo.pos)}) y ese ataque llega a ${alcance}. ` +
        `Si es su turno, acercalo con mover; si ataca a distancia, pasá alcance_pies.`,
    );
}

/** Tira el ataque, aplica el daño y deja al objetivo actualizado (en la base y en memoria). */
export async function resolver(
  c: Contexto,
  co: Combate,
  atacante: string,
  objetivo: Participante,
  a: {
    bono: number;
    danio: string;
    tipo: string;
    modo?: "normal" | "ventaja" | "desventaja";
    seguro?: boolean;
    /** Lo que suma la cobertura a la CA del objetivo. */
    cobertura?: number;
    /** Está a 5 pies: contra un inconsciente o paralizado, todo impacto es crítico. */
    pegado?: boolean;
    /** Le tiró algo (sin el dato, si no está pegado). */
    aDistancia?: boolean;
    /** El golpe trae más daño, de otro tipo. */
    mas?: { danio: string; tipo: string };
  },
) {
  // A quien va montado le pegan a él o a su animal (con la dote Combatiente montado, siempre a él).
  // shortcut: el enemigo elige al azar, y lo que afecta al jinete (esquivar, derribado) vale para los dos.
  const yo = buscar(co, atacante);
  // Curvar la suerte, Perdición: lo que cambia sus tiradas de ataque.
  const suma = await sumaDelEnemigo(c, yo);
  // Defensa contra ataques múltiples: +4 contra quien ya le pegó en este turno.
  const yaLePego =
    !!objetivo.quien &&
    eligio(objetivo.quien, "Tácticas defensivas", "Defensa contra ataques múltiples") &&
    objetivo.efectos.golpe_recibido?.deId === yo.id &&
    objetivo.efectos.golpe_recibido.turno === claveTurno(co);
  const m = objetivo.efectos.montura;
  const montura = m?.montado && !a.seguro && !objetivo.jineteExperto && entero(c.rng, 1, 2) === 1 ? m : null;
  const ca = (montura ?? objetivo).ca + (a.cobertura ?? 0) + (yaLePego && !montura ? 4 : 0);
  const lejos = a.aDistancia ?? !(a.pegado ?? true);
  const r = a.seguro
    ? null
    : resolverAtaque({
        bonoAtaque: a.bono + suma.bono,
        ca,
        rng: suma.rng,
        modo: combinarModos(a.modo ?? "normal", montura?.esquiva ? "desventaja" : "normal"),
        criticoAutomatico: criticoAutomatico(condicionesDe(objetivo), a.pegado ?? true),
      });
  const impacta = r ? r.impacta : true;
  const critico = r?.critico ?? false;
  let danio = 0;
  let fase: string | null = null;
  const mas = impacta && a.mas ? tirarDanio(a.mas.danio, critico, c.rng).total : 0;
  if (montura) {
    if (impacta) danio = tirarDanio(a.danio, critico, c.rng).total + mas;
    return {
      atacante,
      objetivo: `${montura.nombre} de ${objetivo.nombre}`,
      ...(r && { dado: r.tirada.d20, total: r.tirada.total, ca }),
      impacta,
      critico,
      danio,
      tipo: a.tipo,
      ...(impacta && { montura: await golpearMontura(c, co, objetivo, danio, a.tipo) }),
    };
  }
  let puedeReaccionarA: string | null = null;
  let firme: string | null = null;
  // Mantenerse firme (cazador 15): el golpe de cerca que le erra va a otro enemigo pegado, con su reacción.
  if (
    r &&
    !impacta &&
    !lejos &&
    objetivo.quien &&
    eligio(objetivo.quien, "Defensa superior", "Mantenerse firme")
  ) {
    const otro = vecinoDe(co, yo);
    if (otro && puedeReaccionar(co, objetivo)) {
      await gastarReaccion(c, objetivo);
      const t = resolverAtaque({ bonoAtaque: a.bono, ca: otro.ca, rng: c.rng });
      const hecho = t.impacta
        ? await daniar(c, co, otro, tirarDanio(a.danio, t.critico, c.rng).total, a.tipo, t.critico)
        : null;
      firme = `${objetivo.nombre} se mantiene firme y el golpe va a ${otro.nombre}: ${hecho ? `${hecho.danio} de daño${enPie(otro) ? "" : ", cae"}` : "también falla"}`;
    }
  }
  if (impacta) {
    const antes = objetivo.personajeId && r ? await personaje(c, objetivo.nombre) : null;
    const podia = puedeReaccionar(co, objetivo);
    let bruto = tirarDanio(a.danio, critico, c.rng).total;
    // Experto en armadura pesada: las armas no mágicas le hacen 3 menos.
    if (
      antes &&
      tieneDote(antes as never, "Experto en armadura pesada") &&
      esPesada(antes.puesto) &&
      ["contundente", "perforante", "cortante"].includes(a.tipo)
    )
      bruto = Math.max(0, bruto - 3);
    ({ danio, fase } = await daniar(c, co, objetivo, bruto, a.tipo, critico, false, {
      mas: a.mas && { danio: mas, tipo: a.mas.tipo },
      // Entre criaturas: garras y colmillos no son armas mágicas.
      comun: !yo.personajeId,
    }));
    if (antes && r)
      puedeReaccionarA = await ofrecerReaccion(c, co, objetivo, yo, antes, podia, {
        turno: claveTurno(co),
        deId: yo.id,
        de: yo.nombre,
        d20: r.tirada.d20,
        modo: a.modo ?? "normal",
        natural: r.tirada.natural,
        total: r.tirada.total,
        ca,
        critico,
        danio,
        // Sin el crítico, la mitad de los dados y lo mismo de fijo.
        sinCritico: critico ? Math.floor((danio + Math.min(danio, parsear(a.danio).modificador)) / 2) : danio,
        tipo: a.tipo,
        lejos,
      });
  }
  return {
    atacante,
    objetivo: objetivo.nombre,
    ...(suma.nota && { suma: suma.nota }),
    ...(r && { dado: r.tirada.d20, total: r.tirada.total, ca }),
    ...(a.cobertura && { cobertura: `+${a.cobertura} a la CA` }),
    impacta,
    critico,
    danio,
    tipo: a.mas ? `${a.tipo} y ${a.mas.tipo}` : a.tipo,
    ...(mas > 0 && { extra: mas }),
    // Los números de los enemigos son para el DM; a los jugadores contáselo como "herido", "muy herido".
    pv_objetivo: `${objetivo.pv}/${objetivo.pvMax}`,
    estado_objetivo: esEnemigo(objetivo) ? pvAproximado(objetivo.pv, objetivo.pvMax) : objetivo.estado,
    ...(fase && { fase }),
    ...(firme && { mantenerse_firme: firme }),
    ...(puedeReaccionarA && { puede_reaccionar: puedeReaccionarA }),
  };
}

/** Si lleva puesta una armadura pesada. */
const esPesada = (puesto: Puesto | null) => {
  const x = puesto?.armadura ? armaduraEn(puesto.armadura) : null;
  return !!x && pesoArmadura(x) === "pesada";
};

/**
 * Lo que cambia la próxima tirada de un enemigo: el d4 de Perdición o Bendecir, lo que le hizo un rasgo (Curvar la
 * suerte, un Portento), que se gasta. `rng`: el azar con el que tira, ya con el dado fijo si lo tiene.
 */
export async function sumaDelEnemigo(c: Contexto, o: Participante) {
  let bono = 0;
  const notas: string[] = [];
  const sumar = (por: string, n: number) => {
    bono += n;
    notas.push(`${por} ${n < 0 ? n : `+${n}`}`);
  };
  for (const x of sumaDeConjuros(o.efectos).d4) sumar(x.por, x.signo * entero(c.rng, 1, 4));
  const { proxima, dado_fijo } = o.efectos;
  let rng = c.rng;
  if (proxima?.length || dado_fijo) {
    for (const x of proxima ?? []) sumar(x.por, (x.bono ?? 0) + (x.dados ? tirar(x.dados, c.rng).total : 0));
    if (dado_fijo) {
      rng = () => (dado_fijo - 0.5) / 20;
      notas.push(`Portento: sale ${dado_fijo}`);
    }
    const ef = { ...o.efectos };
    delete ef.proxima;
    delete ef.dado_fijo;
    await guardarEfectosDe(c, o, ef);
  }
  return { bono, nota: notas.join(", "), rng };
}

/**
 * Le pegan al animal de un jinete. Si cae, el jinete usa su reacción para bajar de pie; si no la tiene, queda
 * derribado. Devuelve cómo quedó, en palabras.
 */
export async function golpearMontura(
  c: Contexto,
  co: Combate,
  jinete: Participante,
  danio: number,
  tipo: string,
) {
  const montado = !!jinete.efectos.montura?.montado;
  const real = co.agua && tipo === "fuego" ? Math.floor(danio / 2) : danio;
  const r = await daniarMontura(c, jinete.personajeId!, jinete.efectos, real);
  jinete.efectos = r.efectos;
  if (r.pv > 0) return `${r.nombre}: PV ${r.pv}/${r.pvMax}`;
  if (!montado) return `${r.nombre} cae`;
  if (puedeReaccionar(co, jinete)) {
    await gastarReaccion(c, jinete);
    return `${r.nombre} cae y ${jinete.nombre} salta a tiempo: queda de pie (usó su reacción)`;
  }
  await guardarCondiciones(c, jinete, [...new Set([...jinete.condiciones, "derribado"])]);
  return `${r.nombre} cae y ${jinete.nombre} queda derribado`;
}

/**
 * Descuenta el daño al objetivo (en la base y en memoria), ajustado por sus resistencias, inmunidades y
 * vulnerabilidades. Devuelve el daño que recibió y, si es un jefe que llega a la mitad de su vida y pasa a la
 * fase 2, el aviso para narrarlo.
 */
export async function daniar(
  c: Contexto,
  co: Combate,
  objetivo: Participante,
  bruto: number,
  tipo: string,
  critico: boolean,
  /** Adepto elemental: ese conjuro no hace caso de la resistencia. */
  ignoraResistencia = false,
  /** Más daño del mismo golpe, de otro tipo; y si es de un arma que no es mágica. */
  x: { mas?: { danio: number; tipo: string }; comun?: boolean } = {},
): Promise<{ danio: number; fase: string | null }> {
  // En un Silencio no hay trueno.
  if (tipo === "trueno" && enSilencio(co, objetivo)) bruto = 0;
  // Bajo el agua todos resisten el fuego.
  const enElAgua = co.agua && tipo === "fuego";
  if (objetivo.personajeId) {
    const p = await personaje(c, objetivo.nombre);
    const r = await daniarPersonaje(c, p, bruto, tipo, critico, enElAgua ? ["fuego"] : [], x.mas);
    Object.assign(objetivo, {
      pv: r.vida.pv,
      estado: r.vida.estado,
      efectos: r.efectos,
      condiciones: r.condiciones,
    });
    return {
      danio: r.danio,
      fase: r.volvio && `${objetivo.nombre} pierde la forma de ${r.volvio} y vuelve a la suya`,
    };
  }
  const defensas = defensasDe(objetivo.datos ?? {});
  if (enElAgua) defensas.resistencias = [...(defensas.resistencias ?? []), "fuego"];
  if (x.comun && objetivo.datos?.resiste_armas)
    defensas.resistencias = [...(defensas.resistencias ?? []), ...FISICO];
  if (ignoraResistencia) defensas.resistencias = [];
  const recibe = (n: number, t: string) =>
    esTipoDanio(t) ? ajustarDanio(n, t, { ...defensas, condiciones: condicionesDe(objetivo) }) : n;
  const danio = recibe(bruto, tipo) + (x.mas ? recibe(x.mas.danio, x.mas.tipo) : 0);
  // Al que un conjuro durmió, un golpe lo despierta (queda en el piso).
  if (danio > 0 && objetivo.condiciones.includes("inconsciente"))
    await guardarCondiciones(c, objetivo, [
      ...new Set([...objetivo.condiciones.filter((x) => x !== "inconsciente"), "derribado"]),
    ]);
  // El hechizo que se rompe al lastimarlo.
  const rotas = co.expiran.filter((x) => x.tipo === "salvacion" && x.quien === objetivo.id && x.alDanio);
  if (danio > 0 && rotas.length) {
    co.expiran = co.expiran.filter((x) => !rotas.includes(x));
    const fuera = rotas.map((x) => (x.tipo === "salvacion" ? x.condicion : ""));
    await guardarCondiciones(
      c,
      objetivo,
      objetivo.condiciones.filter((x) => !fuera.includes(x)),
    );
    await guardarExpiran(c, co);
  }
  // Un expulsado deja de huir si lo lastiman.
  if (danio > 0 && co.expiran.some((x) => x.tipo === "expulsado" && x.quien === objetivo.id)) {
    co.expiran = co.expiran.filter((x) => !(x.tipo === "expulsado" && x.quien === objetivo.id));
    objetivo.condiciones = objetivo.condiciones.filter((x) => x !== "asustado");
    await c.tx`update participante set condiciones = ${objetivo.condiciones} where id = ${objetivo.id}`;
    await guardarExpiran(c, co);
  }
  const pv = Math.max(0, objetivo.pv - danio);
  const fase = objetivo.jefe && objetivo.fase === 1 && pv > 0 && pv <= objetivo.pvMax / 2 ? 2 : objetivo.fase;
  await c.tx`update participante set pv_actual = ${pv}, fase = ${fase}, version = version + 1, updated_at = now()
    where id = ${objetivo.id}`;
  const cambio = fase !== objetivo.fase;
  Object.assign(objetivo, { pv, fase, estado: pv > 0 ? "consciente" : "caido" });
  await revisarConcentracionDe(c, co, objetivo, danio);
  if (danio > 0 && objetivo.datos?.regenera?.salvo.includes(tipo))
    await guardarEfectosDe(c, objetivo, { ...objetivo.efectos, sin_regenerar: true });
  return { danio, fase: cambio ? await segundaFase(c, co, objetivo) : null };
}

/** El jefe pasa a su segunda fase: aplica lo que hace y devuelve el aviso para narrarlo. */
async function segundaFase(c: Contexto, co: Combate, jefe: Participante): Promise<string> {
  const f: Fase2 = jefe.fase2 ?? { tipo: "furia" };
  if (f.tipo === "furia")
    return `${jefe.nombre} entra en su segunda fase: se enfurece y ataca dos veces por turno`;
  if (f.tipo === "aguante") {
    const cura = Math.min(jefe.pvMax - jefe.pv, Math.floor(jefe.pvMax / 4));
    jefe.pv += cura;
    jefe.ca += 2;
    await c.tx`update participante set pv_actual = ${jefe.pv}, ca = ca + 2 where id = ${jefe.id}`;
    return `${jefe.nombre} entra en su segunda fase: recupera el aliento (se cura ${cura} PV) y se cubre mejor (+2 a la CA)`;
  }
  // Refuerzos: aparecen en las casillas libres más cercanas al jefe y juegan justo después de él.
  const [m] = await c.tx`select id, nombre, tipo, datos from monstruo where id = ${f.monstruoId}`;
  const [{ iniciativa }] =
    (await c.tx`select iniciativa from participante where id = ${jefe.id}`) as unknown as [
      { iniciativa: number },
    ];
  const d = m!.datos as DatosMonstruo;
  const ya = [...co.participantes.values()].filter(
    (p) => p.nombre === m!.nombre || p.nombre.startsWith(`${m!.nombre} `),
  );
  const libres = jefe.pos
    ? alcanzables(jefe.pos, Infinity, ocupadas(co, jefe), co.mapa).sort(
        (a, b) => distanciaPies(a, jefe.pos!) - distanciaPies(b, jefe.pos!),
      )
    : [];
  const nuevos: Participante[] = [];
  for (let i = 0; i < f.cantidad; i++) {
    const pos = libres[i] ?? null;
    const nuevo: Participante = {
      id: crypto.randomUUID(),
      nombre: `${m!.nombre} ${ya.length + i + 1}`,
      personajeId: null,
      ca: d.ca,
      pv: d.pv,
      pvMax: d.pv,
      estado: "consciente",
      ataque: d.ataque,
      vd: 0, // shortcut: los refuerzos no dan XP; sumarla si el grupo lo pide
      pos,
      velocidad: Math.max(d.velocidad ?? 30, d.velocidad_vuelo ?? 0),
      movido: 0,
      jefe: false,
      fase: 1,
      fase2: null,
      condiciones: [],
      huella: [],
      tipo: m!.tipo,
      efectos: {},
      aliado: null,
      reaccion: false,
      tamanio: d.tamanio ?? "mediano",
      stats: { fue: d.fue ?? 0, des: d.des ?? 0, percepcion: d.percepcion ?? d.sab ?? 0 },
      agotamiento: 0,
      datos: d,
      oscuridad: d.vision_oscuridad ?? 0,
      fuente: null,
      nado: d.velocidad_nado ?? 0,
      jineteExperto: false,
      quien: null,
    };
    await c.tx`insert into participante (id, combate_id, monstruo_id, nombre, iniciativa, pv_actual, pv_max, ca, pos_x, pos_y)
      values (${nuevo.id}, ${co.id}, ${m!.id}, ${nuevo.nombre}, ${iniciativa}, ${d.pv}, ${d.pv}, ${d.ca},
        ${pos?.x ?? null}, ${pos?.y ?? null})`;
    co.participantes.set(nuevo.id, nuevo);
    nuevos.push(nuevo);
  }
  const en = co.orden.indexOf(jefe.id) + 1;
  co.orden.splice(en, 0, ...nuevos.map((n) => n.id));
  if (en <= co.indice) co.indice += nuevos.length;
  await c.tx`update combate set orden = ${co.orden}::uuid[], turno_idx = ${co.indice} where id = ${co.id}`;
  return `${jefe.nombre} entra en su segunda fase: llama refuerzos y llegan ${nuevos.map((n) => n.nombre).join(", ")}`;
}

/** Lo de la pelea sin tirar deja de valer cuando pasa el turno o termina el combate. */
const cancelarAtaques = (c: Contexto) =>
  c.tx`update tirada set estado = 'cancelada', updated_at = now() where campania_id = ${c.campaniaId}
    and estado in ('pendiente', 'espera') and tipo in ('ataque', 'danio', 'concurso', 'muerte', 'iniciativa', 'area', 'reaccion')`;

/** Lo que dura una pelea (la furia, el arma sagrada, esconderse…) se termina con ella, y los que están tirados se paran. */
async function terminarEfectosDeCombate(c: Contexto, co: Combate) {
  // Lo que les dejaron los enemigos dura un minuto a lo sumo: se les pasa.
  for (const x of co.expiran) {
    if (x.tipo === "zona") continue;
    const o = co.participantes.get(x.quien);
    const k = x.tipo === "salvacion" ? x.condicion : x.tipo === "agarre" ? "agarrado" : null;
    if (o?.personajeId && k)
      await c.tx`update personaje set condiciones = array_remove(condiciones, ${k}) where id = ${o.personajeId}`;
  }
  await c.tx`update tirada set estado = 'cancelada', updated_at = now() where campania_id = ${c.campaniaId}
    and estado in ('pendiente', 'espera') and tipo = 'salvacion' and datos ? 'quita'`;
  await guardarCriaturas(c, co);
  await c.tx`update personaje set efectos = efectos - ${[...EFECTOS_DE_COMBATE]}::text[],
    condiciones = array_remove(condiciones, 'derribado')
    where campania_id = ${c.campaniaId}`;
}

/** Termina el combate si cayeron todos los enemigos (reparte la XP) o todos los personajes. */
export async function verFin(c: Contexto, co: Combate) {
  const todos = [...co.participantes.values()];
  const enemigos = todos.filter(esEnemigo);
  const personajes = todos.filter((p) => p.personajeId);
  let fin: { resultado: "victoria"; xp_por_personaje: number } | { resultado: "derrota" } | null = null;
  if (enemigos.every((e) => !enPie(e))) {
    const vivos = personajes.filter((p) => p.estado !== "muerto");
    const xp = Math.floor(enemigos.reduce((s, e) => s + xpPorVd(e.vd), 0) / Math.max(1, vivos.length));
    await c.tx`update personaje set xp = xp + ${xp}, updated_at = now()
      where id in ${c.tx(vivos.map((p) => p.personajeId!))}`;
    fin = { resultado: "victoria", xp_por_personaje: xp };
  } else if (
    personajes.every((p) => !enPie(p) || p.condiciones.includes("petrificado")) &&
    !(await hayReaccionQueEspera(c))
  ) {
    fin = { resultado: "derrota" };
  }
  if (fin) {
    await c.tx`update combate set estado = 'terminado', updated_at = now() where id = ${co.id}`;
    await cancelarAtaques(c);
    await recuperarMuniciones(c);
    // Lo que dura una pelea (la furia, el arma sagrada, un turno) se termina con ella.
    await terminarEfectosDeCombate(c, co);
  }
  return fin;
}

/**
 * Después de dañar a un personaje fuera de un ataque (una trampa, aplicar_danio): si hay combate y ya no queda
 * ningún personaje en pie, lo termina. Devuelve el fin, o null.
 */
export async function revisarFinDelCombate(c: Contexto) {
  const co = await cargar(c.tx, c.campaniaId, true);
  return co ? verFin(c, co) : null;
}

/** Termina el turno de alguien: se van las condiciones que duraban hasta ahí (el aturdimiento del monje). */
async function terminaSuTurno(c: Contexto, co: Combate, id: string, ronda: number, salvaciones: string[]) {
  // Si termina el turno a la vista de un enemigo, ya no está escondido.
  const quien = co.participantes.get(id);
  if (quien?.efectos.escondido && !quien.efectos.tapado) {
    const loVen = [...co.participantes.values()].some(
      (x) =>
        esEnemigo(x) !== esEnemigo(quien) &&
        enPie(x) &&
        puedeActuar(condicionesDe(x)) &&
        ve(co, x, quien.pos),
    );
    if (loVen) {
      const ef = { ...quien.efectos };
      delete ef.escondido;
      await guardarEfectosDe(c, quien, ef);
    }
  }
  if (quien?.efectos.provocado || quien?.efectos.jugo) {
    const ef = { ...quien.efectos };
    delete ef.provocado;
    delete ef.jugo;
    await guardarEfectosDe(c, quien, ef);
  }
  if (quien?.efectos.ca_extra || quien?.efectos.fauces) {
    quien.ca -= quien.efectos.ca_extra ?? 0;
    const ef = { ...quien.efectos };
    delete ef.ca_extra;
    delete ef.fauces;
    await guardarEfectosDe(c, quien, ef);
  }
  if (quien) {
    salvaciones.push(...(await terminanSalvaciones(c, co, quien)));
    salvaciones.push(...(await tocanZonas(c, co, quien, "terminar", `${co.id}:${ronda}:${id}`)));
  }
  // Lo que le dejó un enemigo (miedo, veneno): el personaje salva de nuevo. Al que no podía actuar ya se le pidió.
  if (
    quien?.personajeId &&
    enPie(quien) &&
    puedeActuar(condicionesDe(quien)) &&
    (await salvaDeNuevo(c, co, quien))
  )
    salvaciones.push(
      `${quien.nombre} tira para sacarse lo que tiene: ya le apareció el botón, no lo esperes`,
    );
  const vencen = co.expiran.filter((x) => x.tipo === "condicion" && x.de === id && ronda > x.ronda);
  if (!vencen.length) return;
  for (const x of vencen) {
    if (x.tipo !== "condicion") continue;
    const p = co.participantes.get(x.quien);
    if (!p) continue;
    p.condiciones = p.condiciones.filter((k) => k !== x.condicion);
    if (p.personajeId)
      await c.tx`update personaje set condiciones = ${p.condiciones} where id = ${p.personajeId}`;
    else await c.tx`update participante set condiciones = ${p.condiciones} where id = ${p.id}`;
  }
  co.expiran = co.expiran.filter((x) => !vencen.includes(x));
  await guardarExpiran(c, co);
}

/**
 * Empieza el turno de un personaje: se terminan el ataque temerario, la esquiva, la carrera, el destrabarse y lo
 * que tenía preparado del turno anterior, y la furia y el arma sagrada si ya pasó un minuto (10 rondas). Devuelve lo que se terminó.
 */
async function empiezaSuTurno(c: Contexto, p: Participante, ronda: number) {
  const ef = { ...p.efectos };
  const terminan: string[] = [];
  for (const k of [
    "temerario",
    "esquiva",
    "carrera",
    "destrabado",
    "preparada",
    "golpe_recibido",
    "agil",
  ] as const)
    delete ef[k];
  if (ef.escudo) {
    delete ef.escudo;
    p.ca -= 5;
    terminan.push("Escudo");
  }
  // Una reacción que todavía no contestó es a un golpe de antes: ya no le gasta la de esta ronda.
  await c.tx`update tirada set datos = datos || '{"pasada": true}' where personaje_id = ${p.personajeId}
    and tipo = 'reaccion' and estado in ('pendiente', 'espera')`;
  if (ef.montura?.esquiva) ef.montura = { ...ef.montura, esquiva: false };
  if (ef.furia?.ronda != null && ronda >= ef.furia.ronda + 10) {
    delete ef.furia;
    terminan.push("furia");
  }
  if (ef.arma_sagrada?.ronda != null && ronda >= ef.arma_sagrada.ronda + 10) {
    delete ef.arma_sagrada;
    terminan.push("arma sagrada");
  }
  if (JSON.stringify(ef) !== JSON.stringify(p.efectos)) {
    await guardarEfectos(c, p.personajeId!, ef);
    p.efectos = ef;
  }
  return terminan;
}

/**
 * Juega los turnos de los enemigos hasta que le toque a un personaje en pie, a uno caído (que tira su salvación de
 * muerte) o se termine el combate. `avanzar`: primero pasa el turno actual.
 */
async function hastaUnJugador(c: Contexto, co: Combate, avanzar: boolean) {
  const acciones: unknown[] = [];
  if (avanzar) await cancelarAtaques(c);
  let orden = { ids: co.orden, indice: co.indice, ronda: co.ronda };
  // Juegan los enemigos y las criaturas en pie, y los personajes que no murieron (a 0 PV, para la salvación de muerte).
  const puedeJugar = (id: string) => {
    const p = co.participantes.get(id)!;
    return p.personajeId ? p.estado !== "muerto" : enPie(p);
  };
  let caido: string | null = null;
  /** Cayó, pero todavía puede reaccionar al golpe: la pelea lo espera. */
  let espera: string | null = null;
  /** No puede actuar: su turno es la salvación para que se le pase. */
  let trabado: string | null = null;
  let fin = await verFin(c, co);
  // Tope de vueltas por si algo no avanza; en un combate normal se sale antes.
  for (let paso = 0; !fin && paso < co.orden.length * 3; paso++) {
    if (avanzar) {
      const sale = co.participantes.get(orden.ids[orden.indice]!)!;
      if (sale.personajeId) {
        const l = await legendarias(c, co, `${orden.ronda}:${orden.indice}`, acciones);
        if ((fin = l.fin)) break;
        if ((espera = l.espera)) break;
      }
      const salvaciones: string[] = [];
      await terminaSuTurno(c, co, orden.ids[orden.indice]!, orden.ronda, salvaciones);
      if (salvaciones.length) acciones.push({ salvaciones });
    }
    await revisarConcentraciones(c, co);
    await revisarInvocadas(c, co);
    if (avanzar || !puedeJugar(orden.ids[orden.indice]!)) orden = siguienteTurno(orden, puedeJugar);
    avanzar = true;
    const actual = co.participantes.get(orden.ids[orden.indice]!)!;
    // Empieza su turno: recupera todo su movimiento y su reacción, y se borran las huellas del turno anterior.
    if (actual.movido > 0 || actual.huella.length > 0 || actual.reaccion) {
      await c.tx`update participante set movido = 0, huella = '[]', reaccion = false where id = ${actual.id}`;
      Object.assign(actual, { movido: 0, huella: [], reaccion: false });
    }
    // La ayuda que dio en su turno anterior ya no vale; y los agarres que ya no se sostienen se sueltan.
    if (co.expiran.some((x) => x.tipo === "ayuda" && x.de === actual.id)) {
      co.expiran = co.expiran.filter((x) => !(x.tipo === "ayuda" && x.de === actual.id));
      await guardarExpiran(c, co);
    }
    const sueltos = await revisarAgarres(c, co);
    if (sueltos.length) acciones.push({ se_sueltan_del_agarre: sueltos });
    // Los conjuros del mapa: avanzan o se apagan los suyos, y le hace lo suyo aquel en el que está parado.
    const turnoDe = `${co.id}:${orden.ronda}:${actual.id}`;
    const zonas = [
      ...(await avanzanZonas(c, co, actual, orden.ronda)),
      ...(await tocanZonas(c, co, actual, "empezar", turnoDe)),
    ];
    if (zonas.length) {
      acciones.push({ conjuros_en_el_mapa: zonas });
      if ((fin = await verFin(c, co))) break;
      if (!puedeJugar(actual.id)) continue;
    }
    if (actual.personajeId) {
      const terminan = await empiezaSuTurno(c, actual, orden.ronda);
      if (terminan.length) acciones.push({ se_termina: terminan, de: actual.nombre });
      if (actual.efectos.sorprendido && !seSacudeLaSorpresa(actual)) {
        await yaNoLoSorprenden(c, actual);
        acciones.push({ pierde_el_turno: actual.nombre, porque: "lo tomaron por sorpresa" });
        continue;
      }
      if (actual.estado === "consciente") {
        if (puedeActuar(condicionesDe(actual))) break;
        // Paralizado, aturdido…: pierde el turno. Si puede salvar para sacárselo, la pelea espera que tire.
        const suyas = co.expiran.some((x) => x.tipo === "salvacion" && x.quien === actual.id);
        if (!suyas && !actual.condiciones.includes("petrificado")) break;
        acciones.push({ pierde_el_turno: actual.nombre, condiciones: actual.condiciones });
        if (suyas && (await salvaDeNuevo(c, co, actual, true))) {
          trabado = actual.nombre;
          break;
        }
        continue;
      }
      if (estaEstable(vidaDe(await personaje(c, actual.nombre)))) continue;
      // Caído: su turno es la salvación de muerte, y la tira él. Con agotamiento 3 o más, con desventaja.
      await pedirTirada({ ...c, privado: null }, actual.personajeId, {
        tipo: "muerte",
        bono: 0,
        modo: actual.agotamiento >= 3 ? "desventaja" : "normal",
        suave: co.modo === "suave",
      });
      caido = actual.nombre;
      break;
    }
    acciones.push(...(await empiezaElEnemigo(c, actual)));
    if (actual.efectos.sorprendido) {
      await yaNoLoSorprenden(c, actual);
      acciones.push({ pierde_el_turno: actual.nombre, porque: "lo tomaron por sorpresa" });
      continue;
    }
    if (!puedeActuar(condicionesDe(actual))) {
      acciones.push({ pierde_el_turno: actual.nombre, condiciones: actual.condiciones });
      continue;
    }
    if (await levantarse(c, actual)) acciones.push({ se_levanta: actual.nombre });
    // Atrapado en una telaraña y sin nadie al alcance: su acción es zafarse.
    if (
      loAtrapa(co, actual) &&
      ![...co.participantes.values()].some(
        (o) =>
          esEnemigo(o) !== esEnemigo(actual) &&
          enPie(o) &&
          o.pos &&
          actual.pos &&
          distanciaPies(o.pos, actual.pos) <= alcanceDe(actual),
      )
    ) {
      acciones.push(await seZafa(c, co, actual));
      continue;
    }
    const enPieTodos = [...co.participantes.values()].filter(
      (p) => esEnemigo(p) !== esEnemigo(actual) && enPie(p) && !p.condiciones.includes("petrificado"),
    );
    let objetivos = enPieTodos.filter((p) => !p.efectos.escondido);
    const expulsado = co.expiran.find(
      (x): x is Extract<Expira, { tipo: "expulsado" }> => x.tipo === "expulsado" && x.quien === actual.id,
    );
    if (expulsado && expulsado.hasta < orden.ronda) {
      // Pasó el minuto: se le va el miedo.
      co.expiran = co.expiran.filter((x) => x !== expulsado);
      actual.condiciones = actual.condiciones.filter((x) => x !== "asustado");
      await c.tx`update participante set condiciones = ${actual.condiciones} where id = ${actual.id}`;
      await guardarExpiran(c, co);
    } else if (expulsado) {
      // Expulsado: no ataca, se aleja todo lo que puede de los personajes.
      acciones.push(...(await huir(c, co, actual, enPieTodos)));
      acciones.push({
        huye_expulsado: actual.nombre,
        ...(actual.pos && { llego_a: nombreCasilla(actual.pos) }),
      });
      continue;
    }
    if (!objetivos.length && enPieTodos.length) {
      // No ve a nadie: busca a los escondidos que tiene a la vista (su Percepción contra el Sigilo de cada uno).
      const busca = entero(c.rng, 1, 20) + (actual.stats?.percepcion ?? 0);
      objetivos = enPieTodos.filter((o) => busca >= o.efectos.escondido! && ve(co, actual, o.pos));
      for (const o of objetivos) {
        const ef = { ...o.efectos };
        delete ef.escondido;
        await guardarEfectosDe(c, o, ef);
      }
      acciones.push({
        busca: actual.nombre,
        percepcion: busca,
        ...(objetivos.length
          ? { encuentra: objetivos.map((o) => o.nombre) }
          : { no_encuentra_a_nadie: true }),
      });
      if (!objetivos.length) continue;
    }
    if (!actual.pos) {
      // Combate sin grilla (empezado antes de la 3.1): ataca a cualquiera, como antes.
      const objetivo = objetivos[entero(c.rng, 0, objetivos.length - 1)]!;
      acciones.push(
        await resolver(c, co, actual.nombre, objetivo, {
          ...actual.ataque!,
          modo: modoContra(co, actual, objetivo, modoEnElAgua(co, actual, actual.ataque!.nombre, false)),
        }),
      );
      fin = await verFin(c, co);
      if ((espera = await esperaReaccion(c, co, actual, objetivo))) break;
      continue;
    }
    ({ fin, espera } = await (actual.aliado ? jugarAliado : jugarEnemigo)(
      c,
      co,
      actual,
      objetivos,
      acciones,
    ));
    fin ??= await verFin(c, co);
    if (espera) break;
  }
  await c.tx`update combate set ronda = ${orden.ronda}, turno_idx = ${orden.indice}, version = version + 1,
    updated_at = now() where id = ${co.id}`;
  return {
    ronda: orden.ronda,
    ...(fin ? { fin } : { turno_de: co.participantes.get(orden.ids[orden.indice]!)!.nombre }),
    ...(!fin &&
      caido && {
        pendiente: `${caido} está caído: ya le apareció el botón para tirar su salvación de muerte. Narrá y terminá ahí; cuando te llegue su resultado, pasar_turno (salvo que se haya levantado: juega su turno).`,
      }),
    ...(!fin &&
      trabado && {
        pendiente: `${trabado} no puede actuar y pierde este turno: ya le apareció el botón para tratar de sacárselo. Narrá y terminá ahí; cuando te llegue su resultado, pasar_turno (aunque le haya salido).`,
      }),
    ...(!fin &&
      espera && {
        pendiente: `Ese golpe deja caído a ${espera}, pero todavía puede usar su reacción: ya le apareció el botón. Narrá el golpe sin decir que cayó y terminá ahí; cuando te llegue lo que hizo, pasar_turno.`,
      }),
    ...(acciones.length > 0 && { acciones_enemigos: acciones }),
  };
}

/** Pasó su primer turno: ya puede reaccionar. */
export async function yaNoLoSorprenden(c: Contexto, p: Participante) {
  const ef = { ...p.efectos };
  delete ef.sorprendido;
  await guardarEfectosDe(c, p, ef);
}

/** Si el enemigo dejó a 0 PV a alguien que puede reaccionar, su turno queda jugado y la pelea espera. */
export async function esperaReaccion(c: Contexto, co: Combate, actual: Participante, objetivo: Participante) {
  if (enPie(objetivo) || !objetivo.personajeId || !(await hayReaccionQueEspera(c, objetivo.personajeId)))
    return null;
  if (enPie(actual)) await guardarEfectosDe(c, actual, { ...actual.efectos, jugo: true });
  return objetivo.nombre;
}

/** Los ataques que ya tiró en este turno (los que tienen la tirada sin hacer se reemplazan: no cuentan). */
const golpesHechos = async (q: Contexto["tx"] | ReturnType<typeof db>, co: Combate, personajeId: string) =>
  (
    await q`select datos->'golpe' as golpe from tirada where personaje_id = ${personajeId} and estado = 'hecha'
      and datos->'golpe'->>'turno' = ${claveTurno(co)} order by created_at`
  ).map((f) => f.golpe as Golpe);

const noMas = (nombre: unknown, porque: string) =>
  new ErrorHerramienta(
    `${nombre} ${porque}. Decíselo: todavía puede moverse; si no hace otra cosa, usá pasar_turno.`,
  );

/** Anota lo que hizo en su turno, si entra en él (`cambio` se suma a lo que ya había). */
export async function anotarEnElTurno(
  c: Contexto,
  co: Combate,
  pj: Record<string, unknown>,
  cambio: (t: EsteTurno) => Partial<EsteTurno>,
) {
  const ef = { ...efectosDe(pj) };
  const antes = deEsteTurno(ef.este_turno, claveTurno(co));
  ef.este_turno = { ...antes, ...cambio(antes) };
  const porque = porQueNoPega(
    pj as unknown as ConEquipo,
    ef.este_turno,
    await golpesHechos(c.tx, co, pj.id as string),
  );
  if (porque) throw noMas(pj.nombre, porque);
  await guardarEfectos(c, pj.id as string, ef);
  pj.efectos = ef;
}

/**
 * En combate, gasta la acción del personaje (o la adicional) en algo que no es atacar ni lanzar un conjuro: tiene
 * que ser su turno y quedarle. Si lo hace con la reacción (algo que preparó), no la cuenta. Fuera de combate, nada.
 */
export async function gastarAccion(c: Contexto, pj: Record<string, unknown>, que: string, adicional = false) {
  if (await verTurno(c, pj, que)) return;
  const co = await combateActivo(c);
  if (co && [...co.participantes.values()].some((x) => x.personajeId === pj.id))
    await anotarEnElTurno(c, co, pj, (t) => ({ otras: [...(t.otras ?? []), { que, adicional }] }));
}

/**
 * Si le queda un ataque en este turno para pegar con eso: con su acción, con el que da Acelerar o con la adicional.
 * Devuelve lo que se guarda en la tirada para contarlo; si no le queda, el error dice por qué.
 */
export async function contarGolpe(
  c: Contexto,
  co: Combate,
  pj: Record<string, unknown>,
  con: Pick<ConQue, "nombre" | "danio" | "sinTirar" | "conjuro">,
  e: {
    impacto_seguro?: boolean;
    segunda_arma?: boolean;
    extra?: { por: string };
    a_varios?: boolean;
    objetivoId?: string;
  } = {},
): Promise<{ golpe: Golpe | null; nota?: string; danio?: string }> {
  const p = pj as unknown as ConEquipo;
  const turno = claveTurno(co);
  const ef = efectosDe(pj);
  const t = deEsteTurno(ef.este_turno, turno);
  const hechos = await golpesHechos(c.tx, co, pj.id as string);
  const probar = (g: Omit<Golpe, "turno" | "con">) => {
    const golpe: Golpe = { turno, con: con.nombre, ...g };
    return { golpe, porque: porQueNoPega(p, t, [...hechos, golpe]) };
  };
  if (con.sinTirar) {
    const cj = con.conjuro ? buscarConjuro(con.nombre) : null;
    // El daño de un conjuro que ya sostenía (un muro, una nube) no es un ataque nuevo.
    if (cj?.concentracion && e.impacto_seguro) return { golpe: null };
    const adicional = /adicional/i.test(cj?.tiempo ?? "");
    const r = probar({
      uso: "conjuro",
      ...(e.impacto_seguro && { seguro: true }),
      ...(adicional && { adicional }),
    });
    if (r.porque) throw noMas(pj.nombre, r.porque);
    return { golpe: r.golpe };
  }
  const yaAtaco = hechos.some((g) => g.uso === "arma");
  const yaLePego = async () =>
    (
      await c.tx`select 1 from tirada where personaje_id = ${pj.id as string} and estado = 'hecha'
        and datos->'golpe'->>'turno' = ${turno} and datos->>'objetivoId' = ${e.objetivoId ?? ""} limit 1`
    ).length > 0;
  if (e.a_varios) {
    // El cazador de nivel 11: un ataque contra cada uno, con una sola acción.
    const cual = ["Descarga", "Ataque giratorio"].find((x) => eligio(p, "Ataque múltiple", x));
    if (!cual)
      throw new ErrorHerramienta(`${pj.nombre} no tiene Descarga ni Ataque giratorio: ataca de a uno.`);
    if ((cual === "Descarga") !== !!reconocerArma(con.nombre)?.largo)
      throw new ErrorHerramienta(
        `${cual} es con un arma ${cual === "Descarga" ? "a distancia" : "cuerpo a cuerpo"}: ${con.nombre} no sirve.`,
      );
    if (await yaLePego()) throw noMas(pj.nombre, `ya atacó a ese con ${cual}: le toca a otro`);
    const r = probar({ uso: "varios" });
    if (r.porque) throw noMas(pj.nombre, r.porque);
    return { golpe: r.golpe, nota: `${cual}: un ataque contra cada uno` };
  }
  if (e.segunda_arma) {
    if (!yaAtaco)
      throw new ErrorHerramienta(
        `${pj.nombre} pega con la otra mano después de atacar con la primera: usá atacar sin segunda_arma.`,
      );
    // Las dos tienen que ser ligeras y de cerca (la dote Combatiente con dos armas lo perdona).
    const pesada = [con.nombre, hechos.findLast((g) => g.uso === "arma")!.con].find((x) => {
      const a = reconocerArma(x);
      return (
        a &&
        (a.largo ||
          (!a.ligera && !tieneRasgo(p, /combatiente con dos armas|luchador a dos armas|dual wielder/)))
      );
    });
    if (pesada)
      throw new ErrorHerramienta(
        `Para pegar con las dos manos, las dos armas tienen que ser ligeras y de cerca: ${pesada} no sirve.`,
      );
    const r = probar({ uso: "adicional" });
    if (r.porque) throw noMas(pj.nombre, r.porque);
    return { golpe: r.golpe };
  }
  if (/acelerar|haste/i.test(e.extra?.por ?? "")) {
    const r = probar({ uso: "acelerar" });
    if (r.porque) throw noMas(pj.nombre, r.porque);
    return { golpe: r.golpe };
  }
  const primero = probar({ uso: "arma" });
  if (!primero.porque) {
    const { hechos: van, max } = ataquesDelTurno(p, t, [...hechos, primero.golpe]);
    return { golpe: primero.golpe, ...(max > 1 && { nota: `ataque ${van} de ${max} de este turno` }) };
  }
  // No le queda la acción: la ráfaga del monje, o lo que le dé un golpe con la adicional.
  const desarmado = con.nombre === "Golpe desarmado";
  if (t.rafaga && desarmado) {
    const r = probar({ uso: "rafaga" });
    if (r.porque) throw noMas(pj.nombre, r.porque);
    return { golpe: r.golpe, nota: "de la ráfaga de golpes" };
  }
  const arma = reconocerArma(con.nombre);
  // Rompehordas: un ataque más por turno, contra otro.
  if (
    arma &&
    yaAtaco &&
    e.objetivoId &&
    tieneRasgo(p, /rompehordas|horde breaker/) &&
    !hechos.some((g) => g.uso === "aparte") &&
    !(await yaLePego())
  )
    return { golpe: probar({ uso: "aparte" }).golpe, nota: "Rompehordas: contra otro pegado al primero" };
  // Alborotador agarra después de un puñetazo, y Experto en escudos empuja después de atacar, con la adicional.
  const empuja =
    (/^agarrar a /.test(con.nombre) &&
      tieneRasgo(p, /^dote: alborotador/) &&
      hechos.some((g) => /desarmado|improvisada/i.test(g.con))) ||
    (/^empujar a /.test(con.nombre) &&
      tieneRasgo(p, /^dote: experto en escudos/) &&
      !!(pj.puesto as Puesto | null)?.escudo);
  const da = empuja ? { por: "su dote", tras: true } : golpeAdicional(p, arma, desarmado, t, !!ef.furia);
  if (!da || (da.tras && !yaAtaco)) throw noMas(pj.nombre, primero.porque);
  const r = probar({ uso: "adicional" });
  if (r.porque) throw noMas(pj.nombre, `${primero.porque}, y también usó su acción adicional`);
  // Clérigo de guerra: tantas veces por descanso largo como su Sabiduría.
  if (da.por === "clérigo de guerra") await gastarRecurso(c, pj, "clerigo_de_guerra");
  return {
    golpe: r.golpe,
    nota: `con su acción adicional: ${da.por}`,
    // El otro extremo del arma de asta pega con un d4.
    ...(/asta/.test(da.por) && { danio: con.danio.replace(/^\d+d\d+/, "1d4") }),
    ...(/^cargar/.test(da.por) && { danio: `${con.danio}+5` }),
  };
}

/** Gasta un uso de un rasgo del personaje; si no le quedan, el error lo dice. */
export async function gastarRecurso(c: Contexto, pj: Record<string, unknown>, id: string, cuanto = 1) {
  const r = recursosDe(quienDe(pj), pj.recursos as Record<string, number>)[id];
  if (!r || (r.max !== null && r.usados + cuanto > r.max))
    throw new ErrorHerramienta(
      `A ${pj.nombre} no le ${r ? `quedan usos de ${r.nombre}: vuelven con el descanso ${r.recupera}` : "corresponde ese rasgo"}.`,
    );
  pj.recursos = { ...(pj.recursos as Record<string, number>), [id]: r.usados + cuanto };
  await c.tx`update personaje set recursos = ${c.tx.json(pj.recursos as never)} where id = ${pj.id as string}`;
}
/** Si le quedan usos de ese rasgo. */
export function quedan(pj: Record<string, unknown>, id: string, cuanto = 1) {
  const r = recursosDe(quienDe(pj), pj.recursos as Record<string, number>)[id];
  return !!r && (r.max === null || r.usados + cuanto <= r.max);
}

/** La Percepción pasiva de un personaje: con Observador (+5) y lo que le da ventaja o desventaja (±5). */
export async function percepcionPasiva(c: Contexto, p: Record<string, unknown>) {
  const { bono, atributo } = await bonoDe(c, p, { tipo: "habilidad", habilidad: "percepcion" });
  const modo = modoPorRasgos(p, atributo, "normal");
  return (
    10 +
    bono +
    (tieneDote(p as never, "Observador") ? 5 : 0) +
    (modo === "ventaja" ? 5 : modo === "desventaja" ? -5 : 0)
  );
}

/** El último Sigilo que tiró ese personaje en la última hora; null si no tiró. */
async function sigiloReciente(c: Contexto, personajeId: string): Promise<number | null> {
  const [f] = await c.tx`select coalesce((datos->>'total')::int,
      (datos->>'dado')::int + (datos->'pedido'->>'bono')::int) as total
    from evento where campania_id = ${c.campaniaId} and actor = ${personajeId}
      and created_at > now() - interval '1 hour'
      and ((tipo = 'tirada' and datos->'que'->>'habilidad' = 'sigilo')
        or (tipo = 'tiro' and datos->'pedido'->>'nombre' ilike 'sigilo%'))
    order by created_at desc limit 1`;
  return f?.total ?? null;
}

/** Quiénes quedan sorprendidos: los que no se dan cuenta de ninguno de los que se acercan (su pasiva, contra cada Sigilo). */
async function sorprenden(
  c: Contexto,
  emboscan: "grupo" | "enemigos",
  personajes: Record<string, unknown>[],
  enemigos: { id: string; nombre: string; datos: DatosMonstruo }[],
) {
  const quienes = new Set<string>();
  const nombres: string[] = [];
  let texto: string;
  if (emboscan === "enemigos") {
    const sigilos = enemigos.map((x) => entero(c.rng, 1, 20) + (x.datos.des ?? 0));
    texto = enemigos.map((x, i) => `${x.nombre} ${sigilos[i]}`).join(", ");
    for (const p of personajes) {
      if (tieneRasgo(p as never, /^dote: alerta/)) continue;
      if ((await percepcionPasiva(c, p)) >= Math.min(...sigilos)) continue;
      nombres.push(p.nombre as string);
      await guardarEfectos(c, p.id as string, { ...efectosDe(p), sorprendido: true });
    }
  } else {
    const sigilos: number[] = [];
    for (const p of personajes) {
      const total = await sigiloReciente(c, p.id as string);
      if (total === null)
        throw new ErrorHerramienta(
          `Para emboscar, todos tienen que tirar Sigilo antes: falta ${p.nombre}. Pediselo con pedir_tirada (sigilo) y después iniciá el combate.`,
        );
      sigilos.push(total);
    }
    texto = personajes.map((p, i) => `${p.nombre} ${sigilos[i]}`).join(", ");
    for (const x of enemigos) {
      if (10 + (x.datos.percepcion ?? x.datos.sab ?? 0) >= Math.min(...sigilos)) continue;
      nombres.push(x.nombre);
      quienes.add(x.id);
    }
  }
  return { quienes, nombres, texto };
}

/** Herramientas del DM para pelear. Los enemigos juegan solos: pasar_turno resuelve sus ataques. */
export const HERRAMIENTAS_COMBATE = [
  herramienta(
    "iniciar_combate",
    "Empieza un combate: pone a todos los personajes jugadores y a los enemigos que digas. Cada jugador tira su iniciativa con el botón que le aparece: contá cómo empieza la pelea, pedísela y terminá ahí. Cuando tiraron todos te llega el orden.",
    z.object({
      enemigos: z
        .array(
          z.object({
            monstruo: z.string().min(1).describe("Monstruo del catálogo, por ejemplo 'goblin' o 'lobo'"),
            cantidad: z.number().int().min(1).max(8).default(1),
            jefe: z
              .boolean()
              .default(false)
              .describe(
                "El jefe del encuentro (uno solo, con cantidad 1): doble de PV y, a mitad de vida, entra en su segunda fase",
              ),
            fase2: z
              .enum(FASES_2)
              .default("furia")
              .describe(
                "Qué hace el jefe en su segunda fase: furia (ataca dos veces por turno), refuerzos (llegan aliados: pasá refuerzos) o aguante (se cura un cuarto de su vida y +2 a la CA). Elegí lo que cuadre con el monstruo",
              ),
            refuerzos: z
              .object({
                monstruo: z.string().min(1).describe("Monstruo del catálogo"),
                cantidad: z.number().int().min(1).max(4).default(2),
              })
              .optional()
              .describe("Solo con fase2 refuerzos: quiénes llegan"),
          }),
        )
        .min(1)
        .max(6),
      mapa: z
        .enum(TIPOS_MAPA)
        .default("llano")
        .describe(
          "El terreno, según dónde pelean: mazmorra (salas y pasillos), cueva (roca), bosque (árboles que tapan la vista) o llano (abierto, sin obstáculos)",
        ),
      luz: z
        .enum(LUCES)
        .optional()
        .describe(
          "La luz del lugar: brillante (de día, una sala con antorchas), tenue (anochecer, luna llena, penumbra) u oscuridad (de noche sin luna, cueva o mazmorra sin luz). Sin el dato: oscuridad en cueva y mazmorra, brillante afuera. Las antorchas que llevan se suman solas",
        ),
      bajo_el_agua: z
        .boolean()
        .default(false)
        .describe(
          "Pelean sumergidos: el sistema baja a la mitad el movimiento de quien no nada, da desventaja a las armas que ahí no sirven y resistencia al fuego",
        ),
      emboscan: z
        .enum(["grupo", "enemigos"])
        .optional()
        .describe(
          "Quién se le acercó al otro a escondidas; si se ven venir, no lo pases. enemigos: el sistema tira su Sigilo contra la Percepción pasiva de cada personaje. grupo: hace falta que cada personaje haya tirado Sigilo recién (pedir_tirada). El que no se dio cuenta de nadie queda sorprendido: pierde su primer turno y no reacciona hasta que pase",
        ),
    }),
    async (c, e) => {
      if (await cargar(c.tx, c.campaniaId, true))
        throw new ErrorHerramienta("Ya hay un combate en curso. Terminalo antes de empezar otro.");
      const catalogo = await c.tx`select id, slug, nombre, vd, datos from monstruo`;
      const personajes = await c.tx`select *, ca + (magia(id)->>'ca')::int as ca_total from personaje
        where campania_id = ${c.campaniaId} and estado <> 'muerto' order by created_at`;
      if (personajes.length === 0) throw new ErrorHerramienta("No hay personajes jugadores para pelear.");

      const filas: Record<string, unknown>[] = [];
      const bonos: { id: string; bonoIniciativa: number }[] = [];
      for (const p of personajes) {
        const id = crypto.randomUUID();
        filas.push({ id, personaje_id: p.id, nombre: p.nombre, ca: p.ca_total });
      }
      const jefes = e.enemigos.filter((x) => x.jefe);
      if (jefes.length > 1 || jefes.some((x) => x.cantidad > 1))
        throw new ErrorHerramienta("Hay un solo jefe por combate: marcá jefe en un enemigo con cantidad 1.");
      const delCatalogo = (nombre: string) => {
        const n = normalizar(nombre);
        const m = catalogo.find((x) =>
          [normalizar(x.nombre), x.slug].some((k) => k === n || `${k}s` === n || `${k}es` === n),
        );
        if (!m) {
          const nombres = catalogo.map((x) => x.nombre).join(", ");
          throw new ErrorHerramienta(
            `"${nombre}" no está en el catálogo. Usá el más parecido de: ${nombres}.`,
          );
        }
        return m;
      };
      // El mismo monstruo pedido en varias partes se numera seguido (Goblin 1, Goblin 2): dos iguales confunden.
      const cuantos = new Map<string, number>();
      for (const pedido of e.enemigos) {
        const id = delCatalogo(pedido.monstruo).id as string;
        cuantos.set(id, (cuantos.get(id) ?? 0) + pedido.cantidad);
      }
      const numerados = new Map<string, number>();
      for (const pedido of e.enemigos) {
        const m = delCatalogo(pedido.monstruo);
        const d = m.datos as DatosMonstruo;
        if (pedido.jefe && pedido.fase2 === "refuerzos" && !pedido.refuerzos)
          throw new ErrorHerramienta("Con fase2 refuerzos, pasá refuerzos: qué monstruo llega y cuántos.");
        const fase2: Fase2 | null = !pedido.jefe
          ? null
          : pedido.fase2 === "refuerzos"
            ? {
                tipo: "refuerzos",
                monstruoId: delCatalogo(pedido.refuerzos!.monstruo).id,
                cantidad: pedido.refuerzos!.cantidad,
              }
            : { tipo: pedido.fase2 === "aguante" ? "aguante" : "furia" };
        for (let i = 1; i <= pedido.cantidad; i++) {
          const id = crypto.randomUUID();
          const n = (numerados.get(m.id) ?? 0) + 1;
          numerados.set(m.id, n);
          const nombre = cuantos.get(m.id)! > 1 ? `${m.nombre} ${n}` : m.nombre;
          const pv = pedido.jefe ? d.pv * 2 : d.pv;
          filas.push({
            id,
            monstruo_id: m.id,
            nombre,
            ca: d.ca,
            pv_actual: pv,
            pv_max: pv,
            es_jefe: pedido.jefe,
            fase2: fase2 && c.tx.json(fase2 as never),
          });
          bonos.push({ id, bonoIniciativa: d.iniciativa });
        }
      }
      // Personajes y enemigos se reparten la grilla: cada fila tiene su casilla en el mismo orden.
      const enemigosN = filas.length - personajes.length;
      const mapa = generarMapa(e.mapa, c.rng);
      const lugares = ubicacionesIniciales(personajes.length, enemigosN, mapa);
      [...lugares.personajes, ...lugares.enemigos].forEach((pos, i) =>
        Object.assign(filas[i]!, { pos_x: pos.x, pos_y: pos.y }),
      );
      const sorpresa = e.emboscan
        ? await sorprenden(
            c,
            e.emboscan,
            personajes,
            filas.flatMap((f) => {
              const m = catalogo.find((x) => x.id === f.monstruo_id);
              return m
                ? [{ id: f.id as string, nombre: f.nombre as string, datos: m.datos as DatosMonstruo }]
                : [];
            }),
          )
        : null;
      for (const f of filas)
        if (sorpresa?.quienes.has(f.id as string)) f.efectos = c.tx.json({ sorprendido: true });
      const tiradas = tirarIniciativa(bonos, c.rng);
      const luz = e.luz ?? (e.mapa === "cueva" || e.mapa === "mazmorra" ? "oscuridad" : "brillante");
      const [co] = await c.tx`insert into combate (campania_id, orden, mapa, luz, agua)
        values (${c.campaniaId}, ${filas.map((f) => f.id as string)}::uuid[], ${c.tx.json(mapa as never)}, ${luz}, ${e.bajo_el_agua}) returning id`;
      const iniciativa = new Map(tiradas.map((t) => [t.id, t.total]));
      for (const f of filas) {
        await c.tx`insert into participante ${c.tx({ ...f, combate_id: co!.id, iniciativa: iniciativa.get(f.id as string) ?? null })}`;
      }
      const conEllos = await entranLasDeTodos(c, (await cargar(c.tx, c.campaniaId, true))!);
      const combate = (await cargar(c.tx, c.campaniaId, false))!;
      await zonasQueTraen(c, combate);
      await explorarMapa(c, combate);
      for (const p of personajes)
        await pedirTirada({ ...c, privado: null }, p.id, {
          tipo: "iniciativa",
          // Prueba de Destreza: con lo de los objetos y Polivalente, y Alerta (+5).
          bono:
            (await bonoDe(c, p, { tipo: "atributo", atributo: "des" })).bono +
            (tieneRasgo(p as never, /^dote: alerta/) ? 5 : 0),
          // Instinto salvaje (bárbaro 7): ventaja. Es una prueba de Destreza: cuentan el agotamiento y las condiciones.
          modo: modoPorRasgos(p, "des", enClase(p as never, "barbaro").nivel >= 7 ? "ventaja" : "normal"),
        });
      // El jefe tiene el doble de vida: cuenta como dos de su tipo.
      const vds = e.enemigos.flatMap((x) =>
        Array<number>(x.cantidad * (x.jefe ? 2 : 1)).fill(Number(delCatalogo(x.monstruo).vd)),
      );
      return {
        pendiente: `Que tiren iniciativa ${personajes.map((p) => p.nombre).join(", ")}: ya les apareció el botón.`,
        enemigos: tiradas.map((t) => combate.participantes.get(t.id)!.nombre),
        ...(conEllos.length && { pelean_con_el_grupo: conEllos }),
        ...(sorpresa && {
          sigilo: sorpresa.texto,
          sorprendidos: sorpresa.nombres.length ? sorpresa.nombres : "nadie: los vieron venir",
        }),
        luz,
        dificultad: dificultadDe(
          personajes.map((p) => p.nivel),
          // El jefe tiene el doble de vida: cuenta como dos.
          [...vds, ...jefes.map((x) => Number(delCatalogo(x.monstruo).vd))],
        ).dificultad,
      };
    },
  ),

  herramienta(
    "armar_encuentro",
    "Arma un encuentro balanceado para el grupo con monstruos del catálogo, según la dificultad que buscás (media es un desafío justo; mortal puede matar a alguien). No empieza la pelea: devuelve los enemigos para pasarle a iniciar_combate (ahí podés marcar un jefe). Con 'de' limitalo a lo que cuadra con el lugar: monstruos ('lobo', 'goblin') o tipos ('bestia', 'humanoide', 'muerto viviente', 'gigante', 'dragón', 'infernal' para demonios y diablos, 'elemental', 'feérico', 'constructo', 'monstruosidad').",
    z.object({
      dificultad: z.enum(["facil", "media", "dificil", "mortal"]).default("media"),
      de: z
        .array(z.string().min(1))
        .max(10)
        .optional()
        .describe("Monstruos o tipos de monstruo que pueden aparecer"),
    }),
    async (c, e) => {
      // Una rana o un mueble animado no son un encuentro.
      const catalogo = await c.tx`select slug, nombre, vd, tipo from monstruo where vd > 0`;
      const niveles = (
        await c.tx`select nivel from personaje where campania_id = ${c.campaniaId} and estado <> 'muerto'`
      ).map((f) => f.nivel as number);
      if (!niveles.length) throw new ErrorHerramienta("No hay personajes jugadores para pelear.");
      const pedidos = (e.de ?? []).map(normalizar);
      const disponibles = catalogo.filter(
        (m) =>
          !pedidos.length ||
          pedidos.some((n) =>
            [normalizar(m.nombre), m.slug, normalizar(m.tipo)].some(
              (k) => k === n || `${k}s` === n || `${k}es` === n,
            ),
          ),
      );
      if (!disponibles.length)
        throw new ErrorHerramienta(
          `Nada del catálogo coincide. Tipos: ${[...new Set(catalogo.map((m) => m.tipo))].join(", ")}. Monstruos: ${catalogo.map((m) => m.nombre).join(", ")}.`,
        );
      const enc = armarEncuentro({
        niveles,
        dificultad: e.dificultad,
        disponibles: disponibles.map((m) => ({ slug: m.slug, vd: Number(m.vd) })),
        rng: c.rng,
        // iniciar_combate acepta hasta 8 de cada uno.
        maxMonstruos: 8,
      });
      const cuantos = new Map<string, number>();
      for (const m of enc.monstruos) cuantos.set(m.slug, (cuantos.get(m.slug) ?? 0) + 1);
      const quedo = dificultadDe(
        niveles,
        enc.monstruos.map((m) => m.vd),
      ).dificultad;
      return {
        enemigos: [...cuantos].map(([slug, cantidad]) => ({
          monstruo: catalogo.find((m) => m.slug === slug)!.nombre,
          cantidad,
        })),
        dificultad: quedo,
        ...(quedo !== e.dificultad && {
          nota: "Con lo que hay en el catálogo no se llega justo a esa dificultad: ajustá la cantidad o pedí otros monstruos.",
        }),
      };
    },
  ),

  herramienta(
    "atacar",
    "Ataque en el combate. Si ataca un personaje jugador, pasá en 'con' el arma o el conjuro de su hoja: el sistema pone el bono, el daño y el alcance (de un conjuro, pasá vos los dados y el tipo). Si no lo tiene o no es su turno, vuelve un error: decíselo. El jugador tira el ataque y el daño desde su panel y el resultado te llega como mensaje suyo (pedíselo en tu narración y no llames pasar_turno hasta que llegue). Si ataca un enemigo, se tira en el acto con los datos de su ficha.",
    z.object({
      atacante: z.string().min(1).describe("Quien ataca, tal como figura en el combate"),
      objetivo: z.string().min(1).describe("A quién ataca, tal como figura en el combate"),
      con: z
        .string()
        .min(1)
        .max(80)
        .optional()
        .describe(
          "Con qué ataca el personaje (obligatorio si ataca un jugador): un arma o un conjuro que tenga en su hoja, 'golpe desarmado' o 'arma improvisada' (una silla, una botella)",
        ),
      bono: z
        .number()
        .int()
        .min(-5)
        .max(20)
        .optional()
        .describe(
          "Bono de ataque de un enemigo, si no es el de su ficha. El de un personaje sale de su hoja",
        ),
      dados: dados
        .optional()
        .describe(
          "Dados de daño de un conjuro ('3d6'), o de un enemigo si no son los de su ficha. Los de las armas salen de la hoja (con una versátil a dos manos, pasá su dado: '1d10')",
        ),
      extra: z
        .object({
          por: z
            .string()
            .min(3)
            .max(60)
            .describe("El conjuro activo, objeto, dote o subclase que lo da, como figura en el estado"),
          dados: dados.optional().describe("Lo que suma al daño: '1d6'"),
          bono: z.number().int().min(-5).max(5).optional().describe("Lo que cambia al ataque"),
        })
        .optional()
        .describe(
          "Algo que se suma a este golpe: Marca del cazador (1d6 al daño), un objeto… No pongas la furia, los rasgos, las dotes, ni Bendecir, Favor divino, Arma mágica y los demás conjuros que lanzar_conjuro ya aplicó: los suma solo el sistema",
        ),
      tipo: z.enum(TIPOS_DANIO).optional(),
      modo: z.enum(["normal", "ventaja", "desventaja"]).default("normal"),
      impacto_seguro: z
        .boolean()
        .default(false)
        .describe("Pega sin tirar (solo conjuros y alientos): por ejemplo, el objetivo falló la salvación"),
      temerario: z
        .boolean()
        .default(false)
        .describe(
          "Ataque temerario del bárbaro (nivel 2+), cuerpo a cuerpo: ataca con ventaja, pero hasta su próximo turno lo atacan con ventaja",
        ),
      alcance_pies: z
        .number()
        .int()
        .min(5)
        .max(600)
        .default(ALCANCE_CUERPO_A_CUERPO)
        .describe(
          "Hasta dónde llega el ataque de un enemigo o de un arma que no es del manual: 5 cuerpo a cuerpo. El de las armas y conjuros de los personajes lo pone el sistema",
        ),
      alcance_largo_pies: z
        .number()
        .int()
        .min(10)
        .max(1000)
        .optional()
        .describe(
          "El alcance largo de ese ataque: más allá del normal se tira con desventaja (lo aplica el sistema)",
        ),
      cobertura: z
        .enum(["ninguna", "media", "tres_cuartos", "total"])
        .default("ninguna")
        .describe(
          "Cobertura que el mapa no muestra (una mesa, una carreta, una aspillera). La de las paredes y criaturas del mapa la calcula el sistema",
        ),
      segunda_arma: z
        .boolean()
        .default(false)
        .describe(
          "El ataque con la otra mano (pelear con dos armas ligeras, acción adicional): el sistema saca el modificador del daño salvo que tenga el estilo de combate con dos armas",
        ),
      a_varios: z
        .boolean()
        .default(false)
        .describe(
          "Explorador Cazador de nivel 11, con Descarga o Ataque giratorio: con una sola acción, un ataque contra cada enemigo. Pasalo en cada uno, de a un objetivo por vez",
        ),
      reaccion: z
        .boolean()
        .default(false)
        .describe(
          "Ataca con su reacción fuera de su turno (una acción preparada que se dispara): gasta la reacción de la ronda. Los ataques de oportunidad los hace solo el sistema al moverse",
        ),
    }),
    async (c, e) => {
      const co = await activo(c);
      const atacante = buscar(co, e.atacante);
      const objetivo = buscar(co, e.objetivo);
      if (!enPie(atacante) || !puedeActuar(condicionesDe(atacante)))
        throw new ErrorHerramienta(
          `${atacante.nombre} no está en condiciones de atacar${atacante.condiciones.length ? ` (${atacante.condiciones.join(", ")})` : ""}.`,
        );
      if (objetivo.estado === "muerto" || objetivo.estado === "caido")
        throw new ErrorHerramienta(`${objetivo.nombre} ya cayó.`);
      if (atacante.efectos.sorprendido) throw sorprendido(atacante);
      const turno = turnoActual(co);
      if (atacante.aliado) return atacaCriatura(c, co, atacante, objetivo, e.con);
      if (atacante.personajeId && !e.reaccion && turno.id !== atacante.id)
        throw new ErrorHerramienta(
          `Es el turno de ${turno.nombre}: ${atacante.nombre} no puede atacar hasta el suyo. Decíselo y seguí con ${turno.nombre}.`,
        );
      let lejos = atacante.pos && objetivo.pos ? distanciaPies(atacante.pos, objetivo.pos) : 0;
      // Un personaje pega con lo que tiene en su hoja y con esos números; un enemigo, con su ficha.
      const suyo = atacante.personajeId
        ? await conQueAtaca(c, await personaje(c, atacante.nombre), e, lejos)
        : null;
      // El compañero animal pega desde donde está él.
      const bicho = suyo?.companero && companeroEnPelea(co, atacante);
      const desde = bicho || atacante;
      if (bicho) {
        if (!enPie(bicho) || !puedeActuar(condicionesDe(bicho)))
          throw new ErrorHerramienta(`${bicho.nombre} no está en condiciones de atacar.`);
        lejos = desde.pos && objetivo.pos ? distanciaPies(desde.pos, objetivo.pos) : 0;
      }
      const viento = suyo && !suyo.conjuro && lejos > 10 && vientoEnMedio(co, desde, objetivo);
      if (viento)
        throw new ErrorHerramienta(
          `${viento} desvía lo que ${atacante.nombre} le tire a ${objetivo.nombre}: que ataque de otra forma.`,
        );
      if (suyo?.conjuro) {
        verQueLlega(co, atacante, objetivo, suyo.nombre);
        const pj = await personaje(c, atacante.nombre);
        const ajeno = puestoAjeno(pj as never, pj.puesto);
        if (ajeno)
          throw new ErrorHerramienta(
            `${atacante.nombre} lleva puesto algo que no sabe usar (${ajeno}): así no puede lanzar conjuros.`,
          );
      }
      if (suyo && e.impacto_seguro && !suyo.sinTirar)
        throw new ErrorHerramienta(`${suyo.nombre} no pega solo: hay que tirar el ataque.`);
      // Un conjuro de área llega más lejos que su punto de origen: sin tirar el ataque, no se mide.
      const dote = (nombre: string) => !!atacante.quien && tieneDote(atacante.quien, nombre);
      const alcance =
        suyo?.conjuro && e.impacto_seguro
          ? 1000
          : (suyo?.alcance?.normal ?? e.alcance_pies) *
            (suyo?.conjuro && dote("Francotirador de conjuros") ? 2 : 1);
      const largo = suyo?.alcance ? suyo.alcance.largo : e.alcance_largo_pies;
      verAlcance(co, desde, objetivo, largo ?? alcance);
      const base =
        suyo ??
        atacante.datos?.ataques?.find((a) => normalizar(a.nombre) === normalizar(e.con ?? "")) ??
        atacante.ataque;
      const bono = suyo ? suyo.bono + (e.extra?.bono ?? 0) : (e.bono ?? base?.bono);
      let danio = suyo?.danio ?? e.dados ?? base?.danio;
      if (suyo?.conjuro)
        danio = danioDeConjuro(await personaje(c, atacante.nombre), suyo.nombre, suyo.danio, suyo.tipo);
      const tira = suyo && !suyo.conjuro && !atacante.efectos.forma && municionDe(reconocerArma(suyo.nombre));
      if (tira) await verMunicion(c, await personaje(c, atacante.nombre), tira);
      if (bono === undefined || danio === undefined)
        throw new ErrorHerramienta(
          `Para que ataque ${atacante.nombre}, pasá el bono de ataque y los dados de daño.`,
        );
      // A distancia: desventaja más allá del alcance normal, o con un enemigo al lado que lo ve.
      const notas: string[] = [];
      const modos: Modo[] = [e.modo];
      if (largo && lejos > alcance && !(dote("Francotirador") && !suyo?.conjuro)) {
        modos.push("desventaja");
        notas.push(`a distancia larga (${lejos} pies): desventaja`);
      }
      if (!suyo?.conjuro && !e.impacto_seguro) {
        const arma = suyo?.nombre ?? base?.nombre ?? "";
        const aDistancia = alcance > 10;
        if (co.agua && aDistancia && lejos > alcance)
          throw new ErrorHerramienta(
            `Bajo el agua, más allá de ${alcance} pies ese ataque falla siempre (${objetivo.nombre} está a ${lejos}): que se acerque.`,
          );
        if (modoEnElAgua(co, desde, arma, aDistancia) === "desventaja") {
          modos.push("desventaja");
          notas.push("bajo el agua esa arma no sirve bien: desventaja");
        }
        if (reconocerArma(arma)?.nombre === "Lanza de caballería" && lejos <= ALCANCE_CUERPO_A_CUERPO) {
          modos.push("desventaja");
          notas.push("la lanza de caballería es incómoda a 5 pies: desventaja");
        }
      }
      if (alcance > 10 && !e.impacto_seguro && !atacante.efectos.escondido && !dote("Experto en ballestas")) {
        const alLado = [...co.participantes.values()].find(
          (x) =>
            esEnemigo(x) !== esEnemigo(atacante) &&
            enPie(x) &&
            puedeActuar(condicionesDe(x)) &&
            !!x.pos &&
            !!atacante.pos &&
            distanciaPies(x.pos, atacante.pos) <= ALCANCE_CUERPO_A_CUERPO,
        );
        if (alLado) {
          modos.push("desventaja");
          notas.push(`ataca a distancia con ${alLado.nombre} al lado: desventaja`);
        }
      }
      // Francotirador, y Francotirador de conjuros: la cobertura que no es total no les molesta.
      const apunta = alcance > 10 && dote(suyo?.conjuro ? "Francotirador de conjuros" : "Francotirador");
      const cubre = coberturaDe(co, desde, objetivo, e.cobertura) * (apunta ? 0 : 1);
      if (cubre) notas.push(`${objetivo.nombre} tiene cobertura: +${cubre} a su CA`);
      // Un conjuro con la reacción ya la gastó al lanzarlo.
      if (e.reaccion && !(suyo?.conjuro && atacante.reaccion)) {
        await gastarReaccion(c, atacante);
        notas.push("usa su reacción");
      }
      if (atacante.personajeId) {
        const pj = await personaje(c, atacante.nombre);
        const preparada = efectosDe(pj).preparada;
        // Sin acción preparada, solo pegan con la reacción quienes tienen un rasgo o una dote que lo permite.
        const puede = [pj.subclase, ...((pj.rasgos as string[]) ?? [])].some((r) =>
          /represalia|centinela|asesino de magos|contraataque|azote de gigantes|alma de venganza|oportunista/i.test(
            r ?? "",
          ),
        );
        // Ordenar ataque: el aliado pega con su reacción y ese dado.
        const ordenado = !!efectosDe(pj).dado_danio;
        if (e.reaccion && turno.id !== atacante.id && !preparada && !suyo?.conjuro && !puede && !ordenado)
          throw new ErrorHerramienta(
            `${atacante.nombre} no preparó ninguna acción: no puede atacar fuera de su turno (es el de ${turno.nombre}).`,
          );
        if (e.reaccion && preparada) {
          const ef = { ...efectosDe(pj) };
          delete ef.preparada;
          await guardarEfectos(c, pj.id, ef);
          atacante.efectos = ef;
        }
        const golpe = e.reaccion
          ? null
          : await contarGolpe(c, co, pj, suyo!, { ...e, objetivoId: objetivo.id });
        if (golpe?.nota) notas.push(golpe.nota);
        if (golpe?.danio) danio = golpe.danio;
        // Con la otra mano, el daño va sin el modificador (salvo el estilo de combate con dos armas).
        const conEstilo = (pj.rasgos as string[]).some((r) =>
          /combate con dos armas|two.weapon fighting/i.test(r),
        );
        if (e.segunda_arma && !conEstilo) {
          const sin = danio.replace(/\s*\+\s*\d+\s*$/, "");
          if (sin !== danio) notas.push("segunda arma: sin el modificador al daño");
          danio = sin;
        }
        // Luchador a dos armas: con una en cada mano, +1 a la CA.
        if (e.segunda_arma && dote("Luchador a dos armas") && !atacante.efectos.dos_armas)
          await guardarEfectosDe(c, atacante, {
            ...efectosDe(await personaje(c, pj.nombre)),
            dos_armas: true,
          });
        if (e.extra) {
          await verExtra(c, pj, e.extra.por);
          if (e.extra.dados) danio = `${danio}+${e.extra.dados.replace(/\s/g, "")}`;
          notas.push(`suma ${e.extra.por}`);
        }
        // Alguien lo ayudó contra este objetivo: ventaja.
        if (await usarAyuda(c, pj.id, objetivo.id)) {
          modos.push("ventaja");
          notas.push("lo ayudaron: ventaja");
        }
        const pedido = await pedidoDeAtaque(c, co, atacante, objetivo, {
          bono,
          danio,
          con: suyo!.nombre,
          ...(golpe?.golpe && { golpe: golpe.golpe }),
          tipo: suyo!.tipo,
          modo: combinarModos(...modos),
          cuerpoACuerpo: alcance <= 10 && !suyo!.conjuro,
          cobertura: cubre,
          seguro: e.impacto_seguro,
          temerario: e.temerario,
          conjuro: !!suyo!.conjuro,
          magica: suyo!.magica,
          municion: !!tira,
          ...(bicho && { desde: bicho }),
        });
        await pedirTirada(c, atacante.personajeId, pedido);
        return {
          pendiente: true,
          atacante: atacante.nombre,
          tirada: textoPedido(pedido),
          ...(notas.length && { notas }),
          nota: "Tira el jugador desde su panel. Pedíselo y terminá la narración; el resultado te llega como mensaje suyo.",
        };
      }
      const r = await resolver(c, co, atacante.nombre, objetivo, {
        bono,
        danio,
        tipo: e.tipo ?? base?.tipo ?? "contundente",
        modo: modoContra(co, atacante, objetivo, combinarModos(...modos)),
        seguro: e.impacto_seguro,
        cobertura: cubre,
        pegado: lejos <= ALCANCE_CUERPO_A_CUERPO,
      });
      const fin = await verFin(c, co);
      return { ...r, ...(notas.length && { notas }), ...(fin && { fin }) };
    },
  ),

  herramienta(
    "mover",
    "Mueve en la grilla a quien tiene el turno, con el movimiento que le queda (su velocidad por turno). Pasá 'hacia' para que se acerque a alguien (queda al lado si le alcanza) o 'a' con una casilla como 'C4'. Los jugadores también mueven su ficha solos desde el panel; los enemigos se mueven solos en pasar_turno.",
    z.object({
      quien: z
        .string()
        .min(1)
        .describe("Quien se mueve, tal como figura en el combate (el que tiene el turno)"),
      hacia: z.string().min(1).optional().describe("Nombre de alguien del combate al que se acerca"),
      a: z
        .string()
        .regex(/^[A-Za-z]\d{1,2}$/, "Una casilla como 'C4'")
        .optional()
        .describe("Casilla de destino, por ejemplo 'C4' (columna en letra, fila en número)"),
      correr: z
        .boolean()
        .default(false)
        .describe(
          "Usa su acción para correr: el doble de movimiento en este turno (queda para el resto del turno)",
        ),
    }),
    async (c, e) => {
      const co = await activo(c);
      const p = buscar(co, e.quien);
      const turno = co.participantes.get(co.orden[co.indice]!)!;
      if (p.id !== turno.id)
        throw new ErrorHerramienta(
          `Ahora es el turno de ${turno.nombre}: solo se mueve quien tiene el turno.`,
        );
      if (!enPie(p)) throw new ErrorHerramienta(`${p.nombre} no está en condiciones de moverse.`);
      if (!p.pos) throw new ErrorHerramienta("Este combate empezó sin grilla: narrá el movimiento.");
      if (p.personajeId && (await debeSalvar(c.tx, p.personajeId)))
        throw new ErrorHerramienta(`${p.nombre} primero tira la salvación que tiene pendiente: esperala.`);
      if (!e.hacia === !e.a)
        throw new ErrorHerramienta("Pasá 'hacia' (alguien) o 'a' (una casilla), uno de los dos.");
      const levantarseCuesta = costoDeLevantarse(p);
      if (e.correr && p.personajeId) {
        // La carrera queda guardada para el resto del turno, y es su acción (montado, la hace el animal).
        const pj = await personaje(c, p.nombre);
        if (!efectosDe(pj).montura?.montado) await gastarAccion(c, pj, "correr");
        const ef = efectosDe(pj);
        const antes = ef.carrera?.turno === claveTurno(co) ? ef.carrera : {};
        p.efectos = { ...ef, carrera: { ...antes, turno: claveTurno(co), accion: true } };
        await guardarEfectos(c, pj.id, p.efectos);
      }
      // Los enemigos no guardan efectos: su carrera vale para este movimiento.
      const quedan = restantes(co, p) + (e.correr && !p.personajeId ? p.velocidad : 0);
      if (sinVelocidad(condicionesDe(p)))
        throw new ErrorHerramienta(`${p.nombre} no se puede mover: está ${p.condiciones.join(", ")}.`);
      let hasta: Casilla;
      if (e.hacia) {
        const objetivo = buscar(co, e.hacia);
        if (!objetivo.pos) throw new ErrorHerramienta(`${objetivo.nombre} no está en la grilla.`);
        hasta = pasoHacia(p.pos, objetivo.pos, quedan, ocupadas(co, p), co.mapa, genteDe(co, p));
        if (hasta.x === p.pos.x && hasta.y === p.pos.y)
          throw new ErrorHerramienta(
            distanciaPies(p.pos, objetivo.pos) <= ALCANCE_CUERPO_A_CUERPO
              ? `${p.nombre} ya está al lado de ${objetivo.nombre}.`
              : `A ${p.nombre} no le queda movimiento en este turno.`,
          );
      } else {
        const letra = e.a!.toUpperCase().charCodeAt(0) - 65;
        hasta = { x: letra, y: Number(e.a!.slice(1)) - 1 };
      }
      const temido = seLeAcerca(co, p, hasta);
      if (temido)
        throw new ErrorHerramienta(
          `${p.nombre} está asustado de ${temido.nombre} y lo ve: no se le puede acercar por su voluntad.`,
        );
      let costo: number;
      try {
        costo = validarMovimiento({
          desde: p.pos,
          hasta,
          restantes: quedan,
          ocupadas: ocupadas(co, p),
          mapa: co.mapa,
          gente: genteDe(co, p),
        });
      } catch (err) {
        if (err instanceof ErrorReglas) throw new ErrorHerramienta(err.message);
        throw err;
      }
      await levantarse(c, p);
      const { reacciones } = await caminar(c, co, p, hasta);
      const deZonas = (reacciones as { zona?: string }[]).filter((r) => r.zona);
      const golpes = reacciones.filter((r) => !deZonas.includes(r as never));
      const llego = p.pos!;
      const fin = reacciones.length ? await verFin(c, co) : null;
      const cerca = [...co.participantes.values()]
        .filter(
          (o) => o.id !== p.id && o.pos && enPie(o) && distanciaPies(llego, o.pos) <= ALCANCE_CUERPO_A_CUERPO,
        )
        .map((o) => o.nombre);
      return {
        quien: p.nombre,
        ...(levantarseCuesta && { se_levanto: `pararse le costó ${levantarseCuesta} pies` }),
        a: nombreCasilla(llego),
        ...((llego.x !== hasta.x || llego.y !== hasta.y) && {
          no_llego: `${enPie(p) ? "se frenó" : "cayó"} en ${nombreCasilla(llego)}, antes de llegar`,
        }),
        pies: costo,
        le_quedan: Math.max(0, quedan - costo),
        cuerpo_a_cuerpo_con: cerca,
        ...(golpes.length && { ataques_de_oportunidad: golpes }),
        ...(deZonas.length && { conjuros_en_el_mapa: deZonas.map((r) => r.zona) }),
        ...(fin && { fin }),
      };
    },
  ),

  herramienta(
    "condicion",
    "Pone o saca una condición del SRD (envenenado, derribado, asustado…) a un personaje jugador, en cualquier momento, o a un enemigo del combate. Cuentan solas en los ataques (ventaja o desventaja) y un enemigo incapacitado, aturdido, paralizado o petrificado pierde sus turnos. Sacala cuando se termine (se levanta, se le pasa el veneno). El descanso largo saca las de los personajes. A quien va montado, antes de derribarlo pedile una salvación de Destreza CD 10: si la pasa sigue arriba; si no, se cae de la montura.",
    z.object({
      quien: z.string().min(1).describe("Personaje o enemigo, tal como figura"),
      condicion: z
        .enum(CONDICIONES)
        .describe(
          "inconsciente: dormido por un conjuro o un veneno (un golpe lo despierta), no caído a 0 PV",
        ),
      poner: z.boolean().default(true).describe("false para sacarla"),
    }),
    async (c, e) => {
      const co = await cargar(c.tx, c.campaniaId, true);
      const enemigo =
        co &&
        [...co.participantes.values()].find(
          (p) => !p.personajeId && normalizar(p.nombre) === normalizar(e.quien),
        );
      const fila = enemigo ? null : await personaje(c, e.quien);
      if (e.poner && enemigo?.datos?.inmune_condiciones?.includes(e.condicion))
        throw new ErrorHerramienta(`${enemigo.nombre} no puede quedar ${e.condicion}: es inmune.`);
      const antes: string[] = enemigo ? enemigo.condiciones : fila!.condiciones;
      const despues = e.poner
        ? [...new Set([...antes, e.condicion])]
        : antes.filter((x) => x !== e.condicion);
      if (enemigo) await c.tx`update participante set condiciones = ${despues} where id = ${enemigo.id}`;
      else
        await c.tx`update personaje set condiciones = ${despues}, updated_at = now() where id = ${fila!.id}`;
      const nombre = enemigo?.nombre ?? fila!.nombre;
      // Si no puede actuar, pierde la concentración.
      const suelta = e.poner && !puedeActuar([e.condicion]) ? (fila?.concentracion as string | null) : null;
      if (suelta) await c.tx`update personaje set concentracion = null where id = ${fila!.id}`;
      // El derribado se cae de su montura.
      const ef = fila ? efectosDe(fila) : {};
      if (fila && e.poner && e.condicion === "derribado" && ef.montura?.montado)
        await guardarEfectos(c, fila.id, { ...ef, montura: { ...ef.montura, montado: false } });
      await c.tx`insert into evento (campania_id, tipo, actor, datos) values (${c.campaniaId}, 'condicion',
        ${fila?.id ?? "dm"}, ${c.tx.json({ texto: `${nombre} ${e.poner ? "queda" : "ya no está"} ${e.condicion}${suelta ? ` y pierde la concentración en ${suelta}` : ""}` })})`;
      return { quien: nombre, condiciones: despues, ...(suelta && { pierde_la_concentracion_en: suelta }) };
    },
  ),

  herramienta(
    "luz",
    "Prende o apaga lo que alumbra (antorcha, linterna, vela o el conjuro Luz) que lleva un personaje o, en combate, un enemigo (el sistema gasta la antorcha, la vela o el aceite, y se apagan solos cuando pasan las horas de un descanso o un viaje); o cambia la luz del lugar del combate (se apagan las antorchas de la sala, se nubla la luna). Con eso el sistema calcula qué ve el grupo en el mapa y quién ve a quién: atacar a quien no se ve es con desventaja, y al que no ve a su atacante le pegan con ventaja.",
    z.object({
      quien: z.string().min(1).optional().describe("El personaje o el enemigo que la prende o la apaga"),
      fuente: z
        .enum([...(Object.keys(FUENTES_DE_LUZ) as FuenteDeLuz[]), "ninguna"])
        .optional()
        .describe("Qué prende; ninguna para apagar lo que tenía"),
      ambiente: z.enum(LUCES).optional().describe("Solo en combate: la nueva luz del lugar"),
    }),
    async (c, e) => {
      if (!e.ambiente && !(e.quien && e.fuente))
        throw new ErrorHerramienta("Pasá quien y fuente, o ambiente (o las dos cosas).");
      let co = await cargar(c.tx, c.campaniaId, true);
      const textos: string[] = [];
      if (e.ambiente) {
        if (!co) throw new ErrorHerramienta("La luz del lugar es del combate: fuera de él, narrala.");
        await c.tx`update combate set luz = ${e.ambiente} where id = ${co.id}`;
        textos.push(`La luz del lugar queda ${e.ambiente === "oscuridad" ? "a oscuras" : e.ambiente}`);
      }
      if (e.quien && e.fuente) {
        const fuente = e.fuente === "ninguna" ? null : e.fuente;
        const enemigo =
          co &&
          [...co.participantes.values()].find(
            (p) => !p.personajeId && normalizar(p.nombre) === normalizar(e.quien!),
          );
        if (enemigo) {
          await c.tx`update participante set luz = ${fuente} where id = ${enemigo.id}`;
          textos.push(
            fuente
              ? `${enemigo.nombre} alumbra con ${FUENTES_DE_LUZ[fuente].nombre}`
              : `${enemigo.nombre} apaga su luz`,
          );
        } else {
          const p = await personaje(c, e.quien);
          const quedan = fuente ? await encender(c, p, fuente) : null;
          if (!fuente) {
            const ef = { ...efectosDe(p) };
            delete ef.luz;
            await guardarEfectos(c, p.id, ef);
          }
          textos.push(
            fuente
              ? `${p.nombre} alumbra con ${FUENTES_DE_LUZ[fuente].nombre}${quedan === null ? "" : ` (le quedan ${quedan})`}`
              : `${p.nombre} apaga su luz`,
          );
        }
      }
      if (co) {
        co = (await cargar(c.tx, c.campaniaId, true))!;
        await explorarMapa(c, co);
      }
      await c.tx`insert into evento (campania_id, tipo, actor, datos) values (${c.campaniaId}, 'luz', 'dm',
        ${c.tx.json({ texto: textos.join(" · ") })})`;
      return { hecho: textos, ...(co && { luz_del_lugar: co.luz }) };
    },
  ),

  herramienta(
    "pasar_turno",
    "Termina el turno actual del combate. Los enemigos que siguen juegan solos (eligen a quién atacar y se tiran sus ataques); devuelve lo que hicieron y de qué personaje es el turno ahora. Narrá lo que hicieron. Si el turno es de un enemigo (recién se tiró la iniciativa), lo juega.",
    z.object({}),
    async (c) => {
      const co = await activo(c);
      const turno = turnoActual(co);
      if (await hayReaccionQueEspera(c))
        throw new ErrorHerramienta(
          "Alguien cayó y todavía puede usar su reacción: ya le apareció el botón, esperá lo que haga.",
        );
      const [falta] =
        await c.tx`select tipo = 'muerte' as muerte from tirada where personaje_id = ${turno.personajeId}
        and ((estado = 'pendiente' and tipo = 'muerte') or (estado in ('pendiente', 'espera') and datos ? 'traba'))`;
      if (falta)
        throw new ErrorHerramienta(
          `${turno.nombre} todavía no tiró su salvación${falta.muerte ? " de muerte" : ""}: ya le apareció el botón, esperá su resultado.`,
        );
      // Con la iniciativa recién tirada, el primero todavía no jugó.
      return hastaUnJugador(
        c,
        co,
        !turno.personajeId ? !!turno.efectos.jugo : !co.recienOrdenado && !pierdeElTurno(turno),
      );
    },
  ),

  herramienta(
    "terminar_combate",
    "Termina el combate sin que caigan todos: huyeron, se rindieron o se negoció. Si caen todos los enemigos o todos los personajes, termina solo.",
    z.object({ motivo: z.string().min(1).max(200) }),
    async (c, e) => {
      const co = await activo(c);
      await c.tx`update combate set estado = 'terminado', updated_at = now() where id = ${co.id}`;
      await cancelarAtaques(c);
      await recuperarMuniciones(c);
      await terminarEfectosDeCombate(c, co);
      return { terminado: true, motivo: e.motivo };
    },
  ),
];

/** Lo que tiene que existir para que valga un ataque o un daño que el jugador tira ahora. */
async function objetivoEnPie(c: Contexto, p: { objetivoId: string; objetivo: string }) {
  const co = await activo(c);
  const objetivo = co.participantes.get(p.objetivoId);
  if (!objetivo || !enPie(objetivo)) throw new ErrorHerramienta(`${p.objetivo} ya no está en pie.`);
  return { co, objetivo };
}

/** El jugador tira el ataque que le pidió el DM. Si pega, le queda pendiente el daño. */
export async function tirarAtaque(
  c: Contexto,
  pj: Record<string, unknown>,
  p: Extract<Pedido, { tipo: "ataque" }>,
) {
  const { co, objetivo } = await objetivoEnPie(c, p);
  const ca = objetivo.ca + (p.cobertura ?? 0);
  const yo = [...co.participantes.values()].find((x) => x.personajeId === pj.id);
  if (p.municion) await gastarMunicion(c, pj, municionDe(reconocerArma(p.con ?? ""))!);
  // Asesinar: a un sorprendido, todo golpe es crítico.
  const asesina = !!objetivo.efectos.sorprendido && tieneSubclase(pj as never, "picaro", "Asesino", 3);
  const r = resolverAtaque({
    bonoAtaque: p.bono,
    ca,
    rng: c.rng,
    modo: p.modo,
    criticoDesde: p.criticoDesde,
    criticoAutomatico:
      asesina ||
      criticoAutomatico(
        condicionesDe(objetivo),
        p.pegado ??
          (!yo?.pos || !objetivo.pos || distanciaPies(yo.pos, objetivo.pos) <= ALCANCE_CUERPO_A_CUERPO),
      ),
    afortunado: esMediano((pj.raza as string) ?? ""),
  });
  if (r.impacta) {
    const { objetivoId, objetivo: nombre, danio, tipoDanio, con } = p;
    // Centinela: el que se iba se queda donde recibió el golpe.
    const frena = p.frena;
    if (frena && objetivo.pos && !ocupadas(co, objetivo).some((x) => x.x === frena.x && x.y === frena.y))
      await moverA(c, co, objetivo, frena, 0);
    // Acechador: recién lo ven cuando pega.
    if (yo?.efectos.escondido) {
      const ef = { ...efectosDe(pj) };
      delete ef.escondido;
      await guardarEfectosDe(c, yo, ef);
      pj.efectos = ef;
    }
    // Golpe arcano (Caballero arcano 10): salva con desventaja contra su próximo conjuro.
    if (!buscarConjuro(con ?? "") && tieneSubclase(pj as never, "guerrero", "Caballero arcano", 10))
      await guardarEfectosDe(c, objetivo, { ...objetivo.efectos, golpe_arcano: pj.id as string });
    // Crítico brutal: dados del arma de más, que no se duplican.
    // (y uno más el semiorco, con sus Ataques salvajes).
    const brutal =
      r.critico && p.cuerpoACuerpo
        ? golpesDe(pj as never).brutal + (esSemiorco((pj.raza as string) ?? "") ? 1 : 0)
        : 0;
    const dadoArma = /(\d*)d(\d+)/.exec(danio);
    await pedirTirada(c, pj.id as string, {
      tipo: "danio",
      objetivoId,
      objetivo: nombre,
      ...(con && { con }),
      danio,
      tipoDanio,
      critico: r.critico,
      ...(!p.magica && { comun: true }),
      total: r.tirada.total,
      extras: extrasDelGolpe(co, pj, p, objetivo),
      ...(brutal && dadoArma && { sinDoblar: `${brutal}d${dadoArma[2]}` }),
    });
  }
  return { tirada: r.tirada, ca, impacta: r.impacta, critico: r.critico };
}

/** El ataque furtivo es con un arma sutil o a distancia: ni a puñetazos, ni con un hacha, ni con un conjuro. */
function sirveParaElFurtivo(con: string) {
  const arma = reconocerArma(con);
  if (arma) return arma.atributo === "fino" || !!arma.largo;
  return !/desarmad|improvisad/i.test(con) && !buscarConjuro(con);
}

/**
 * Lo que el jugador puede sumar al daño de un golpe que pegó: ataque furtivo (con ventaja o con un aliado al lado
 * del objetivo), castigo divino (cuerpo a cuerpo, un espacio por nivel), asesino de colosos (si el objetivo ya
 * estaba herido) y golpe divino; los de una vez por turno, si no los usó en este turno.
 */
function extrasDelGolpe(
  co: Combate,
  pj: Record<string, unknown>,
  p: Extract<Pedido, { tipo: "ataque" }>,
  objetivo: Participante,
): Extra[] {
  const clases = pj as unknown as ConClases;
  const picaro = enClase(clases, "picaro").nivel;
  const explorador = enClase(clases, "explorador");
  const clerigo = enClase(clases, "clerigo");
  const usado = (id: string) => efectosDe(pj).una_vez?.[id] === claveTurno(co);
  const yo = [...co.participantes.values()].find((x) => x.personajeId === pj.id);
  const aliadoAlLado = [...co.participantes.values()].some(
    (x) =>
      !esEnemigo(x) &&
      enPie(x) &&
      x !== yo &&
      !!x.pos &&
      !!objetivo.pos &&
      distanciaPies(x.pos, objetivo.pos) <= ALCANCE_CUERPO_A_CUERPO,
  );
  const extras: Extra[] = [];
  const conjuro = !!buscarConjuro(p.con ?? "");
  if (efectosDe(pj).fauces && p.con === "Golpe desarmado" && quedan(pj, "ki"))
    extras.push({
      id: "fauces",
      texto: "Fauces de la serpiente de fuego (+1d10; gasta 1 de ki)",
      dados: "1d10",
      recurso: "ki",
    });
  // El dado de una finta, un contraataque o una orden, que ya gastó.
  const guardado = efectosDe(pj).dado_danio;
  if (guardado && !conjuro)
    extras.push({
      id: "dado_guardado",
      texto: `${guardado.por} (+1d${guardado.caras})`,
      dados: `1d${guardado.caras}`,
    });
  // Las maniobras que se deciden al pegar: una por golpe.
  const dado = superioridad(pj as never);
  if (dado && !conjuro && quedan(pj, "superioridad"))
    for (const [nombre, m] of Object.entries(MANIOBRAS_DE_GOLPE))
      if (
        eligio(pj as never, "Maniobra", nombre) &&
        (p.cuerpoACuerpo || !/arremetida|barrido/.test(nombre)) &&
        (nombre !== "Ataque de barrido" || vecinoDe(co, objetivo))
      )
        extras.push({
          id: `maniobra_${nombre}`,
          texto: `${nombre} (${nombre === "Ataque de barrido" ? "" : "+"}1d${dado.caras}; ${m.que})`,
          dados: nombre === "Ataque de barrido" ? "0" : `1d${dado.caras}`,
          recurso: "superioridad",
        });
  // Rayo abrasador: lo que suma su subclase va en un solo rayo, el que elija.
  const potencia = p.con && enUnSoloRayo(p.con) ? sumaDeConjuro(pj, p.con, p.tipoDanio) : 0;
  if (potencia && !usado("conjuro_potenciado"))
    extras.push({
      id: "conjuro_potenciado",
      texto: `Potenciar este rayo (+${potencia}, uno solo por lanzamiento)`,
      dados: `${potencia}`,
    });
  if (tieneDote(pj as never, "Atacante salvaje") && p.cuerpoACuerpo && !usado("atacante_salvaje"))
    extras.push({
      id: "atacante_salvaje",
      texto: "Atacante salvaje: tirás dos veces los dados del arma y vale lo mejor",
      dados: "0",
    });
  if (
    tieneSubclase(clases, "clerigo", "Dominio de la Tempestad", 2) &&
    ["trueno", "relampago"].includes(p.tipoDanio) &&
    quedan(pj, "canalizar_divinidad")
  )
    extras.push({
      id: "ira_destructiva",
      texto: "Ira destructiva: el daño máximo (gasta Canalizar divinidad)",
      dados: "0",
      recurso: "canalizar_divinidad",
    });
  if (
    efectosDe(pj).furia &&
    p.cuerpoACuerpo &&
    eligio(pj as never, "Sintonía", "Lobo") &&
    !objetivo.condiciones.includes("derribado")
  )
    extras.push({ id: "sintonia_lobo", texto: "Lobo: lo tumbás con tu acción adicional", dados: "0" });
  if (
    picaro > 0 &&
    !usado("ataque_furtivo") &&
    sirveParaElFurtivo(p.con ?? "") &&
    p.modo !== "desventaja" &&
    (p.modo === "ventaja" || aliadoAlLado)
  )
    extras.push({
      id: "ataque_furtivo",
      texto: `Ataque furtivo (+${dadosFurtivo(picaro)})`,
      dados: dadosFurtivo(picaro),
    });
  if (enClase(clases, "paladin").nivel >= 2 && p.cuerpoACuerpo) {
    const espacios = espaciosDe(clases, pj.espacios_conjuro as never);
    for (const [n, e] of Object.entries(espacios))
      if (e.usados < e.max) {
        const d = dadosCastigo(Number(n), esMaldito(objetivo));
        extras.push({
          id: `castigo_${n}`,
          texto: `Castigo divino con un espacio de nivel ${n} (+${d} radiante)`,
          dados: d,
        });
      }
  }
  if (explorador.nivel >= 3 && explorador.srd && !usado("asesino_de_colosos") && objetivo.pv < objetivo.pvMax)
    extras.push({ id: "asesino_de_colosos", texto: "Asesino de colosos (+1d8)", dados: "1d8" });
  const divino = clerigo.srd
    ? "radiante"
    : Object.entries(GOLPES_DIVINOS).find(([s]) => tieneSubclase(clases, "clerigo", s))?.[1];
  if (clerigo.nivel >= 8 && divino && !conjuro && !usado("golpe_divino")) {
    const d = clerigo.nivel >= 14 ? "2d8" : "1d8";
    extras.push({ id: "golpe_divino", texto: `Golpe divino (+${d} ${divino})`, dados: d });
  }
  return extras;
}

/** Qué daño suma el Golpe divino de cada dominio (el de la Vida, radiante; el de la Luz y el Conocimiento no lo tienen). */
const GOLPES_DIVINOS: Record<string, string> = {
  "Dominio de la Guerra": "de tu arma",
  "Dominio de la Naturaleza": "de frío, fuego o relámpago",
  "Dominio de la Superchería": "de veneno",
  "Dominio de la Tempestad": "de trueno",
};

/** Otro enemigo en pie pegado a ese. */
export const vecinoDe = (co: Combate, o: Participante) =>
  [...co.participantes.values()].find(
    (x) =>
      x !== o &&
      esEnemigo(x) === esEnemigo(o) &&
      enPie(x) &&
      !!x.pos &&
      !!o.pos &&
      distanciaPies(x.pos, o.pos) <= ALCANCE_CUERPO_A_CUERPO,
  );

/**
 * Lo que el jugador puede sumar a la tirada de ataque: Ataque de precisión, Impacto guiado, y el -5 al ataque por
 * +10 al daño de Francotirador y Gran experto en armas.
 */
function extrasDelAtaque(
  pj: Record<string, unknown>,
  a: { con?: string; conjuro?: boolean; cuerpoACuerpo: boolean },
): Extra[] {
  const extras: Extra[] = [];
  const p = pj as never;
  const dado = superioridad(p);
  if (dado && !a.conjuro && eligio(p, "Maniobra", "Ataque de precisión") && quedan(pj, "superioridad"))
    extras.push({
      id: "maniobra_Ataque de precisión",
      texto: `Ataque de precisión (+1d${dado.caras} para pegar)`,
      dados: `1d${dado.caras}`,
      recurso: "superioridad",
    });
  if (tieneSubclase(p, "clerigo", "Dominio de la Guerra", 2) && quedan(pj, "canalizar_divinidad"))
    extras.push({
      id: "impacto_guiado",
      texto: "Impacto guiado (+10 para pegar; gasta Canalizar divinidad)",
      dados: "10",
      recurso: "canalizar_divinidad",
    });
  const arma = a.conjuro ? null : reconocerArma(a.con ?? "");
  if (
    arma &&
    ((arma.largo && tieneDote(p, "Francotirador")) ||
      (arma.pesada && a.cuerpoACuerpo && tieneDote(p, "Gran experto en armas")))
  )
    extras.push({
      id: "golpe_arriesgado",
      texto: "Arriesgarte: -5 para pegar y +10 al daño",
      dados: "0",
      ajuste: { bono: -5, danio: 10 },
    });
  return extras;
}

/** Adepto elemental: ese conjuro hace el daño que eligió. */
export const esAdepto = (pj: Record<string, unknown>, con: string | undefined, tipo: string) =>
  !!buscarConjuro(con ?? "") &&
  ((pj.rasgos as string[] | null) ?? []).some(
    (x) => x.startsWith("Elemento: ") && normalizar(x.slice("Elemento: ".length)) === normalizar(tipo),
  );

/** De dónde sale el daño: los dados que salieron y lo que se suma siempre, por cada cosa que aporta. */
export type ParteDanio = { por: string | null; dados: { caras: number; valor: number }[]; fijo: number };

/**
 * El jugador tira el daño de su ataque, con lo que eligió sumar. Devuelve la cuenta, cómo quedó el objetivo y si
 * terminó el combate.
 */
export async function tirarDanioPedido(
  c: Contexto,
  pj: Record<string, unknown>,
  p: Extract<Pedido, { tipo: "danio" }>,
  extras: { id: string; por: string; dados: string }[] = [],
) {
  const { co, objetivo } = await objetivoEnPie(c, p);
  const con = (id: string) => extras.some((x) => x.id === id);
  // Ira destructiva: cada dado sale en su cara más alta. Adepto elemental: los 1 cuentan como 2.
  const adepto = esAdepto(pj, p.con, p.tipoDanio);
  const valor = (d: { caras: number; valor: number }) =>
    con("ira_destructiva") ? { ...d, valor: d.caras } : adepto && d.valor === 1 ? { ...d, valor: 2 } : d;
  const sacar = (x: { dados: string; critico: boolean }) => tirar(x.dados, c.rng, { critico: x.critico });
  const partes: ParteDanio[] = [
    { por: null, dados: p.danio, critico: p.critico },
    ...extras.map((x) => ({ ...x, critico: p.critico })),
    ...(p.sinDoblar ? [{ por: "Crítico brutal", dados: p.sinDoblar, critico: false }] : []),
  ].map((x, i) => {
    let t = sacar(x);
    if (i === 0 && con("atacante_salvaje")) {
      const otra = sacar(x);
      if (otra.total > t.total) t = otra;
    }
    return { por: x.por, dados: t.dados.map(valor), fijo: t.modificador };
  });
  const danio = Math.max(
    0,
    partes.reduce((n, x) => n + x.fijo + x.dados.reduce((s, d) => s + d.valor, 0), 0),
  );
  const { doble, notas } = await efectosDelGolpe(c, co, pj, objetivo, p, extras);
  const r = await daniar(c, co, objetivo, danio * (doble ? 2 : 1), p.tipoDanio, p.critico, adepto, {
    comun: p.comun,
  });
  const turno = claveTurno(co);
  const fin = await verFin(c, co);
  return {
    partes,
    danio: r.danio,
    /** Lo que hacía antes de sus defensas, si cambió ("resiste", "inmune", "vulnerable"). */
    defensa:
      r.danio === danio
        ? null
        : `${r.danio === 0 ? "inmune" : r.danio > danio ? "vulnerable" : "resiste"}: ${danio} sin ajustar`,
    turno,
    notas,
    fase: r.fase,
    estado: esEnemigo(objetivo) ? pvAproximado(objetivo.pv, objetivo.pvMax) : objetivo.estado,
    fin,
  };
}

/** El personaje del jugador y su combate, si es su turno y se puede mover. */
async function miTurno(tx: TransactionSql, perfilId: string, codigoSala: string) {
  const [pj] = await tx`select p.id, p.campania_id from personaje p join campania c on c.id = p.campania_id
    where c.codigo_sala = ${codigoSala} and c.deleted_at is null and p.perfil_id = ${perfilId}
      and p.estado <> 'muerto'`;
  if (!pj) throw new ErrorSala("Todavía no tenés personaje en esta sala.");
  const co = await cargar(tx, pj.campania_id, true);
  if (!co) throw new ErrorSala("No hay ningún combate en curso.");
  if (co.faltanIniciativa) throw new ErrorSala("La pelea empieza cuando todos tiren iniciativa.");
  const turno = turnoActual(co);
  if (turno.personajeId !== pj.id) throw new ErrorSala(`Es el turno de ${turno.nombre}: esperá el tuyo.`);
  if (!enPie(turno)) throw new ErrorSala("Ahora no podés moverte.");
  if (turno.efectos.sorprendido)
    throw new ErrorSala("Te tomaron por sorpresa: en este turno no podés moverte.");
  if (sinVelocidad(condicionesDe(turno)))
    throw new ErrorSala(`No te podés mover: estás ${turno.condiciones.join(", ")}.`);
  if (await debeSalvar(tx, pj.id)) throw new ErrorSala("Primero tirá la salvación que tenés pendiente.");
  return { pj, co, turno };
}

/** Entró en algo que lo puede atrapar y todavía no tiró: no sigue hasta saberlo. */
const debeSalvar = async (q: Contexto["tx"], personajeId: string) =>
  (
    await q`select 1 from tirada where personaje_id = ${personajeId} and tipo = 'salvacion'
      and estado in ('pendiente', 'espera') and datos->'dura' ? 'zona' limit 1`
  ).length > 0;

/** El jugador derribado se para donde está, en su turno, sin caminar. */
export async function levantarMiFicha(perfilId: string, codigoSala: string): Promise<string> {
  return db().begin(async (tx) => {
    const { pj, co, turno } = await miTurno(tx, perfilId, codigoSala);
    let costo: number;
    try {
      costo = await pararse({ tx, campaniaId: pj.campania_id, rng: rngDelSistema }, co, turno);
    } catch (e) {
      if (e instanceof ErrorHerramienta) throw new ErrorSala(e.message);
      throw e;
    }
    // Como un movimiento: se puede deshacer mientras sea su turno.
    await tx`insert into evento (campania_id, tipo, actor, datos) values (${pj.campania_id}, 'mover', ${pj.id},
      ${tx.json({
        texto: `${turno.nombre} se levantó (${costo} pies)`,
        desde: turno.pos,
        costo,
        levanto: true,
        turno: claveTurno(co),
      })})`;
    return pj.campania_id as string;
  });
}

/**
 * El jugador mueve su ficha en su turno, con el movimiento que le queda. No pasa por el DM: lo ve en el
 * estado de la mesa la próxima vez que narra. Devuelve la campaña, para avisar a la sala.
 */
export async function moverMiFicha(perfilId: string, codigoSala: string, hasta: Casilla): Promise<string> {
  return db().begin(async (tx) => {
    const { pj, co, turno } = await miTurno(tx, perfilId, codigoSala);
    if (!turno.pos) throw new ErrorSala("Ahora no podés moverte.");
    const temido = seLeAcerca(co, turno, hasta);
    if (temido) throw new ErrorSala(`Estás asustado de ${temido.nombre}: no te le podés acercar.`);
    try {
      validarMovimiento({
        desde: turno.pos,
        hasta,
        restantes: restantes(co, turno),
        ocupadas: ocupadas(co, turno),
        mapa: co.mapa,
        gente: genteDe(co, turno),
      });
    } catch (e) {
      if (e instanceof ErrorReglas) throw new ErrorSala(e.message);
      throw e;
    }
    const c = { tx, campaniaId: pj.campania_id, rng: rngDelSistema };
    const desde = turno.pos;
    const levanto = await levantarse(c, turno);
    const { pies, reacciones } = await caminar(c, co, turno, hasta);
    const llego = turno.pos!;
    // Los ataques de oportunidad que recibió, en palabras para la mesa.
    const golpes = (reacciones as { atacante?: string; impacta?: boolean; danio?: number; zona?: string }[])
      .filter((r) => r.atacante || r.zona)
      .map(
        (r) =>
          r.zona ?? `${r.atacante} le pega al irse${r.impacta ? ` (${r.danio} de daño)` : ", pero falla"}`,
      );
    const fin = reacciones.length ? await verFin(c, co) : null;
    // El evento avisa a la sala por Realtime y deja el movimiento en el registro. `desde`, `costo` y `turno`
    // (combate, ronda y lugar en la ronda) sirven para deshacerlo mientras sea su turno; si le pegaron, no se deshace.
    const texto =
      `${turno.nombre} ${levanto ? `se levantó (${levanto} pies) y ` : ""}se movió a ${nombreCasilla(llego)} (${pies} pies)` +
      (golpes.length ? ` · ${golpes.join(" · ")}` : "") +
      (enPie(turno) ? "" : ` · cae ${turno.estado}`) +
      (fin?.resultado === "derrota" ? " · cayeron todos los personajes" : "");
    await tx`insert into evento (campania_id, tipo, actor, datos) values (${pj.campania_id}, 'mover', ${pj.id},
      ${tx.json({
        texto,
        desde,
        costo: pies + levanto,
        levanto: levanto > 0,
        turno: claveTurno(co),
        ...(reacciones.length && { sinDeshacer: true }),
      })})`;
    // Si le pegaron al irse, el DM lo narra.
    if (golpes.length)
      await tx`insert into mensaje (campania_id, autor_tipo, personaje_id, contenido)
        values (${pj.campania_id}, 'jugador', ${pj.id}, ${`Me muevo a ${nombreCasilla(llego)}: ${golpes.join("; ")}.`})`;
    return pj.campania_id as string;
  });
}

/** Qué turno es: el mismo combate, la misma ronda y el mismo que juega. */
// Con el participante y no su lugar: si llegan refuerzos, el lugar cambia en medio del turno.
export const claveTurno = (co: Combate) => `${co.id}:${co.ronda}:${co.orden[co.indice]}`;

/**
 * Deshacer: tu ficha vuelve adonde empezó tu turno y recuperás los pies. Solo en tu turno y si todo lo que te
 * moviste fue tuyo (si el DM te movió, no se deshace). Lo que ya vieron del mapa queda visto.
 */
export async function deshacerMovimiento(perfilId: string, codigoSala: string): Promise<string> {
  return db().begin(async (tx) => {
    const [pj] = await tx`select p.id, p.campania_id from personaje p join campania c on c.id = p.campania_id
      where c.codigo_sala = ${codigoSala} and c.deleted_at is null and p.perfil_id = ${perfilId}
        and p.estado <> 'muerto'`;
    if (!pj) throw new ErrorSala("Todavía no tenés personaje en esta sala.");
    const co = await cargar(tx, pj.campania_id, true);
    if (!co) throw new ErrorSala("No hay ningún combate en curso.");
    if (co.faltanIniciativa) throw new ErrorSala("La pelea empieza cuando todos tiren iniciativa.");
    const turno = co.participantes.get(co.orden[co.indice]!)!;
    if (turno.personajeId !== pj.id) throw new ErrorSala(`Es el turno de ${turno.nombre}: esperá el tuyo.`);
    if (turno.movido === 0) throw new ErrorSala("Todavía no te moviste en este turno.");
    const pasos = await tx<
      { id: string; desde: Casilla; costo: number; levanto: boolean | null; sin_deshacer: boolean | null }[]
    >`
      select id, datos->'desde' as desde, (datos->>'costo')::int as costo, (datos->>'levanto')::boolean as levanto,
        (datos->>'sinDeshacer')::boolean as sin_deshacer
      from evento
      where campania_id = ${pj.campania_id} and tipo = 'mover' and actor = ${pj.id}
        and datos->>'turno' = ${claveTurno(co)}
      order by created_at`;
    if (pasos.some((p) => p.sin_deshacer))
      throw new ErrorSala("Te atacaron al moverte: ese movimiento ya no se puede deshacer.");
    const total = pasos.reduce((s, p) => s + p.costo, 0);
    if (pasos.length === 0 || total !== turno.movido)
      throw new ErrorSala("Ese movimiento no se puede deshacer: contale al DM adónde querés volver.");
    const inicio = pasos[0]!.desde;
    await tx`update participante set pos_x = ${inicio.x}, pos_y = ${inicio.y}, movido = 0, huella = '[]',
      version = version + 1, updated_at = now() where id = ${turno.id}`;
    if (pasos.some((p) => p.levanto))
      await tx`update personaje set condiciones = array_append(condiciones, 'derribado') where id = ${pj.id}`;
    await tx`delete from evento where id in ${tx(pasos.map((p) => p.id))}`;
    await tx`insert into evento (campania_id, tipo, actor, datos) values (${pj.campania_id}, 'mover', ${pj.id},
      ${tx.json({ texto: `${turno.nombre} volvió a ${nombreCasilla(inicio)} (deshizo su movimiento)` })})`;
    return pj.campania_id as string;
  });
}

export interface VistaCombate {
  ronda: number;
  turnoDe: string;
  /** Pies de movimiento que le quedan a quien tiene el turno. */
  restantes: number;
  /** Pies que ya se movió en su turno (para ofrecer «Deshacer»). */
  movido: number;
  /** Está en el piso y es su turno: lo que le cuesta pararse, si le alcanza el movimiento. */
  pararse: number | null;
  /** Las casillas de quienes asustan al que tiene el turno: no se les puede acercar. */
  teme: Casilla[];
  /** Se movió y lo puede deshacer: no le pegaron al moverse. */
  deshacible: boolean;
  /** Quien tiene el turno se mueve sin provocar ataques de oportunidad (se destrabó o está escondido). */
  libreDeOportunidad: boolean;
  ancho: number;
  alto: number;
  mapa: Mapa;
  /** Lo que el grupo ya vio ("0" y "1" por casilla); null si nadie miró todavía. */
  explorado: string | null;
  /** La luz del lugar. */
  luz: Luz;
  /** Pelean bajo el agua. */
  agua: boolean;
  /** Quiénes no tiraron iniciativa: la pelea todavía no empezó. null si ya hay orden. */
  faltanIniciativa: string[] | null;
  /** Los ataques con la acción de quien tiene el turno, si es un personaje: los que hizo y los que tiene. */
  ataques: { hechos: number; max: number } | null;
  /** La luz de cada casilla, fila por fila: "2" brillante, "1" tenue, "0" oscuridad. */
  luces: string[];
  /** Lo que ve ahora el grupo, fila por fila ("1" se ve): con paredes, luz y visión en la oscuridad. */
  vista: string[];
  /** En orden de iniciativa. `pv` exacto para el DM; los jugadores ven `estado` de los enemigos. */
  participantes: {
    nombre: string;
    enemigo: boolean;
    /** Una criatura del grupo: de quién es, lo que está haciendo y lo que se le puede ordenar. */
    aliado: { de: string | null; orden: Mandato["que"]; a: string | null; ordenes: Mandato["que"][] } | null;
    pv: number;
    pvMax: number;
    estado: string;
    actual: boolean;
    personajeId: string | null;
    /** null en un combate empezado sin grilla. */
    pos: Casilla | null;
    jefe: boolean;
    fase: number;
    condiciones: string[];
    /** Por dónde caminó en su último turno. */
    huella: Casilla[];
    /** Puede hacer un ataque de oportunidad ahora (tiene su reacción y no está incapacitado). */
    reacciona: boolean;
    /** Quien tiene el turno no puede pasar por su casilla (es del otro bando y está en pie). */
    cierraElPaso: boolean;
    /** Lo que tiene activo (escondido, esquivando, preparó…) y su agotamiento, en palabras. */
    efectos: string[];
  }[];
  /** Los conjuros que hay en el mapa. `mio`: del bando del grupo. */
  zonas: { conjuro: string; de: string; delGrupo: boolean; casillas: Casilla[]; calor: Casilla[] }[];
  /** Las casillas donde un conjuro frena a quien tiene el turno: al doble, o cuatro veces más. */
  frenos: { lentas: Casilla[]; trabadas: Casilla[] };
  /** Ayudas y agarres en curso, en palabras. */
  estados: string[];
  /**
   * Solo para el DM (los jugadores las descubren pegando): a qué es vulnerable, resistente o inmune cada
   * monstruo que tiene alguna, por nombre.
   */
  defensas: Record<string, string>;
}

/** El combate en curso de la campaña, para el contexto del DM y el panel. null si no hay. */
export async function verCombate(campaniaId: string): Promise<VistaCombate | null> {
  const co = await cargar(db(), campaniaId, false);
  if (!co) return null;
  const { ancho } = tamanio(co.mapa);
  const filas = (t: string) => co.mapa.filas.map((_, y) => t.slice(y * ancho, (y + 1) * ancho));
  const turno = co.participantes.get(co.orden[co.indice]!)!;
  const [pj] = turno.personajeId ? await db()`select * from personaje where id = ${turno.personajeId}` : [];
  const golpes =
    pj &&
    ataquesDelTurno(
      pj as never,
      deEsteTurno(turno.efectos.este_turno, claveTurno(co)),
      await golpesHechos(db(), co, pj.id),
    );
  return {
    ronda: co.ronda,
    agua: co.agua,
    faltanIniciativa: co.faltanIniciativa,
    ataques: golpes ? { hechos: golpes.hechos, max: golpes.max } : null,
    turnoDe: co.faltanIniciativa ? "" : turno.nombre,
    restantes: restantes(co, turno),
    movido: turno.movido,
    pararse:
      costoDeLevantarse(turno) && velocidadDelTurno(co, turno) - turno.movido >= costoDeLevantarse(turno)
        ? costoDeLevantarse(turno)
        : null,
    teme: loQueTeme(co, turno).map((o) => o.pos!),
    deshacible:
      turno.movido > 0 &&
      !(
        await db()`select 1 from evento where campania_id = ${campaniaId} and tipo = 'mover'
          and datos->>'turno' = ${claveTurno(co)} and (datos->>'sinDeshacer')::boolean limit 1`
      ).length,
    libreDeOportunidad: turno.efectos.destrabado === claveTurno(co) || !!turno.efectos.escondido,
    ...tamanio(co.mapa),
    mapa: co.mapa,
    explorado: co.explorado,
    luz: co.luz,
    luces: filas(lucesDe(co)),
    vista: filas(vistaDelGrupo(co)),
    participantes: co.orden.map((id, i) => {
      const p = co.participantes.get(id)!;
      return {
        nombre: p.nombre,
        enemigo: esEnemigo(p),
        aliado: p.aliado && {
          de: duenoDe(co, p)?.nombre ?? null,
          orden: p.aliado.orden.que,
          a: co.participantes.get(p.aliado.orden.a ?? "")?.nombre ?? null,
          ordenes: ordenesDe(p),
        },
        pv: p.pv,
        pvMax: p.pvMax,
        estado: p.efectos.huyo
          ? "huyó"
          : esEnemigo(p)
            ? pvAproximado(p.pv, p.pvMax)
            : p.estado === "caido"
              ? "caído"
              : p.estado,
        actual: i === co.indice && !co.faltanIniciativa,
        personajeId: p.personajeId,
        pos: p.pos,
        jefe: p.jefe,
        fase: p.fase,
        condiciones: p.condiciones,
        huella: p.huella,
        reacciona: puedeReaccionar(co, p),
        cierraElPaso: genteDe(co, turno).cerradas.some((o) => o === p.pos),
        efectos: [...textoEfectos(p.efectos), ...lineaAgotamiento(p.agotamiento)],
      };
    }),
    frenos: frenosDe(co, turno),
    zonas: zonasDe(co).map((x) => {
      const de = co.participantes.get(x.de);
      return {
        conjuro: x.conjuro,
        de: de?.nombre ?? "?",
        delGrupo: !!de && !esEnemigo(de),
        casillas: casillasDe(co, x),
        calor: x.calor ?? [],
      };
    }),
    estados: co.expiran.flatMap((x) => {
      const nombre = (id: string) => co.participantes.get(id)?.nombre ?? "?";
      if (x.tipo === "agarre") return [`${nombre(x.de)} tiene agarrado a ${nombre(x.quien)}`];
      if (x.tipo === "ayuda")
        return [
          `${nombre(x.de)} ayuda a ${nombre(x.quien)}: ventaja ${x.contra ? `en su próximo ataque a ${nombre(x.contra)}` : "en su próxima prueba"}`,
        ];
      return [];
    }),
    defensas: Object.fromEntries(
      [...co.participantes.values()].flatMap((p) => {
        const t = p.datos ? textoDefensas(p.datos) : "";
        return t ? [[p.nombre, t]] : [];
      }),
    ),
  };
}
