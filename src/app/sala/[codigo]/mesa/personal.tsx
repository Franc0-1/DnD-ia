"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { Check, Flame, Heart, Hourglass, Shield, Sparkles } from "lucide-react";
import type { Mesa } from "@/modulos/dm";
import type { Hoja, ResultadoTirada } from "@/modulos/personajes";
import {
  HABILIDADES,
  NOMBRE_HABILIDAD,
  PARA_QUE_SIRVE,
  textoCarga,
  textoMonedas,
  textoClases,
  type Habilidad,
} from "@/modulos/reglas";
import { D20 } from "../dado";
import { tirarAccion, tomarPocionAccion } from "../ficha/acciones";
import { hablarAccion, saltearAccion } from "./acciones";
import { LoPuesto } from "../ficha/puesto";
import { ListaAtaques, ListaConjuros } from "./explicados";
import { colorVida } from "./adornos";
import { BotonHablar } from "./voz";

const signo = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
const pildora =
  "inline-flex min-h-9 items-center gap-1.5 rounded-full border border-linea bg-papel-2 px-3 text-sm";
const PESTANIAS = ["Habilidades", "Ataques", "Inventario"] as const;

/**
 * Tu panel al lado de la mesa (maqueta B): arriba tus PV, CA e iniciativa; en el medio lo que te toca
 * (`children`: secretos, tiendas), ideas y tu hoja en pestañas. Hablar va aparte (`FormularioHablar`).
 */
export function PanelPersonal({
  codigo,
  hoja: h,
  sugerencias,
  usarIdea,
  enCombate,
  children,
}: {
  codigo: string;
  hoja: Hoja | null;
  /** En combate la hoja abre en Ataques. */
  enCombate: boolean;
  sugerencias: Mesa["sugerencias"];
  /** Lleva la idea al cuadro de Hablar (que en el celu está en la Historia). */
  usarIdea: (texto: string) => void;
  children: ReactNode;
}) {
  if (!h)
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
        {children}
        <Link
          href={`/sala/${codigo}/personaje`}
          className="flex min-h-12 items-center justify-center rounded-xl bg-lacre px-5 font-bold text-sobre-lacre"
        >
          Para jugar, sumá tu personaje
        </Link>
      </div>
    );

  return (
    <>
      <header className="flex-none border-b border-linea bg-papel px-4 pt-4 pb-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2">
          <h2 className="font-titulo text-2xl font-bold">{h.nombre}</h2>
          <p className="text-sm text-tinta-suave capitalize">
            {textoClases(h)} · {h.raza || "sin raza"}
          </p>
        </div>
        <div className="mt-2 grid grid-cols-[1fr_auto_auto] items-center gap-2">
          <div>
            <p className="flex items-center gap-1.5 text-sm">
              <Heart aria-hidden className="size-4 fill-current text-enemigo" />
              <b className="tabular-nums">
                {h.pvActual} / {h.pvMax}
              </b>
              PV{h.pvTemp > 0 && ` (+${h.pvTemp})`}
            </p>
            <div
              role="meter"
              aria-label="Tus puntos de golpe"
              aria-valuemin={0}
              aria-valuemax={h.pvMax}
              aria-valuenow={h.pvActual}
              className="mt-1 h-2 overflow-hidden rounded-full bg-vida-fondo"
            >
              <div
                className={`h-full rounded-full ${colorVida(h.pvActual, h.pvMax)}`}
                style={{ width: `${Math.round((100 * Math.max(0, h.pvActual)) / Math.max(1, h.pvMax))}%` }}
              />
            </div>
          </div>
          <span className={pildora} title="Clase de armadura: lo difícil que es pegarte">
            <Shield aria-hidden className="size-4" />
            <b>{h.ca}</b> CA
          </span>
          <span className={pildora} title="Iniciativa: se suma al tirar quién actúa primero en combate">
            Ini <b>{signo(h.calculo.iniciativa)}</b>
          </span>
          {h.concentracion && (
            <p
              className="col-span-3 flex items-center gap-1.5 text-sm"
              title="Si te pegan, tirás Constitución para no perderlo"
            >
              <Sparkles aria-hidden className="size-4 shrink-0 text-oro" />
              Concentrado en <b>{h.concentracion}</b>
            </p>
          )}
          {h.efectos.map((x) => (
            <p key={x} className="col-span-3 flex items-center gap-1.5 text-sm">
              <Flame aria-hidden className="size-4 shrink-0 text-lacre" />
              <span>{x.charAt(0).toUpperCase() + x.slice(1)}</span>
            </p>
          ))}
          {h.condiciones.length > 0 && <Condiciones lista={h.condiciones} className="col-span-3" />}
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
        {children}
        {h.inspiracion && (
          <p className="flex gap-2 rounded-xl border border-oro p-3 text-sm">
            <Sparkles aria-hidden className="mt-0.5 size-4 shrink-0 text-oro" />
            <span>
              <b className="text-oro">Tenés inspiración.</b> Gastala cuando el DM te pida una tirada: tirás
              dos dados y te quedás con el mejor.
            </span>
          </p>
        )}
        {h.subida && (
          <Link
            href={`/sala/${codigo}/ficha`}
            className="flex min-h-11 items-center rounded-xl border-2 border-oro bg-papel px-3 font-bold text-oro"
          >
            ¡Podés subir de nivel! Abrí tu ficha
          </Link>
        )}
        {sugerencias.length > 0 && (
          <section aria-labelledby="ideas" className="flex flex-col gap-2">
            <p id="ideas" className="flex items-center gap-1.5 text-sm text-tinta-suave">
              <Sparkles aria-hidden className="size-4" /> ¿Qué podés hacer? Tocá una idea para usarla:
            </p>
            {sugerencias.map((s) => (
              <button
                key={s.texto}
                type="button"
                onClick={() => usarIdea(s.texto)}
                className="min-h-11 cursor-pointer rounded-lg border border-linea bg-papel-2 px-3 py-2 text-left text-sm transition-colors hover:border-lacre"
              >
                {s.texto}
                {s.detalle && <span className="text-tinta-suave"> · {s.detalle}</span>}
              </button>
            ))}
          </section>
        )}
        <TuHoja hoja={h} sala={codigo} enCombate={enCombate} />
      </div>
    </>
  );
}

function TuHoja({ hoja: h, sala, enCombate }: { hoja: Hoja; sala: string; enCombate: boolean }) {
  const router = useRouter();
  const [pestania, setPestania] = useState<(typeof PESTANIAS)[number]>(enCombate ? "Ataques" : "Habilidades");
  // Cuando arranca (o termina) un combate, la hoja salta a lo que sirve; después elegís vos.
  const [combateVisto, setCombateVisto] = useState(enCombate);
  if (enCombate !== combateVisto) {
    setCombateVisto(enCombate);
    setPestania(enCombate ? "Ataques" : "Habilidades");
  }
  const [tirada, setTirada] = useState<ResultadoTirada | null>(null);
  // Cuenta las tiradas: cada una monta un dado nuevo, que vuelve a rodar aunque salga lo mismo.
  const [vez, setVez] = useState(0);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, startTransition] = useTransition();

  function tirar(habilidad: Habilidad) {
    startTransition(async () => {
      const r = await tirarAccion(sala, { tipo: "habilidad", habilidad }, false).catch(() => ({
        ok: false as const,
        error: "No hay conexión: la tirada no se hizo. Probá de nuevo en un rato.",
      }));
      setTirada(r.ok ? r.resultado : null);
      setVez((v) => v + 1);
      setAviso(r.ok ? null : r.error);
    });
  }

  function tomar(p: Hoja["pociones"][number]) {
    startTransition(async () => {
      const r = await tomarPocionAccion(sala, p.id).catch(() => ({
        ok: false as const,
        error: "No hay conexión: no tomaste la poción. Probá de nuevo en un rato.",
      }));
      setAviso(r.ok ? `Tomaste ${p.nombre}: recuperaste ${r.curado} PV.` : r.error);
      router.refresh();
    });
  }

  const lista = (cosas: string[], vacio: string) =>
    cosas.length ? (
      <ul className="flex flex-col gap-1 text-sm">
        {cosas.map((c) => (
          <li key={c} className="rounded-lg bg-papel-2 px-3 py-2">
            {c}
          </li>
        ))}
      </ul>
    ) : (
      <p className="text-sm text-tinta-suave">{vacio}</p>
    );

  return (
    <section aria-label="Tu hoja" className="flex flex-col gap-2">
      <div
        role="group"
        aria-label="Qué ver de tu hoja"
        className="flex flex-wrap gap-1 rounded-xl border border-linea bg-papel-2 p-1"
      >
        {PESTANIAS.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={pestania === p}
            onClick={() => setPestania(p)}
            className={`min-h-9 flex-1 cursor-pointer rounded-lg px-3 text-sm font-bold transition-colors ${
              pestania === p
                ? "bg-cuero-oscuro text-sobre-lacre shadow-sm"
                : "text-tinta-suave hover:bg-papel hover:text-tinta"
            }`}
          >
            {p}
          </button>
        ))}
      </div>

      <div aria-live="polite" aria-busy={ocupado}>
        {tirada && (
          <div key={vez} className="flex items-center gap-3 rounded-xl border border-cuero bg-papel p-2">
            <D20 valor={tirada.tirada.natural} tamanio="size-12" />
            <p className="text-sm motion-safe:animate-revelar">
              {tirada.nombre}: <b className="font-titulo text-3xl text-lacre">{tirada.tirada.total}</b>
              <br />
              <span className="text-tinta-suave">
                sacaste {tirada.tirada.natural} en el dado {signo(tirada.bono)}
                {tirada.tirada.natural20 && " · ¡20 natural!"}
                {tirada.tirada.natural1 && " · 1 natural"}
              </span>
            </p>
          </div>
        )}
        {aviso && <p className="text-sm">{aviso}</p>}
      </div>
      {pestania === "Habilidades" && (
        <>
          <div className="grid grid-cols-2 gap-1.5">
            {(Object.keys(HABILIDADES) as Habilidad[]).map((hab) => (
              <button
                key={hab}
                type="button"
                disabled={ocupado}
                onClick={() => tirar(hab)}
                title={`Tirar ${NOMBRE_HABILIDAD[hab]}: sirve para ${PARA_QUE_SIRVE[hab]}`}
                className="flex min-h-11 cursor-pointer items-center justify-between gap-1 rounded-lg border border-linea bg-papel-2 py-1 pr-1 pl-2.5 text-left text-sm transition-colors hover:border-cuero disabled:cursor-wait"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  {h.ficha.habilidadesCompetentes.includes(hab) && (
                    <span aria-hidden className="size-2 shrink-0 rounded-full bg-lacre" />
                  )}
                  <span className="truncate">{NOMBRE_HABILIDAD[hab]}</span>
                  {h.ficha.habilidadesCompetentes.includes(hab) && (
                    <span className="sr-only">(competente)</span>
                  )}
                </span>
                <b className="min-w-9 rounded-md border border-linea bg-papel px-1.5 py-0.5 text-center tabular-nums">
                  {signo(h.calculo.habilidades[hab])}
                </b>
              </button>
            ))}
          </div>
          <p className="text-xs text-tinta-suave">
            <span aria-hidden className="mr-1 inline-block size-2 rounded-full bg-lacre" />= sos competente.
            Tocá una para tirar el dado.
          </p>
        </>
      )}
      {pestania === "Ataques" && (
        <>
          {h.ataques.length ? (
            <ListaAtaques ataques={h.ataques} />
          ) : (
            <p className="text-sm text-tinta-suave">No tenés ataques anotados.</p>
          )}
          {h.rasgosConUsos.length > 0 && (
            <>
              <h3 className="font-titulo text-lg font-bold">Rasgos de clase</h3>
              <ul aria-label="Rasgos con usos" className="flex flex-col gap-1 text-sm">
                {h.rasgosConUsos.map((r) => (
                  <li key={r.nombre} className="flex items-center justify-between gap-2">
                    <span>{r.nombre}</span>
                    <span className="text-tinta-suave tabular-nums">
                      {r.max === null ? (
                        "sin límite"
                      ) : (
                        <>
                          <b className="text-tinta">{r.max - r.usados}</b> de {r.max} · vuelven con el
                          descanso {r.recupera}
                        </>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {h.conjuros.length > 0 && (
            <>
              <h3 className="font-titulo text-lg font-bold">Conjuros</h3>
              {Object.keys(h.espacios).length > 0 && (
                <ul aria-label="Espacios de conjuro" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  {Object.entries(h.espacios).map(([nivel, e]) => (
                    <li key={nivel} className="flex items-center gap-1.5">
                      <span className="text-tinta-suave">Nivel {nivel}</span>
                      <span aria-hidden className="flex gap-0.5">
                        {Array.from({ length: e.max }, (_, i) => (
                          <span
                            key={i}
                            className={`size-3 rounded-full border border-cuero ${i < e.max - e.usados ? "bg-oro" : ""}`}
                          />
                        ))}
                      </span>
                      <span className="sr-only">
                        {e.max - e.usados} de {e.max} libres
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <ListaConjuros conjuros={h.conjurosExplicados} />
            </>
          )}
        </>
      )}
      {pestania === "Inventario" && (
        <>
          <p className="text-sm">
            <b>Monedas:</b> {textoMonedas(h.monedas) || "ninguna"}
          </p>
          <p className={`text-sm ${h.carga.velocidadMaxima !== null ? "font-bold text-lacre" : ""}`}>
            <b>Peso:</b> {textoCarga(h.carga).replace(/^carga /, "")}
          </p>
          <LoPuesto hoja={h} sala={sala} />
          {h.pociones.map((p) => (
            <div
              key={p.id}
              className="flex items-center justify-between gap-2 rounded-lg bg-papel-2 px-3 py-1 text-sm"
            >
              <span>
                {p.nombre}
                {p.cantidad > 1 && ` (x${p.cantidad})`}{" "}
                <span className="text-tinta-suave">· cura {p.cura}</span>
              </span>
              <button
                type="button"
                onClick={() => tomar(p)}
                disabled={ocupado || h.pvActual >= h.pvMax}
                className="min-h-11 cursor-pointer rounded-lg bg-lacre px-3 font-bold text-sobre-lacre disabled:cursor-default disabled:opacity-50"
              >
                {h.pvActual >= h.pvMax ? "Estás entero" : "Tomar"}
              </button>
            </div>
          ))}
          {lista(h.lleva, "No llevás nada anotado.")}
        </>
      )}

      <Link
        href={`/sala/${sala}/ficha`}
        className="min-h-11 text-sm text-tinta-suave underline hover:text-lacre"
      >
        Ver tu ficha completa (atributos, salvaciones, rasgos)
      </Link>
    </section>
  );
}

/** Hablar con el DM: escrito o con la voz. Siempre a la vista, abajo de lo que tiene scroll. */
export function FormularioHablar({
  codigo,
  texto,
  setTexto,
  combate,
}: {
  codigo: string;
  /** En combate habla solo quien tiene el turno. */
  combate: Mesa["combate"];
  texto: string;
  setTexto: (t: string) => void;
}) {
  const router = useRouter();
  const [secreto, setSecreto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, startTransition] = useTransition();
  const [conReaccion, setConReaccion] = useState(false);
  const espera = combate?.espera ?? null;
  const reaccion = !!espera?.reaccion && conReaccion;
  const bloqueado = !!espera && !reaccion;

  function enviar(dicho = texto) {
    if (!dicho.trim() || enviando || bloqueado) return;
    startTransition(async () => {
      // Sin red la acción tira: se avisa y el texto queda para reintentar.
      const r = await hablarAccion(codigo, dicho, secreto, reaccion).catch(() => ({
        ok: false as const,
        error: "No hay conexión: tu mensaje no se mandó. Probá de nuevo en un rato.",
      }));
      if (r.ok) {
        setTexto("");
        setSecreto(false);
        setConReaccion(false);
        setError(null);
        // El aviso de Realtime puede llegar mientras la acción sigue en vuelo: quien habla recarga al terminar.
        router.refresh();
      } else setError(r.error);
    });
  }

  return (
    // Siempre a la vista: lo de arriba tiene su propio scroll.
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        enviar();
      }}
    >
      {combate?.miTurno && (
        <div className="flex items-center justify-between gap-2 rounded-xl border-2 border-dorado bg-oro/10 py-1 pr-1 pl-3">
          <p role="status" className="font-bold text-lacre">
            ¡Es tu turno!
          </p>
          {/* Le avisa al DM: él cierra tu turno, narra y mueve a los que siguen. */}
          <button
            type="button"
            disabled={enviando}
            onClick={() => enviar("Termino mi turno.")}
            className="flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-cuero-oscuro px-3 text-sm font-bold text-sobre-lacre disabled:opacity-60"
          >
            <Check aria-hidden className="size-4" /> Terminar turno
          </button>
        </div>
      )}
      {/* Falta la iniciativa de otro (si la que falta es la tuya, tenés el botón para tirarla). */}
      {combate?.faltanIniciativa &&
        !combate.participantes.some((p) => p.mio && combate.faltanIniciativa!.includes(p.nombre)) && (
          <Saltear
            key={combate.paraSaltear}
            codigo={codigo}
            faltan={combate.paraSaltear}
            texto={`${combate.faltanIniciativa.join(" y ")} no contesta: que el sistema tire su iniciativa`}
          />
        )}
      {espera && (
        <div className="flex flex-col gap-1 rounded-xl border border-linea bg-papel-2 px-3 py-2 text-sm">
          <p role="status" className="flex items-start gap-2">
            <Hourglass aria-hidden className="mt-0.5 size-4 shrink-0 text-cuero" />
            <span>
              <b>Es el turno de {espera.de}.</b> Podés ir escribiendo: se manda cuando te toque.
            </span>
          </p>
          {espera.reaccion && (
            <label className="flex min-h-11 cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={conReaccion}
                onChange={(e) => setConReaccion(e.target.checked)}
                className="size-5 accent-lacre"
              />
              Usar mi reacción ahora (una por ronda)
            </label>
          )}
          <Saltear
            key={combate!.paraSaltear}
            codigo={codigo}
            faltan={combate!.paraSaltear}
            texto={`${espera.de} no contesta: saltear su turno`}
          />
        </div>
      )}
      <label htmlFor="hablar" className="text-sm font-bold bajo:sr-only">
        ¿Qué hace tu personaje?
      </label>
      <textarea
        id="hablar"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => {
          // Enter manda; Shift+Enter baja de línea.
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            enviar();
          }
        }}
        maxLength={2000}
        rows={2}
        placeholder="Ej.: Me acerco a la tabernera y le pregunto por el faro"
        aria-describedby={error ? "hablar-error" : undefined}
        className="rounded-xl border border-linea bg-pergamino p-3"
      />
      {error && (
        <p id="hablar-error" role="alert" className="text-sm text-enemigo">
          {error}
        </p>
      )}
      <div className="flex items-center justify-between gap-2">
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={secreto}
            onChange={(e) => setSecreto(e.target.checked)}
            className="size-5 accent-lacre"
          />
          En secreto (solo el DM)
        </label>
        <button
          type="submit"
          disabled={enviando || bloqueado || !texto.trim()}
          className="min-h-11 cursor-pointer rounded-xl bg-lacre px-5 font-bold text-sobre-lacre shadow-sm transition-colors hover:bg-[#741818] disabled:cursor-default disabled:opacity-50"
        >
          {enviando ? "Mandando…" : bloqueado ? "Esperá" : "Mandar"}
        </button>
      </div>
      <BotonHablar
        deshabilitado={enviando || bloqueado}
        alOir={setTexto}
        alTerminar={(dicho) => {
          setTexto(dicho);
          enviar(dicho);
        }}
      />
    </form>
  );
}

/** Cuando quien tiene el turno hace rato que no juega: cualquiera puede pedir que la pelea siga. */
function Saltear({ codigo, texto, faltan }: { codigo: string; texto: string; faltan: number }) {
  const router = useRouter();
  const [listo, setListo] = useState(faltan === 0);
  const [error, setError] = useState<string | null>(null);
  const [salteando, startTransition] = useTransition();
  useEffect(() => {
    const t = setTimeout(() => setListo(true), faltan);
    return () => clearTimeout(t);
  }, [faltan]);
  if (!listo) return null;
  return (
    <>
      <button
        type="button"
        disabled={salteando}
        onClick={() =>
          startTransition(async () => {
            const r = await saltearAccion(codigo).catch(() => ({
              ok: false as const,
              error: "No hay conexión. Probá de nuevo en un rato.",
            }));
            setError(r.ok ? null : r.error);
            router.refresh();
          })
        }
        className="min-h-11 cursor-pointer rounded-lg border border-cuero bg-papel px-3 font-bold disabled:opacity-60"
      >
        {salteando ? "Un momento…" : texto}
      </button>
      {error && (
        <p role="alert" className="text-enemigo">
          {error}
        </p>
      )}
    </>
  );
}

/** Las condiciones que le puso el DM (envenenado, derribado…), como etiquetas. */
export function Condiciones({ lista, className = "" }: { lista: string[]; className?: string }) {
  return (
    <ul aria-label="Condiciones" className={`flex flex-wrap gap-1 ${className}`}>
      {lista.map((c) => (
        <li
          key={c}
          title={AYUDA_CONDICION[c]}
          className="rounded-full border border-enemigo/60 bg-enemigo/10 px-2 text-xs font-bold text-enemigo capitalize"
        >
          {c}
        </li>
      ))}
    </ul>
  );
}

/** Qué hace cada condición, en criollo (SRD 5.1). */
const AYUDA_CONDICION: Record<string, string> = {
  agarrado: "No te podés mover",
  asustado: "Desventaja mientras ves lo que te asusta",
  aturdido: "No podés actuar; te pegan con ventaja",
  cegado: "Atacás con desventaja y te pegan con ventaja",
  derribado: "En el piso: atacás con desventaja; de cerca te pegan con ventaja",
  ensordecido: "No oís nada",
  envenenado: "Desventaja en ataques y pruebas",
  hechizado: "No podés atacar a quien te hechizó",
  incapacitado: "No podés actuar",
  invisible: "Atacás con ventaja y te pegan con desventaja",
  paralizado: "No podés moverte ni actuar; de cerca, cada golpe es crítico",
  petrificado: "Convertido en piedra: no podés actuar",
  restringido: "Atrapado: atacás con desventaja y te pegan con ventaja",
};
