"use client";

import {
  Backpack,
  BookOpen,
  Coins,
  Flame,
  FlaskConical,
  Footprints,
  Gauge,
  Heart,
  Package,
  ScrollText,
  Shield,
  Sparkles,
  Star,
  Swords,
  Target,
  Weight,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition } from "react";
import type { Hoja, Multiclase, ResultadoTirada, Tirable } from "@/modulos/personajes";
import {
  armaduraEn,
  ATRIBUTOS,
  clasesDe,
  dadosD20,
  esEscudo,
  HABILIDADES,
  NOMBRE_ATRIBUTO,
  NOMBRE_CLASE,
  NOMBRE_HABILIDAD,
  PARA_QUE_SIRVE,
  rasgosDe,
  reconocerArma,
  textoCarga,
  textoClases,
  textoProyecto,
  type Atributo,
  type Clase,
  type Habilidad,
  type Rasgo,
} from "@/modulos/reglas";
import { colorVida, Esquinas } from "../mesa/adornos";
import { Espacios, ListaAtaques, ListaConjuros, RasgosConUsos } from "../mesa/explicados";
import { Condiciones } from "../mesa/personal";
import { TuTirada } from "../tirada";
import { tirarAccion, tomarPocionAccion } from "./acciones";
import { FaltaElegir } from "./faltan";
import { FotoPersonaje } from "./foto";
import { Historia } from "./historia";
import { PrepararConjuros } from "./preparar";
import { LoPuesto } from "./puesto";
import { SubirNivel } from "./subir";

const SIGLA: Record<Atributo, string> = {
  fue: "FUE",
  des: "DES",
  con: "CON",
  intel: "INT",
  sab: "SAB",
  car: "CAR",
};
const signo = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
const tarjeta = "rounded-2xl border border-linea bg-papel p-4 shadow-sm";
const titulo = "font-titulo text-xl font-bold";

type Tirada = ResultadoTirada & { id: number };
type Pestania = "habilidades" | "combate" | "conjuros" | "inventario" | "rasgos" | "historia";

export function HojaPersonaje({
  hoja: h,
  multiclase,
  sala,
}: {
  hoja: Hoja;
  multiclase: Multiclase | null;
  sala: string;
}) {
  const router = useRouter();
  const [tiradas, setTiradas] = useState<Tirada[]>([]);
  const [aLaVista, setALaVista] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usarInspiracion, setUsarInspiracion] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [tirando, startTransition] = useTransition();
  const [pestania, setPestania] = useState<Pestania>("habilidades");
  const cerrar = useCallback(() => setALaVista(false), []);

  function tomar(pocion: Hoja["pociones"][number]) {
    startTransition(async () => {
      const r = await tomarPocionAccion(sala, pocion.id).catch(() => ({
        ok: false as const,
        error: "No hay conexión: no tomaste la poción. Probá de nuevo en un rato.",
      }));
      setError(r.ok ? null : r.error);
      setAviso(r.ok ? `Tomaste ${pocion.nombre}: recuperaste ${r.curado} PV.` : null);
      router.refresh();
    });
  }

  function tirar(que: Tirable) {
    const conInspiracion = usarInspiracion && h.inspiracion;
    startTransition(async () => {
      const r = await tirarAccion(sala, que, conInspiracion).catch(() => ({
        ok: false as const,
        error: "No hay conexión: la tirada no se hizo. Probá de nuevo en un rato.",
      }));
      if (!r.ok) return setError(r.error);
      setError(null);
      setTiradas((previas) => [{ ...r.resultado, id: Date.now() }, ...previas].slice(0, 6));
      setALaVista(true);
      if (conInspiracion) {
        setUsarInspiracion(false);
        router.refresh(); // ya no la tiene: la hoja vuelve a cargar sin ella
      }
    });
  }

  const pestanias: { id: Pestania; nombre: string; Icono: LucideIcon }[] = [
    { id: "habilidades", nombre: "Habilidades", Icono: Target },
    { id: "combate", nombre: "Combate", Icono: Swords },
    ...(h.conjuros.length || h.prepara.length
      ? [{ id: "conjuros" as const, nombre: "Conjuros", Icono: Sparkles }]
      : []),
    { id: "inventario", nombre: "Inventario", Icono: Backpack },
    { id: "rasgos", nombre: "Rasgos", Icono: Star },
    { id: "historia", nombre: "Historia", Icono: BookOpen },
  ];
  const ultima = tiradas[0];

  return (
    <div className="flex flex-col gap-4">
      <Portada hoja={h} sala={sala} />
      <FaltaElegir faltan={h.faltan} sala={sala} />
      <SubirNivel hoja={h} multiclase={multiclase} sala={sala} />

      {h.inspiracion && (
        <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border-2 border-oro bg-papel px-4 py-2 has-checked:bg-oro/15">
          <input
            type="checkbox"
            checked={usarInspiracion}
            onChange={(e) => setUsarInspiracion(e.target.checked)}
            className="size-5 accent-lacre"
          />
          <Sparkles aria-hidden className="size-5 shrink-0 text-oro" />
          <span>
            <strong className="text-oro">Tenés inspiración.</strong> Marcala para gastarla en la próxima
            tirada: tirás dos dados y vale el mejor.
          </span>
        </label>
      )}
      {error && (
        <p role="alert" className="rounded-2xl border border-lacre bg-papel p-4 text-lacre">
          {error}
        </p>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[19rem_minmax(0,1fr)]">
        <Atributos hoja={h} tirando={tirando} tirar={tirar} />
        <div className="flex min-w-0 flex-col gap-3">
          <div
            role="group"
            aria-label="Qué ver de tu ficha"
            className="sticky top-12 z-10 grid grid-cols-3 gap-1 rounded-2xl border border-linea bg-papel-2 p-1 shadow-sm sm:flex"
          >
            {pestanias.map(({ id, nombre, Icono }) => (
              <button
                key={id}
                type="button"
                aria-pressed={pestania === id}
                onClick={() => setPestania(id)}
                className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-bold transition-colors ${
                  pestania === id
                    ? "bg-cuero-oscuro text-sobre-lacre shadow-sm"
                    : "text-tinta-suave hover:bg-papel hover:text-tinta"
                }`}
              >
                <Icono aria-hidden className="size-4 shrink-0" />
                {nombre}
              </button>
            ))}
          </div>

          {pestania === "habilidades" && <Habilidades hoja={h} tirando={tirando} tirar={tirar} />}
          {pestania === "combate" && (
            <>
              <section className={`${tarjeta} flex flex-col gap-3`}>
                <h2 className={titulo}>Ataques</h2>
                {h.ataques.length ? (
                  <ListaAtaques ataques={h.ataques} />
                ) : (
                  <p className="text-tinta-suave">No tenés ataques anotados.</p>
                )}
              </section>
              <LoPuesto hoja={h} sala={sala} />
            </>
          )}
          {pestania === "conjuros" && (
            <>
              {h.prepara.map((p) => (
                <PrepararConjuros key={p.clase} prepara={p} varias={h.otras_clases.length > 0} sala={sala} />
              ))}
              <section className={`${tarjeta} flex flex-col gap-3`}>
                <h2 className={titulo}>Tus conjuros</h2>
                <Espacios espacios={h.espacios} />
                <ListaConjuros conjuros={h.conjurosExplicados} />
              </section>
            </>
          )}
          {pestania === "inventario" && (
            <Inventario hoja={h} sala={sala} ocupado={tirando} tomar={tomar} aviso={aviso} />
          )}
          {pestania === "rasgos" && <Rasgos hoja={h} />}
          {pestania === "historia" && (
            <section className={tarjeta}>
              <Historia hoja={h} sala={sala} />
            </section>
          )}

          {tiradas.length > 0 && (
            <section
              aria-label="Tus últimas tiradas"
              className="flex flex-wrap gap-2 text-sm text-tinta-suave"
            >
              {tiradas.map((t) => (
                <span key={t.id} className="rounded-full border border-linea bg-papel-2 px-3 py-1">
                  {t.nombre}: <b className="text-tinta tabular-nums">{t.tirada.total}</b>
                </span>
              ))}
            </section>
          )}
          <Glosario competencia={h.calculo.bonoCompetencia} />
        </div>
      </div>

      {aLaVista && ultima && (
        <TuTirada
          key={ultima.id}
          cerrar={cerrar}
          tirada={{
            que: ultima.nombre,
            total: ultima.tirada.total,
            dados: dadosD20(ultima.tirada.d20, ultima.tirada.natural),
            cuenta: `${ultima.tirada.natural} en el dado y ${signo(ultima.bono)} (${ultima.desglose})`,
          }}
        />
      )}
    </div>
  );
}

/** Arriba de todo: la foto, quién es, su vida y los números que se miran todo el tiempo. */
function Portada({ hoja: h, sala }: { hoja: Hoja; sala: string }) {
  const parteXp = h.xpSiguiente ? Math.min(100, Math.round((100 * h.xp) / h.xpSiguiente)) : 100;
  return (
    <header className="relative overflow-hidden rounded-2xl border-[3px] border-double border-cuero/40 bg-[radial-gradient(ellipse_at_top_left,#fbf4e2,#ecdcb6)] shadow-md">
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 h-12 border-b-2 border-dorado/60 bg-cuero-oscuro bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(0,0,0,0.2))] sm:h-16"
      />
      <Esquinas />
      <div className="relative flex flex-col gap-4 p-4 sm:p-6">
        <div className="flex items-start gap-4 sm:gap-6">
          <FotoPersonaje hoja={h} sala={sala} />
          <div className="flex min-w-0 flex-1 flex-col gap-1 pt-10 sm:pt-14">
            <h1 className="font-titulo text-3xl leading-tight font-bold [overflow-wrap:anywhere] text-lacre sm:text-5xl">
              {h.nombre}
            </h1>
            <p className="text-tinta first-letter:uppercase">
              <span className="capitalize">{textoClases(h)}</span> · {h.raza || "raza sin completar"}
              {h.trasfondo && ` · ${h.trasfondo}`}
            </p>
          </div>
        </div>

        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <div>
            <p className="flex items-center gap-2">
              <Heart aria-hidden className="size-5 fill-current text-enemigo" />
              <b className="text-lg tabular-nums">
                {h.pvActual} / {h.pvMax}
              </b>
              <span className="text-sm">
                puntos de golpe{h.pvTemp > 0 && ` (+${h.pvTemp} temporales)`}
                {h.estado !== "consciente" && ` · ${h.estado}`}
              </span>
            </p>
            <div
              className="mt-1 h-4 overflow-hidden rounded-full border border-tinta/20 bg-vida-fondo"
              role="meter"
              aria-label="Puntos de golpe"
              aria-valuemin={0}
              aria-valuemax={h.pvMax}
              aria-valuenow={h.pvActual}
            >
              <div
                className={`h-full rounded-full ${colorVida(h.pvActual, h.pvMax)}`}
                style={{ width: `${Math.round((100 * Math.max(0, h.pvActual)) / Math.max(1, h.pvMax))}%` }}
              />
            </div>
          </div>
          <div>
            <p className="flex items-center gap-2">
              <Star aria-hidden className="size-5 fill-current text-oro" />
              <b className="text-lg">Nivel {h.nivel}</b>
              <span className="text-sm tabular-nums">
                {h.xp}
                {h.xpSiguiente !== null && ` de ${h.xpSiguiente}`} XP
              </span>
            </p>
            <div
              aria-hidden
              className="mt-1 h-4 overflow-hidden rounded-full border border-tinta/20 bg-vida-fondo"
            >
              <div className="h-full rounded-full bg-oro" style={{ width: `${parteXp}%` }} />
            </div>
          </div>
        </div>

        <dl className="grid grid-cols-3 gap-2 text-center sm:grid-cols-5">
          {(
            [
              [Shield, "Armadura (CA)", h.ca],
              [Zap, "Iniciativa", signo(h.calculo.iniciativa)],
              [Footprints, "Velocidad", `${h.velocidad} pies`],
              [Gauge, "Competencia", signo(h.calculo.bonoCompetencia)],
              [Target, "Percepción pasiva", h.calculo.percepcionPasiva],
            ] as const
          ).map(([Icono, nombre, valor]) => (
            <div
              key={nombre}
              className="flex flex-col-reverse items-center justify-end rounded-xl border border-linea bg-papel px-1 py-2 max-sm:last:col-span-2"
            >
              <dt className="text-xs text-tinta-suave sm:text-sm">{nombre}</dt>
              <dd className="flex items-center gap-1.5 font-titulo text-xl font-bold tabular-nums sm:text-2xl">
                <Icono aria-hidden className="size-4 text-cuero sm:size-5" />
                {valor}
              </dd>
            </div>
          ))}
        </dl>

        {(h.concentracion || h.efectos.length > 0 || h.condiciones.length > 0) && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {h.concentracion && (
              <span className="flex items-center gap-1.5 rounded-full border border-oro bg-papel px-3 py-1">
                <Sparkles aria-hidden className="size-4 text-oro" /> Concentrado en {h.concentracion}
              </span>
            )}
            {h.efectos.map((x) => (
              <span
                key={x}
                className="flex items-center gap-1.5 rounded-full border border-lacre bg-papel px-3 py-1"
              >
                <Flame aria-hidden className="size-4 shrink-0 text-lacre" />
                <span className="first-letter:uppercase">{x}</span>
              </span>
            ))}
            {h.condiciones.length > 0 && <Condiciones lista={h.condiciones} />}
          </div>
        )}

        {h.raros.length > 0 && (
          <details className="rounded-xl border border-linea bg-papel px-3">
            <summary className="min-h-11 cursor-pointer content-center font-bold">
              Hay {h.raros.length === 1 ? "una cosa" : `${h.raros.length} cosas`} de tu personaje para revisar
            </summary>
            <p className="text-sm text-tinta-suave">Quien creó la sala decide si se queda.</p>
            <ul className="mt-2 flex flex-col gap-1 pb-3 text-sm">
              {h.raros.map((x) => (
                <li key={x.que} className="[overflow-wrap:anywhere]">
                  <strong>{x.que}</strong>: {x.motivo}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </header>
  );
}

interface Tirar {
  hoja: Hoja;
  tirando: boolean;
  tirar: (que: Tirable) => void;
}

/** Los seis atributos: tocar el número grande tira la prueba; abajo, la salvación. */
function Atributos({ hoja: h, tirando, tirar }: Tirar) {
  return (
    <section aria-labelledby="atributos" className="flex flex-col gap-2 lg:sticky lg:top-16">
      <h2 id="atributos" className={titulo}>
        Atributos
      </h2>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-2">
        {ATRIBUTOS.map((a) => {
          const competente = h.ficha.salvacionesCompetentes.includes(a);
          return (
            <div
              key={a}
              className="flex flex-col overflow-hidden rounded-2xl border border-linea bg-papel text-center shadow-sm"
            >
              <button
                type="button"
                disabled={tirando}
                onClick={() => tirar({ tipo: "atributo", atributo: a })}
                aria-label={`Tirar ${NOMBRE_ATRIBUTO[a]} (${signo(h.calculo.modificadores[a])})`}
                className="group flex cursor-pointer flex-col items-center px-1 pt-2 pb-1.5 transition-colors hover:bg-papel-2 disabled:cursor-wait"
              >
                <span className="text-xs font-bold tracking-wide text-tinta-suave">
                  <span className="lg:hidden">{SIGLA[a]}</span>
                  <span className="max-lg:hidden">{NOMBRE_ATRIBUTO[a]}</span>
                </span>
                <span className="font-titulo text-4xl leading-tight font-bold text-lacre tabular-nums transition-transform motion-safe:group-hover:scale-110">
                  {signo(h.calculo.modificadores[a])}
                </span>
                <span className="rounded-full border border-linea bg-papel-2 px-2.5 text-sm tabular-nums">
                  {h.ficha.atributos[a]}
                </span>
              </button>
              <button
                type="button"
                disabled={tirando}
                onClick={() => tirar({ tipo: "salvacion", atributo: a })}
                aria-label={`Tirar salvación de ${NOMBRE_ATRIBUTO[a]} (${signo(h.calculo.salvaciones[a])})${competente ? ", sos competente" : ""}`}
                className="flex min-h-11 cursor-pointer items-center justify-center gap-1 border-t border-linea bg-papel-2 px-1 text-sm transition-colors hover:bg-linea disabled:cursor-wait"
              >
                <span
                  aria-hidden
                  className={`size-2 shrink-0 rounded-full ${competente ? "bg-lacre" : "border border-tinta-suave"}`}
                />
                Salv. <b className="tabular-nums">{signo(h.calculo.salvaciones[a])}</b>
              </button>
            </div>
          );
        })}
      </div>
      <p className="text-sm text-tinta-suave">
        Tocá un número para tirar. «Salv.» es para resistir algo malo: un veneno, una trampa, un hechizo.
      </p>
    </section>
  );
}

/** Las 18 habilidades, juntas por el atributo que usan. */
function Habilidades({ hoja: h, tirando, tirar }: Tirar) {
  const todas = Object.keys(HABILIDADES) as Habilidad[];
  return (
    <section className={`${tarjeta} flex flex-col gap-4`}>
      <div>
        <h2 className={titulo}>Habilidades</h2>
        <p className="text-sm text-tinta-suave">
          Tocá una para tirar: lo ve toda la mesa. El punto rojo marca en cuáles sos competente.
        </p>
      </div>
      <div className="gap-4 sm:columns-2">
        {ATRIBUTOS.filter((a) => todas.some((x) => HABILIDADES[x] === a)).map((a) => (
          <div key={a} className="mb-4 flex break-inside-avoid flex-col gap-1.5">
            <h3 className="text-sm font-bold tracking-wide text-tinta-suave uppercase">
              {NOMBRE_ATRIBUTO[a]}
            </h3>
            {todas
              .filter((x) => HABILIDADES[x] === a)
              .map((hab) => {
                const pericia = h.ficha.pericias?.includes(hab);
                const competente = pericia || h.ficha.habilidadesCompetentes.includes(hab);
                return (
                  <button
                    key={hab}
                    type="button"
                    disabled={tirando}
                    onClick={() => tirar({ tipo: "habilidad", habilidad: hab })}
                    className={`flex min-h-12 cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-1.5 text-left transition-colors hover:border-cuero disabled:cursor-wait ${
                      competente ? "border-lacre/35 bg-lacre/5" : "border-linea bg-papel-2"
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`size-2.5 shrink-0 rounded-full ${competente ? "bg-lacre" : "border border-tinta-suave"} ${pericia ? "ring-2 ring-dorado" : ""}`}
                    />
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="font-bold">{NOMBRE_HABILIDAD[hab]}</span>
                      {pericia && <span className="text-sm text-oro"> · experto</span>}
                      {competente && !pericia && <span className="sr-only"> (sos competente)</span>}
                      <span className="block text-xs text-tinta-suave first-letter:uppercase">
                        {PARA_QUE_SIRVE[hab]}
                      </span>
                    </span>
                    <b className="font-titulo text-xl tabular-nums">{signo(h.calculo.habilidades[hab])}</b>
                  </button>
                );
              })}
          </div>
        ))}
      </div>
    </section>
  );
}

const iconoDe = (cosa: string): LucideIcon =>
  reconocerArma(cosa)
    ? Swords
    : armaduraEn(cosa) || esEscudo(cosa)
      ? Shield
      : /poci|frasco|elixir|aceite|veneno|antídoto/i.test(cosa)
        ? FlaskConical
        : /pergamino|libro|mapa|carta/i.test(cosa)
          ? ScrollText
          : Package;

function Inventario({
  hoja: h,
  sala,
  ocupado,
  tomar,
  aviso,
}: {
  hoja: Hoja;
  sala: string;
  ocupado: boolean;
  tomar: (p: Hoja["pociones"][number]) => void;
  aviso: string | null;
}) {
  const monedas = (
    [
      ["platino", "Platino"],
      ["oro", "Oro"],
      ["electro", "Electro"],
      ["plata", "Plata"],
      ["cobre", "Cobre"],
    ] as const
  ).filter(([m]) => m === "oro" || h.monedas[m] > 0);
  const pasado = h.carga.velocidadMaxima !== null;
  return (
    <>
      <section className={`${tarjeta} grid gap-4 sm:grid-cols-2`}>
        <div>
          <h2 className={`${titulo} flex items-center gap-2`}>
            <Coins aria-hidden className="size-5 text-oro" /> Monedas
          </h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {monedas.map(([m, nombre]) => (
              <li key={m} className="rounded-full border border-oro/50 bg-oro/10 px-3 py-1">
                <b className="tabular-nums">{h.monedas[m]}</b> <span className="text-sm">{nombre}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className={`${titulo} flex items-center gap-2`}>
            <Weight aria-hidden className="size-5 text-cuero" /> Peso
          </h2>
          <div aria-hidden className="mt-3 h-3 overflow-hidden rounded-full bg-vida-fondo">
            <div
              className={`h-full rounded-full ${pasado ? "bg-enemigo" : "bg-cuero"}`}
              style={{ width: `${Math.min(100, (100 * h.carga.libras) / Math.max(1, h.carga.capacidad))}%` }}
            />
          </div>
          <p className={`mt-1 text-sm ${pasado ? "font-bold text-lacre" : "text-tinta-suave"}`}>
            {textoCarga(h.carga).replace(/^carga /, "")}
          </p>
          {h.carga.sinPeso.length > 0 && (
            <p className="text-xs text-tinta-suave">Sin contar: {h.carga.sinPeso.join(", ")}.</p>
          )}
        </div>
      </section>
      <LoPuesto hoja={h} sala={sala} />
      {h.pociones.length > 0 && (
        <section aria-label="Pociones" className={`${tarjeta} flex flex-col gap-2`}>
          <h2 className={titulo}>Pociones</h2>
          {h.pociones.map((p) => (
            <div key={p.id} className="flex items-center gap-3 rounded-xl bg-papel-2 px-3 py-2">
              <FlaskConical aria-hidden className="size-5 shrink-0 text-enemigo" />
              <span className="flex-1">
                <b>{p.nombre}</b>
                {p.cantidad > 1 && ` (x${p.cantidad})`}
                <span className="block text-sm text-tinta-suave">Cura {p.cura}</span>
              </span>
              <button
                type="button"
                onClick={() => tomar(p)}
                disabled={ocupado || h.pvActual >= h.pvMax}
                className="min-h-11 cursor-pointer rounded-xl bg-lacre px-4 font-bold text-sobre-lacre disabled:cursor-default disabled:opacity-50"
              >
                {h.pvActual >= h.pvMax ? "Estás entero" : "Tomar"}
              </button>
            </div>
          ))}
          {aviso && (
            <p role="status" className="text-vida">
              {aviso}
            </p>
          )}
        </section>
      )}
      <section className={`${tarjeta} flex flex-col gap-3`}>
        <h2 className={titulo}>Lo que llevás</h2>
        {h.lleva.length === 0 && <p className="text-tinta-suave">No llevás nada anotado.</p>}
        <ul className="grid gap-2 sm:grid-cols-2">
          {h.lleva.map((cosa, i) => {
            const Icono = iconoDe(cosa);
            const [nombre, ...efecto] = cosa.split(": ");
            return (
              <li
                key={i}
                className="flex items-center gap-3 rounded-xl border border-linea bg-papel-2 px-3 py-2"
              >
                <span
                  aria-hidden
                  className="grid size-9 shrink-0 place-items-center rounded-lg bg-cuero text-sobre-lacre"
                >
                  <Icono className="size-5" />
                </span>
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {nombre}
                  {efecto.length > 0 && (
                    <span className="block text-sm text-tinta-suave first-letter:uppercase">
                      {efecto.join(": ")}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
      {h.proyectos.length > 0 && (
        <section className={`${tarjeta} flex flex-col gap-2`}>
          <h2 className={titulo}>En tu tiempo libre</h2>
          <ul className="flex flex-col gap-1">
            {h.proyectos.map((p, i) => (
              <li key={i} className="rounded-xl bg-papel-2 px-3 py-2">
                {textoProyecto(p)}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Rasgos({ hoja: h }: { hoja: Hoja }) {
  const rasgos = rasgosDe(h);
  const subclases = clasesDe(h).flatMap((c) => (c.subclase ? [c.subclase] : []));
  const grupos: [string, Rasgo["de"]][] = [
    [`De ${NOMBRE_CLASE[h.clase as Clase] ?? "tu clase"}, nivel 1`, "clase"],
    [`De tu raza${h.raza ? `: ${h.raza}` : ""}`, "raza"],
    ["Los que sumaste", "hoja"],
  ];
  return (
    <>
      {h.rasgosConUsos.length > 0 && (
        <section className={`${tarjeta} flex flex-col gap-3`}>
          <h2 className={titulo}>Los que se gastan</h2>
          <RasgosConUsos rasgos={h.rasgosConUsos} />
        </section>
      )}
      {subclases.length > 0 && (
        <p className={tarjeta}>
          <span className="text-tinta-suave">Subclase:</span> <b>{subclases.join(", ")}</b>
        </p>
      )}
      {grupos.map(([nombre, de]) => {
        const suyos = rasgos.filter((r) => r.de === de);
        return (
          suyos.length > 0 && (
            <section key={de} className={`${tarjeta} flex flex-col gap-3`}>
              <h2 className={titulo}>{nombre}</h2>
              <ul className="grid gap-2 sm:grid-cols-2">
                {suyos.map((r, i) => (
                  <li key={i} className="rounded-xl border border-linea bg-papel-2 px-3 py-2">
                    <b>{r.nombre}</b>
                    {r.queHace && <span className="block text-sm first-letter:uppercase">{r.queHace}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )
        );
      })}
    </>
  );
}

const Glosario = ({ competencia }: { competencia: number }) => (
  <details className={tarjeta}>
    <summary className="min-h-11 cursor-pointer content-center font-bold">
      ¿Qué significan estos números?
    </summary>
    <dl className="mt-2 flex flex-col gap-2">
      {[
        [
          "Tirada",
          "Tirás un dado de 20 caras y le sumás tu bono. Cuanto más alto, mejor. El DM decide cuánto hace falta.",
        ],
        ["Puntos de golpe (PV)", "Tu vida. Si llegan a 0 caés inconsciente."],
        [
          "Clase de armadura (CA)",
          "Qué tan difícil es pegarte. Un enemigo tiene que sacar eso o más para darte.",
        ],
        ["Iniciativa", "Se tira al empezar un combate para ver en qué orden actúa cada uno."],
        ["Habilidad", "Algo que sabés hacer, como trepar o mentir. Usa uno de tus atributos."],
        ["Salvación", "Una tirada para resistir algo malo: un veneno, una trampa, un hechizo."],
        ["Competencia", `Lo que tu personaje entrenó. Suma ${signo(competencia)} a esas tiradas.`],
        ["Percepción pasiva", "Lo que notás sin buscarlo: una trampa, alguien escondido."],
      ].map(([termino, explicacion]) => (
        <div key={termino}>
          <dt className="font-bold">{termino}</dt>
          <dd className="text-tinta-suave">{explicacion}</dd>
        </div>
      ))}
    </dl>
  </details>
);
