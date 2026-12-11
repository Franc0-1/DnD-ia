"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import type { Mesa } from "@/modulos/dm";
import { alcanzables, nombreCasilla, OBSTACULO, type Casilla } from "@/modulos/reglas";
import type { RealtimeChannel } from "@supabase/supabase-js";
import {
  BookOpen,
  Check,
  Dices,
  Flag,
  ListChecks,
  Lock,
  Map as MapIcono,
  MapPin,
  ScrollText,
  Shield,
  Users,
  Volume2,
  X,
  type LucideIcon,
} from "lucide-react";
import { abrirCanalSala } from "../canal";
import { Dado } from "../dado";
import {
  comprarAccion,
  moverAccion,
  proponerVotacionAccion,
  tirarPedidaAccion,
  votarAccion,
} from "./acciones";
import { MapaDelMundo } from "./mundo";
import { colorVida, EtiquetaResultado, Esquinas, partirResultado } from "./adornos";
import { Retrato } from "./retrato";
import { DadosLibres } from "./dados";
import { FormularioHablar, PanelPersonal } from "./personal";
import { Escuchar, VozDelDm } from "./voz";

/** La letra de lo que narra el DM: como un libro (Newsreader, 21 px, interlineado 1,6). */
const narracion = "font-narracion text-[1.3125rem] leading-[1.6] whitespace-pre-line";

/** Cuántos mensajes (del DM y de los jugadores) quedan en la página; lo anterior se lee en la crónica. */
const MAX_NARRADO = 30;

type Pestania = "historia" | "mapa" | "ficha" | "grupo" | "dados";

export function PanelMesa({ mesa }: { mesa: Mesa }) {
  const router = useRouter();
  const [conexion, setConexion] = useState<"conectando" | "conectado" | "reconectando">("conectando");
  // Lo que el DM está narrando ahora, antes de que llegue el mensaje final.
  const [parcial, setParcial] = useState<{ turno: string; texto: string } | null>(null);
  const hojaRef = useRef<HTMLDivElement>(null);
  // Para la voz: el canal conectado y quién anuncia ser el parlante de la mesa.
  const [pantalla] = useState(() => crypto.randomUUID());
  const [canal, setCanal] = useState<RealtimeChannel | null>(null);
  const [presencia, setPresencia] = useState<Record<string, { parlante?: number }[]>>({});
  // En el celu se ve una cosa por vez, con la barra de abajo; se empieza por la historia, donde está Hablar.
  const [pestania, setPestania] = useState<Pestania>("historia");
  // Lo que vas a decir: las ideas de tu panel lo llenan aunque Hablar esté en otra pestaña.
  const [texto, setTexto] = useState("");
  function usarIdea(idea: string) {
    setTexto(idea);
    setPestania("historia");
    // Después de que se muestre la historia: un cuadro oculto no toma el foco.
    requestAnimationFrame(() => document.getElementById("hablar")?.focus());
  }

  useEffect(() => {
    let espera: ReturnType<typeof setTimeout> | undefined;
    // Un canal ya descartado (desmontaje, doble montaje en dev) todavía avisa CLOSED: se ignora.
    let vivo = true;
    // Un turno manda varios avisos seguidos: se recarga una vez cuando se calman.
    const recargar = () => {
      clearTimeout(espera);
      espera = setTimeout(() => router.refresh(), 250);
    };
    const cerrar = abrirCanalSala(mesa.campaniaId, { presence: { key: pantalla } }, (canal) =>
      canal
        .on("broadcast", { event: "mesa" }, recargar)
        .on("presence", { event: "sync" }, () => setPresencia(canal.presenceState<{ parlante?: number }>()))
        .on("broadcast", { event: "narracion" }, ({ payload }) =>
          setParcial(payload as { turno: string; texto: string }),
        )
        .subscribe((s) => {
          if (!vivo) return;
          if (s === "SUBSCRIBED") {
            setConexion("conectado");
            setCanal(canal);
            // Al (re)conectar se pudo perder algún aviso: se recarga todo.
            recargar();
          } else setConexion("reconectando"); // supabase-js reintenta solo; al volver llega SUBSCRIBED.
        }),
    );
    // Al volver la red o la pestaña (el celular se durmió), se recarga sin esperar al canal.
    const alVolver = () => document.visibilityState === "visible" && recargar();
    window.addEventListener("online", alVolver);
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      vivo = false;
      clearTimeout(espera);
      window.removeEventListener("online", alVolver);
      document.removeEventListener("visibilitychange", alVolver);
      cerrar();
    };
  }, [mesa.campaniaId, router, pantalla]);

  const ultimo = mesa.mensajes.at(-1)?.id;
  // Se deja de mostrar cuando llega el mensaje final del turno, o si el turno ya no está en curso (se perdió).
  const verParcial =
    mesa.pensando && parcial && !mesa.mensajes.some((m) => m.turnoId === parcial.turno) ? parcial : null;
  useEffect(() => {
    const hoja = hojaRef.current;
    const seccion = hoja?.parentElement;
    if (!hoja || !seccion) return;
    // En la compu scrollea la narración; en el celu, la historia entera (la sección que la contiene).
    const bajar = () => [hoja, seccion].forEach((e) => e.scrollTo({ top: e.scrollHeight }));
    bajar();
    // Lo de adentro crece un rato después (la letra, el combate, el título): se sigue bajando mientras tanto.
    const crece = new ResizeObserver(bajar);
    [seccion, ...seccion.children].forEach((e) => crece.observe(e));
    const basta = setTimeout(() => crece.disconnect(), 2000);
    return () => {
      crece.disconnect();
      clearTimeout(basta);
    };
  }, [ultimo, verParcial?.texto, pestania]);

  // En la compu van las tres columnas del alto de la pantalla; en el celu o la tablet, una pestaña por vez.
  const ver = (...cuales: Pestania[]) => (cuales.includes(pestania) ? "flex" : "hidden xl:flex");
  const soloEn = (cual: Pestania) => (pestania === cual ? "contents" : "hidden xl:contents");
  const pestanias = [
    { id: "historia", nombre: "Historia", Icono: BookOpen },
    { id: "mapa", nombre: "Mapa", Icono: MapIcono },
    { id: "ficha", nombre: "Ficha", Icono: Shield },
    { id: "grupo", nombre: "Grupo", Icono: Users },
    { id: "dados", nombre: "Dados", Icono: Dices },
  ] as const;
  const combateConGrilla = mesa.combate?.participantes.some((p) => p.pos);
  // La página es lo que narra el DM; lo que dijeron los jugadores va abajo, como en la maqueta (los últimos 3).
  const narrado = mesa.mensajes.slice(-MAX_NARRADO);
  const hayAnteriores = mesa.mensajes.length > narrado.length;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Fila de arriba: lo que se mira (con su scroll); abajo, Hablar. En la compu, Hablar va al pie de tu panel. */}
      <div
        className={`grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto] gap-x-5 gap-y-3 xl:gap-y-0 ${
          combateConGrilla
            ? "xl:grid-cols-[minmax(0,1fr)_minmax(0,30rem)_21rem] 2xl:grid-cols-[minmax(0,1fr)_minmax(0,36rem)_23rem]"
            : "xl:grid-cols-[minmax(0,1fr)_22rem_21rem] 2xl:grid-cols-[minmax(0,1fr)_26rem_23rem]"
        }`}
      >
        {/* La página del libro: el título, lo que narra el DM (con su propio scroll) y lo último que dijeron. */}
        <section
          aria-label="Narración del DM"
          // En el celu la historia entera scrollea, como un chat (el combate y el título se van para arriba): con la
          // pantalla chica, cajas fijas dejaban a la narración sin lugar. En la compu scrollea solo la narración.
          className={`${ver("historia")} row-start-1 min-h-0 min-w-0 flex-col gap-3 overflow-y-auto xl:row-span-2 xl:overflow-visible`}
        >
          {mesa.combate && (
            <Combate
              combate={mesa.combate}
              clases={Object.fromEntries(mesa.grupo.map((p) => [p.nombre, p.clase]))}
            />
          )}
          <header className="relative flex-none overflow-hidden rounded-2xl border-[3px] border-double border-cuero/40 bg-[radial-gradient(ellipse_at_top_left,#fbf4e2,#ecdcb6)] px-4 py-2.5 shadow-sm sm:px-6 sm:py-3 sm:pr-56">
            <Pueblo />
            <Esquinas />
            <h1 className="relative flex items-center gap-2 font-titulo text-2xl leading-tight sm:text-3xl font-bold text-balance text-lacre xl:text-4xl">
              <ScrollText aria-hidden className="size-7 shrink-0 text-cuero/70" />
              {mesa.escena ?? mesa.mision.titulo}
            </h1>
            <p
              className="relative mt-1 flex gap-1.5 text-sm text-tinta-suave"
              title={mesa.mision.descripcion ?? undefined}
            >
              <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-lacre" />
              <span className="line-clamp-2">
                <b className="text-tinta">Misión:</b> {mesa.mision.titulo}
                {mesa.mision.descripcion && ` · ${mesa.mision.descripcion}`}
              </span>
            </p>
          </header>

          {conexion === "reconectando" && (
            <p role="status" className="flex-none rounded-xl border border-enemigo bg-papel p-3">
              Se cortó la conexión. Reconectando… Lo que pase mientras tanto aparece cuando vuelva.
            </p>
          )}

          {mesa.acertijo && (
            <section
              aria-labelledby="acertijo-titulo"
              className="max-h-[40%] flex-none overflow-y-auto rounded-xl border-2 border-oro bg-papel p-4"
            >
              <p className="text-sm font-bold tracking-wide text-oro uppercase">Acertijo</p>
              <h2 id="acertijo-titulo" className="font-titulo text-2xl font-bold">
                {mesa.acertijo.titulo}
              </h2>
              <p className="mt-1 font-narracion text-lg leading-relaxed whitespace-pre-line">
                {mesa.acertijo.enunciado}
              </p>
              {mesa.acertijo.pistas.length > 0 && (
                <ol className="mt-2 list-inside list-decimal text-tinta-suave">
                  {mesa.acertijo.pistas.map((pista) => (
                    <li key={pista}>Pista: {pista}</li>
                  ))}
                </ol>
              )}
              <p className="mt-2 text-sm text-tinta-suave">
                Decile al DM tu respuesta, o qué revisás para buscar una pista.
              </p>
            </section>
          )}

          <div
            ref={hojaRef}
            className="flex-none papel-viejo rounded-2xl border border-cuero/25 px-5 py-4 shadow-[inset_0_0_30px_rgba(91,70,54,0.18)] sm:px-8 xl:min-h-0 xl:flex-1 xl:overflow-y-auto xl:[scrollbar-gutter:stable]"
          >
            <div className="mx-auto flex max-w-[46rem] flex-col gap-5 pb-2">
              {hayAnteriores && (
                <p className="text-sm text-tinta-suave">
                  Lo anterior está en la{" "}
                  <Link href={`/sala/${mesa.codigo}/cronica`} className="underline hover:text-lacre">
                    crónica
                  </Link>
                  .
                </p>
              )}
              <ol className="flex flex-col gap-5" aria-live="polite" aria-label="Narración">
                {narrado.length === 0 && (
                  <li className="font-narracion text-xl text-tinta-suave">
                    Todavía nadie habló. Contale al DM qué hace tu personaje.
                  </li>
                )}
                {narrado.map((m) => (
                  <li key={m.id}>
                    <Mensaje m={m} />
                  </li>
                ))}
              </ol>
              {verParcial ? (
                <p aria-hidden className={narracion}>
                  {conNegritas(verParcial.texto)}
                  <span className="ml-0.5 inline-block h-[1em] w-0.5 bg-lacre align-[-0.15em] motion-safe:animate-pulse" />
                </p>
              ) : (
                mesa.pensando && <p className="text-tinta-suave italic">El DM está pensando…</p>
              )}
            </div>
          </div>
        </section>

        {/* El costado de la maqueta: el mapa grande, el grupo y la votación. Lo demás, en ventanas. */}
        <aside
          aria-label="La mesa"
          className={`${ver("mapa", "grupo")} row-start-1 min-h-0 min-w-0 flex-col gap-4 overflow-y-auto rounded-2xl border border-linea bg-papel p-4 xl:row-span-2`}
        >
          <div className={soloEn("mapa")}>
            {combateConGrilla && mesa.combate ? (
              <Mapa codigo={mesa.codigo} combate={mesa.combate} />
            ) : mesa.mundo ? (
              <MapaDelMundo mundo={mesa.mundo} />
            ) : (
              <p className="text-tinta-suave xl:hidden">
                Todavía no hay mapa: el DM lo dibuja cuando arranca la aventura.
              </p>
            )}
          </div>
          <div className={soloEn("grupo")}>
            {mesa.grupo.length > 0 && (
              <section
                aria-labelledby="grupo-titulo"
                className="rounded-xl border border-linea bg-papel-2 p-3"
              >
                <h2 id="grupo-titulo" className="font-titulo text-xl font-bold">
                  El grupo
                </h2>
                <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-3">
                  {mesa.grupo.map((p) => (
                    <li key={p.nombre} className="flex min-w-0 items-center gap-2 text-sm">
                      <Retrato clase={p.clase} tamanio="size-8" />
                      <div className="min-w-0 flex-1">
                        <p className="flex justify-between gap-1">
                          <span className="truncate font-bold">{p.nombre}</span>
                          <span className="shrink-0 text-tinta-suave tabular-nums">
                            {p.estado === "consciente" ? `${p.pv}/${p.pvMax} PV` : p.estado}
                          </span>
                        </p>
                        <div
                          role="meter"
                          aria-label={`Puntos de golpe de ${p.nombre}`}
                          aria-valuemin={0}
                          aria-valuemax={p.pvMax}
                          aria-valuenow={p.pv}
                          className="mt-1 h-2 overflow-hidden rounded-full bg-vida-fondo"
                        >
                          <div
                            className={`h-full rounded-full ${colorVida(p.pv, p.pvMax)}`}
                            style={{
                              width: `${Math.round((100 * Math.max(0, p.pv)) / Math.max(1, p.pvMax))}%`,
                            }}
                          />
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {mesa.votacion ? (
              <Votacion codigo={mesa.codigo} votacion={mesa.votacion} puedeVotar={mesa.tienePersonaje} />
            ) : (
              mesa.tienePersonaje && <ProponerVotacion codigo={mesa.codigo} />
            )}
            <nav
              aria-label="Más de la mesa"
              className="mt-auto grid grid-cols-4 gap-1 border-t border-linea pt-2"
            >
              <Ventana titulo="Voz del DM" Icono={Volume2}>
                <VozDelDm
                  campaniaId={mesa.campaniaId}
                  mensajes={mesa.mensajes}
                  // Al reconectar se vuelve a pasar: la presencia se anuncia de nuevo.
                  canal={conexion === "conectado" ? canal : null}
                  pantalla={pantalla}
                  presencia={presencia}
                />
              </Ventana>
              <Ventana titulo={`Personajes (${mesa.pnj.length})`} Icono={Users}>
                <ul className="flex flex-col gap-2 text-sm">
                  {mesa.pnj.length === 0 && (
                    <li className="text-tinta-suave">Todavía no conocieron a nadie.</li>
                  )}
                  {mesa.pnj.map((n) => (
                    <li
                      key={n.nombre}
                      className={`rounded-lg bg-papel-2 px-3 py-2 ${n.vivo ? "" : "opacity-60"}`}
                    >
                      <p>
                        <span className="font-bold">{n.nombre}</span>
                        <span className="text-tinta-suave">
                          {" "}
                          · {n.actitud}
                          {n.faccion && ` · ${n.faccion}`}
                        </span>
                      </p>
                      <p>{n.descripcion}</p>
                    </li>
                  ))}
                </ul>
              </Ventana>
              <Ventana titulo={`Facciones (${mesa.facciones.length})`} Icono={Flag}>
                <ul className="flex flex-col gap-2 text-sm">
                  {mesa.facciones.length === 0 && (
                    <li className="text-tinta-suave">Todavía no hay facciones.</li>
                  )}
                  {mesa.facciones.map((f) => (
                    <li key={f.nombre} className="rounded-lg bg-papel-2 px-3 py-2">
                      <p className="flex items-baseline justify-between gap-2">
                        <span className="font-bold">{f.nombre}</span>
                        <span className={f.reputacion < 0 ? "text-enemigo" : "text-tinta-suave"}>
                          {f.reputacion > 0 ? `+${f.reputacion}` : f.reputacion}
                        </span>
                      </p>
                      <p className="text-tinta-suave">{f.nivel}</p>
                      {f.descripcion && <p>{f.descripcion}</p>}
                    </li>
                  ))}
                </ul>
              </Ventana>
              <Ventana titulo="Tiradas" Icono={Dices}>
                <ListaTiradas codigo={mesa.codigo} tiradas={mesa.tiradas} />
              </Ventana>
            </nav>
          </div>
        </aside>

        {/* Tu panel: tus PV, lo que te toca y tu hoja, con su scroll. En la compu, Hablar va justo abajo. */}
        <aside
          aria-label="Tu personaje"
          className={`${ver("ficha")} row-start-1 min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-linea bg-papel shadow-sm xl:col-start-3 xl:rounded-b-none xl:border-b-0 xl:shadow-none`}
        >
          <PanelPersonal
            codigo={mesa.codigo}
            hoja={mesa.hoja}
            sugerencias={mesa.sugerencias}
            usarIdea={usarIdea}
          >
            {mesa.misionesPersonales.length > 0 && (
              <section
                aria-label="Tus misiones personales"
                className="flex gap-2 rounded-xl border border-dashed border-lacre p-3 text-sm"
              >
                <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-lacre" />
                <div className="flex flex-col gap-1">
                  <p className="font-bold text-lacre">Solo para vos: tus misiones personales</p>
                  {mesa.misionesPersonales.map((m) => (
                    <p key={m.titulo} className={m.estado === "activa" ? "" : "text-tinta-suave"}>
                      {m.estado === "completada" && (
                        <Check aria-label="Cumplida" className="mr-1 inline size-4" />
                      )}
                      {m.estado !== "activa" && m.estado !== "completada" && (
                        <X aria-label="Perdida" className="mr-1 inline size-4" />
                      )}
                      <b>{m.titulo}</b>
                      {m.estado === "activa" && m.descripcion && `: ${m.descripcion}`}
                    </p>
                  ))}
                </div>
              </section>
            )}
            {mesa.tiendas.map((t) => (
              <Tienda
                key={t.pnjId}
                codigo={mesa.codigo}
                tienda={t}
                monedas={mesa.monedas}
                vendibles={mesa.vendibles}
              />
            ))}
          </PanelPersonal>
        </aside>

        {/* Hablar: en el celu, abajo de la historia (como un chat); en la compu, al pie de tu panel. */}
        <div
          className={`${ver("historia")} row-start-2 -mx-3 flex-col gap-2 border-t border-linea bg-papel px-3 py-2 sm:-mx-5 sm:px-5 xl:col-start-3 xl:mx-0 xl:rounded-b-2xl xl:border xl:border-t-linea xl:px-4 xl:pb-3`}
        >
          <Pendientes codigo={mesa.codigo} pendientes={mesa.pendientes} />
          {mesa.hoja ? (
            <>
              <FormularioHablar codigo={mesa.codigo} texto={texto} setTexto={setTexto} />
              {/* En pantallas bajas no entran: quedan en la pestaña Dados. */}
              <div className="[@media(max-height:700px)]:max-xl:hidden">
                <DadosLibres codigo={mesa.codigo} />
              </div>
            </>
          ) : (
            <Link
              href={`/sala/${mesa.codigo}/personaje`}
              className="flex min-h-12 items-center justify-center rounded-xl bg-lacre px-5 font-bold text-sobre-lacre xl:hidden"
            >
              Para jugar, sumá tu personaje
            </Link>
          )}
        </div>

        {/* Solo en el celu: los dados grandes y lo último que se tiró. */}
        <section
          aria-labelledby="dados-titulo"
          className={`${pestania === "dados" ? "flex" : "hidden"} row-start-1 min-h-0 flex-col gap-4 overflow-y-auto rounded-2xl border border-linea bg-papel p-4 xl:hidden`}
        >
          <h2 id="dados-titulo" className="font-titulo text-2xl font-bold">
            Dados
          </h2>
          {mesa.hoja ? (
            <DadosLibres codigo={mesa.codigo} grande />
          ) : (
            <p className="text-tinta-suave">Para tirar dados, sumá tu personaje.</p>
          )}
          <p className="text-sm text-tinta-suave">
            Para lo que el DM no te pide: el daño de tu arma, un d4 de bendición… Lo ve toda la mesa. Las
            tiradas que pide el DM se tiran desde la Historia.
          </p>
          <h3 className="font-bold">Lo último que se tiró</h3>
          <ListaTiradas codigo={mesa.codigo} tiradas={mesa.tiradas} />
        </section>
      </div>

      <nav
        aria-label="Secciones de la mesa"
        className="-mx-3 -mb-3 grid flex-none grid-cols-5 border-t-2 border-dorado/60 bg-cuero-oscuro pb-[env(safe-area-inset-bottom)] sm:-mx-5 sm:-mb-4 xl:hidden"
      >
        {pestanias.map(({ id, nombre, Icono }) => (
          <button
            key={id}
            type="button"
            aria-pressed={pestania === id}
            onClick={() => setPestania(id)}
            className={`flex min-h-14 cursor-pointer flex-col items-center justify-center gap-0.5 text-xs font-bold transition-colors ${
              pestania === id
                ? "bg-white/10 text-dorado shadow-[inset_0_3px_0_var(--color-dorado)]"
                : "text-papel-2/75 hover:bg-white/5 hover:text-white"
            }`}
          >
            <Icono aria-hidden className="size-5" />
            {nombre}
          </button>
        ))}
      </nav>
      <DadoDeLaMesa tiradas={mesa.tiradas} />
    </div>
  );
}

/** Las últimas tiradas de la mesa, con el enlace a la crónica entera. */
function ListaTiradas({ codigo, tiradas }: { codigo: string; tiradas: Mesa["tiradas"] }) {
  return (
    <>
      <ul className="flex flex-col gap-2 text-sm">
        {tiradas.length === 0 ? (
          <li className="text-tinta-suave">Cuando alguien tire dados, aparece acá.</li>
        ) : (
          tiradas.map((t) => (
            <li key={t.id} className="rounded-lg bg-papel-2 px-3 py-2">
              {t.texto}
            </li>
          ))
        )}
      </ul>
      <Link
        href={`/sala/${codigo}/cronica`}
        className="flex min-h-11 items-center gap-2 text-sm underline hover:text-lacre"
      >
        <ScrollText aria-hidden className="size-4" /> Toda la crónica de la campaña
      </Link>
    </>
  );
}

/** Lo que se consulta de vez en cuando: un botón al pie del costado que abre una ventana. */
function Ventana({ titulo, Icono, children }: { titulo: string; Icono: LucideIcon; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => ref.current?.showModal()}
        className="flex min-h-14 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-center text-xs font-bold text-tinta-suave transition-colors hover:bg-papel-2 hover:text-lacre focus-visible:bg-papel-2"
      >
        <Icono aria-hidden className="size-5" />
        {titulo}
      </button>
      {/* El contenido queda montado aunque esté cerrada: la voz del DM sigue leyendo. */}
      <dialog
        ref={ref}
        aria-label={titulo}
        onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-linea bg-papel p-0 text-tinta shadow-xl backdrop:bg-tinta/40"
      >
        <div className="flex items-center justify-between border-b border-linea py-1 pr-1 pl-4">
          <h2 className="font-titulo text-xl font-bold">{titulo}</h2>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            aria-label="Cerrar"
            className="grid size-11 cursor-pointer place-items-center rounded-lg hover:bg-papel-2"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>
        <div className="max-h-[70dvh] overflow-y-auto p-4">{children}</div>
      </dialog>
    </>
  );
}

function Combate({
  combate,
  clases,
}: {
  combate: NonNullable<Mesa["combate"]>;
  /** La clase de cada personaje del grupo, por nombre: para su retrato. */
  clases: Record<string, string>;
}) {
  return (
    <section
      aria-labelledby="combate-titulo"
      className="flex flex-none flex-col gap-2 rounded-2xl border border-linea bg-papel px-3 py-2 shadow-sm"
    >
      <h2 id="combate-titulo" className="sr-only">
        Combate
      </h2>
      <p aria-live="polite" className="text-sm text-tinta-suave">
        Combate · Ronda {combate.ronda} · Turno actual:{" "}
        <strong className="text-tinta">{combate.turnoDe}</strong>
      </p>
      {/* Aliados y enemigos por separado, cada lado en orden de iniciativa; el número es su lugar en la ronda. */}
      <div className="flex flex-col gap-1.5 xl:flex-row xl:gap-4">
        {(
          [
            ["Aliados", combate.participantes.filter((p) => !p.enemigo)],
            ["Enemigos", combate.participantes.filter((p) => p.enemigo)],
          ] as const
        ).map(
          ([lado, lista]) =>
            lista.length > 0 && (
              <div
                key={lado}
                className={`min-w-0 ${lado === "Enemigos" ? "xl:border-l xl:border-linea xl:pl-4" : ""}`}
              >
                <p
                  className={`text-xs font-bold tracking-wide uppercase ${lado === "Enemigos" ? "text-enemigo" : "text-cuero"}`}
                >
                  {lado}
                </p>
                <ol
                  className="-mx-1 mt-1 flex gap-2 overflow-x-auto px-1 pb-1 xl:flex-wrap xl:overflow-visible"
                  aria-label={`${lado}, en orden de iniciativa`}
                >
                  {lista.map((p) => (
                    <Luchador
                      key={p.nombre}
                      p={p}
                      turno={combate.participantes.indexOf(p) + 1}
                      clase={clases[p.nombre]}
                    />
                  ))}
                </ol>
              </div>
            ),
        )}
      </div>
    </section>
  );
}

/** Uno en el orden de combate: retrato, nombre, PV y su lugar en la ronda; brilla si es su turno. */
function Luchador({
  p,
  turno,
  clase,
}: {
  p: NonNullable<Mesa["combate"]>["participantes"][number];
  turno: number;
  clase: string | undefined;
}) {
  const [pv, max] = (p.pv ?? "").split("/").map(Number);
  const fuera = p.estado === "caído" || p.estado === "muerto";
  return (
    <li
      key={p.nombre}
      className={`flex min-h-11 shrink-0 items-center gap-2 rounded-xl border py-1 pr-3 pl-1.5 text-sm ${
        p.actual
          ? "border-dorado bg-lacre text-sobre-lacre shadow-[0_0_0_2px_var(--color-dorado),0_0_14px_rgba(227,194,122,0.8)]"
          : p.enemigo
            ? "border-enemigo/60 bg-papel"
            : "border-linea bg-papel-2"
      } ${fuera ? "opacity-60" : ""}`}
    >
      <span
        className={`w-4 text-center text-xs font-bold tabular-nums ${p.actual ? "" : "text-tinta-suave"}`}
      >
        <span className="sr-only">Turno </span>
        {turno}
      </span>
      <Retrato clase={clase} enemigo={p.enemigo} />
      <span className="flex flex-col">
        <span className={`flex items-baseline gap-1.5 ${fuera ? "line-through" : ""}`}>
          <span className="font-bold">{p.nombre}</span>
          {p.enemigo && (
            <span className="sr-only">
              {p.jefe ? (p.fase === 2 ? ", jefe furioso" : ", jefe") : ", enemigo"}
            </span>
          )}
          {p.jefe && <span aria-hidden>{p.fase === 2 ? "· jefe furioso" : "· jefe"}</span>}
          <span className={p.actual ? "" : "text-tinta-suave"}>
            {p.pv ? `${p.pv} PV` : p.estado}
            {p.pv && p.estado !== "consciente" ? `, ${p.estado}` : ""}
          </span>
        </span>
        {p.pv && max ? (
          <span aria-hidden className="mt-0.5 h-1 overflow-hidden rounded-full bg-black/15">
            <span
              className={`block h-full rounded-full ${p.actual ? "bg-dorado" : colorVida(pv ?? 0, max)}`}
              style={{ width: `${Math.round((100 * Math.max(0, pv ?? 0)) / max)}%` }}
            />
          </span>
        ) : null}
      </span>
      {p.actual && <span className="sr-only"> (su turno)</span>}
    </li>
  );
}

/** Un mensaje de un jugador; si es una tirada, el «éxito» o «fallo» va como etiqueta. */
function ConResultado({ texto }: { texto: string }) {
  const r = partirResultado(texto);
  if (!r.resultado) return texto;
  return (
    <>
      {r.texto}
      <EtiquetaResultado resultado={r.resultado} />
      {r.resto}
    </>
  );
}

/** Lo que el DM marca en **negrita** (markdown), en negrita de verdad; el resto, texto tal cual. */
function conNegritas(texto: string): ReactNode[] {
  return texto.split(/\*\*(.+?)\*\*/gs).map((parte, i) => (i % 2 ? <strong key={i}>{parte}</strong> : parte));
}

/** Un pueblo dibujado a pluma, de adorno en la esquina del título de la escena. */
function Pueblo() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 240 90"
      className="pointer-events-none absolute right-1 bottom-0 h-full w-32 text-cuero/20 sm:right-2 sm:w-52 sm:text-cuero/25"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
    >
      <path d="M0 80 Q60 66 120 74 T240 64" />
      <path d="M40 80 V58 L54 46 L68 58 V78 M48 78 V68 H58 V78" />
      <path d="M78 76 V50 L96 34 L114 50 V74 M90 74 V62 H100 V74 M84 52 H108" />
      <path d="M122 72 V40 H134 V72 M118 40 L128 26 L138 40" />
      <path d="M146 70 V54 L160 42 L174 54 V68 M156 68 V60 H164 V68" />
      <path d="M186 66 Q190 46 196 66 M196 64 Q202 40 210 64 M210 62 Q216 48 222 62" />
      <path d="M150 20 Q156 14 162 20 M172 14 Q178 8 184 14" strokeWidth="1" />
    </svg>
  );
}

/** Lo que dice la ficha: "Goblin 2" → "G2", "Lía" → "Lí". */
const sigla = (nombre: string) => {
  const numero = / (\d+)$/.exec(nombre)?.[1];
  return numero ? `${nombre[0]}${numero}` : nombre.slice(0, 2);
};

/**
 * La grilla del combate. En tu turno se marcan las casillas a las que llegás: tocá una (o arrastrá tu ficha)
 * para moverte. El servidor valida el movimiento; acá solo se marca para ayudar.
 */
function Mapa({ codigo, combate }: { codigo: string; combate: NonNullable<Mesa["combate"]> }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [moviendo, startTransition] = useTransition();
  const fichas = combate.participantes.filter((p) => p.pos && p.estado !== "muerto" && p.estado !== "caído");
  const mia = combate.miTurno ? fichas.find((p) => p.mio && p.actual) : undefined;
  const { tipo, filas, vista } = combate.mapa;
  // Solo se marca adonde se llega por terreno conocido: lo sin explorar cuenta como pared.
  const conocido = { tipo, filas: filas.map((f) => f.replaceAll("?", "#")) };
  const destinos =
    mia && !moviendo
      ? alcanzables(
          mia.pos!,
          combate.restantes,
          fichas.filter((p) => p !== mia).map((p) => p.pos!),
          conocido,
        )
      : [];
  const clave = (c: Casilla) => `${c.x},${c.y}`;
  const libres = new Set(destinos.map(clave));
  const enCasilla = new Map(fichas.map((p) => [clave(p.pos!), p]));

  function mover(c: Casilla) {
    startTransition(async () => {
      const r = await moverAccion(codigo, c.x, c.y).catch(() => ({
        ok: false as const,
        error: "No hay conexión: no te moviste. Probá de nuevo en un rato.",
      }));
      setError(r.ok ? null : r.error);
      router.refresh();
    });
  }

  return (
    <section aria-labelledby="mapa-titulo" className="flex flex-col gap-2">
      <h2 id="mapa-titulo" className="font-titulo text-2xl font-bold">
        Mapa del combate{tipo !== "llano" && ` · ${tipo}`}
      </h2>
      <p className="text-sm text-tinta-suave">
        {mia
          ? `Es tu turno: te quedan ${combate.restantes} pies (${combate.restantes / 5} casillas). Tocá una casilla marcada o arrastrá tu ficha para moverte; después contale al DM qué hacés.`
          : `Cada casilla son 5 pies. Turno de ${combate.turnoDe}.`}
      </p>
      <div className="overflow-x-auto">
        <div
          role="grid"
          aria-label="Grilla del combate"
          className="grid w-max gap-px rounded-lg border-2 border-cuero bg-linea"
          style={{ gridTemplateColumns: `1.5rem repeat(${combate.ancho}, 2.75rem)` }}
        >
          <span aria-hidden className="bg-papel" />
          {Array.from({ length: combate.ancho }, (_, x) => (
            <span key={x} aria-hidden className="bg-papel text-center text-xs text-tinta-suave">
              {nombreCasilla({ x, y: 0 }).slice(0, 1)}
            </span>
          ))}
          {Array.from({ length: combate.alto }, (_, y) => (
            <div key={y} role="row" className="contents">
              <span
                aria-hidden
                className="flex items-center justify-center bg-papel text-xs text-tinta-suave"
              >
                {y + 1}
              </span>
              {Array.from({ length: combate.ancho }, (_, x) => {
                const c = { x, y };
                const p = enCasilla.get(clave(c));
                const libre = libres.has(clave(c));
                const nombre = nombreCasilla(c);
                const terreno = filas[y]![x];
                const fondo =
                  terreno === "?"
                    ? "bg-tinta"
                    : terreno === "#"
                      ? tipo === "bosque"
                        ? "bg-vida"
                        : "bg-tinta-suave"
                      : libre
                        ? "bg-vida/30"
                        : "bg-mapa";
                return (
                  <div
                    key={x}
                    role="gridcell"
                    aria-label={
                      terreno === "?"
                        ? `${nombre}, sin explorar`
                        : terreno === "#"
                          ? `${nombre}, ${OBSTACULO[tipo]}`
                          : undefined
                    }
                    className={`flex size-11 items-center justify-center ${fondo} ${
                      terreno !== "?" && vista[y]![x] !== "1" ? "brightness-75" : ""
                    }`}
                    onDragOver={libre ? (e) => e.preventDefault() : undefined}
                    onDrop={libre ? () => mover(c) : undefined}
                  >
                    {p ? (
                      <span
                        draggable={p === mia}
                        title={`${p.nombre} · ${nombre}`}
                        aria-label={`${p.nombre}${p.enemigo ? ", enemigo" : ""}, ${p.estado}, en ${nombre}${p.actual ? ", tiene el turno" : ""}`}
                        className={`flex size-9 items-center justify-center rounded-full border-2 text-xs font-bold ${
                          p.enemigo
                            ? "border-enemigo bg-enemigo text-sobre-lacre"
                            : "border-cuero bg-cuero text-sobre-lacre"
                        } ${p.actual ? "ring-2 ring-oro ring-offset-1" : ""} ${p === mia ? "cursor-grab" : ""} ${
                          p.estado !== "consciente" && !p.enemigo ? "opacity-60" : ""
                        }`}
                      >
                        {sigla(p.nombre)}
                      </span>
                    ) : libre ? (
                      <button
                        type="button"
                        onClick={() => mover(c)}
                        aria-label={`Moverte a ${nombre}`}
                        className="size-full cursor-pointer hover:bg-vida/40 focus-visible:outline-2 focus-visible:outline-lacre"
                      />
                    ) : null}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <p className="flex flex-wrap gap-3 text-xs text-tinta-suave">
        <span>
          <span className="mr-1 inline-block size-3 rounded-full bg-cuero align-middle" /> personajes
        </span>
        <span>
          <span className="mr-1 inline-block size-3 rounded-full bg-enemigo align-middle" /> enemigos
        </span>
        <span>
          <span className="mr-1 inline-block size-3 rounded-full ring-2 ring-oro align-middle" /> tiene el
          turno
        </span>
        {tipo !== "llano" && (
          <>
            <span>
              <span
                className={`mr-1 inline-block size-3 align-middle ${tipo === "bosque" ? "bg-vida" : "bg-tinta-suave"}`}
              />{" "}
              {OBSTACULO[tipo].replace(/^una? /, "")}
            </span>
            <span>
              <span className="mr-1 inline-block size-3 bg-tinta align-middle" /> sin explorar
            </span>
            <span>
              <span className="mr-1 inline-block size-3 bg-mapa brightness-75 align-middle" /> fuera de la
              vista
            </span>
          </>
        )}
        {mia && (
          <span>
            <span className="mr-1 inline-block size-3 bg-vida/30 align-middle" /> adonde llegás
          </span>
        )}
      </p>
      {error && (
        <p role="alert" className="text-enemigo">
          {error}
        </p>
      )}
    </section>
  );
}

/**
 * Cuando alguien de la mesa tira un d20, aparece el dado rodando con lo que sacó (lo tiró el servidor).
 * Las tiradas que ya estaban al abrir la mesa no se animan.
 */
function DadoDeLaMesa({ tiradas }: { tiradas: Mesa["tiradas"] }) {
  const ultima = tiradas[0];
  const [vista, setVista] = useState(ultima?.id);
  const [actual, setActual] = useState<Mesa["tiradas"][number] | null>(null);
  // Ajustar el estado al cambiar las props, durante el render (el patrón de React para esto).
  if (ultima && ultima.id !== vista) {
    setVista(ultima.id);
    if (ultima.dado != null) setActual(ultima);
  }
  useEffect(() => {
    if (!actual) return;
    // 1,2 s de tirada y unos segundos para leerla.
    const t = setTimeout(() => setActual(null), 5000);
    return () => clearTimeout(t);
  }, [actual]);
  if (!actual) return null;
  return (
    <div
      role="status"
      className="fixed top-14 left-1/2 z-30 xl:top-auto xl:bottom-4 flex w-[min(28rem,calc(100%-2rem))] -translate-x-1/2 items-center gap-3 rounded-2xl border-2 border-cuero bg-papel p-3 shadow-xl"
    >
      <Dado
        key={actual.id}
        caras={actual.caras ?? 20}
        valor={actual.dado!}
        exito={actual.exito}
        tamanio="size-16"
      />
      {/* El texto (con el número) aparece cuando el dado termina de caer. */}
      <p className="text-sm motion-safe:animate-revelar">{actual.texto}</p>
    </div>
  );
}

/** Las tiradas que pidió el DM: la tuya con su botón, las de los demás para que sepan a quién esperan. */
function Pendientes({ codigo, pendientes }: { codigo: string; pendientes: Mesa["pendientes"] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [tirando, startTransition] = useTransition();
  if (pendientes.length === 0) return null;

  function tirar(conInspiracion: boolean) {
    startTransition(async () => {
      const r = await tirarPedidaAccion(codigo, conInspiracion).catch(() => ({
        ok: false as const,
        error: "No hay conexión: no se tiró. Probá de nuevo en un rato.",
      }));
      setError(r.ok ? null : r.error);
      router.refresh();
    });
  }

  return (
    <section aria-label="Tiradas pedidas" className="flex flex-col gap-2">
      {pendientes.map((t) =>
        t.mia ? (
          <div key={t.personaje} className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => tirar(false)}
              disabled={tirando}
              className="min-h-14 cursor-pointer rounded-xl border-2 border-oro bg-lacre px-5 text-lg font-bold text-sobre-lacre disabled:cursor-default disabled:opacity-60"
            >
              {tirando ? "Tirando…" : `Tirar ${t.texto}`}
            </button>
            {t.conInspiracion && (
              <button
                type="button"
                onClick={() => tirar(true)}
                disabled={tirando}
                className="min-h-12 cursor-pointer rounded-xl border-2 border-oro bg-papel px-5 font-bold text-lacre disabled:cursor-default disabled:opacity-60"
              >
                ✦ Tirar con inspiración (ventaja)
              </button>
            )}
          </div>
        ) : (
          <p key={t.personaje} role="status" className="rounded-xl border border-oro/40 bg-oro/10 px-3 py-2">
            Esperando a que <strong>{t.personaje}</strong> tire {t.texto}
          </p>
        ),
      )}
      {error && (
        <p role="alert" className="text-enemigo">
          {error}
        </p>
      )}
    </section>
  );
}

function Tienda({
  codigo,
  tienda: t,
  monedas,
  vendibles,
}: {
  codigo: string;
  tienda: Mesa["tiendas"][number];
  monedas: string | null;
  vendibles: Mesa["vendibles"];
}) {
  const router = useRouter();
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [comprando, startTransition] = useTransition();

  function trato(objeto: { id: string; nombre: string }, venta: boolean) {
    startTransition(async () => {
      const r = await comprarAccion(codigo, t.pnjId, objeto.id, venta).catch(() => ({
        ok: false as const,
        error: "No hay conexión: no se hizo el trato. Probá de nuevo en un rato.",
      }));
      setAviso(
        r.ok
          ? { ok: true, texto: `${venta ? "Vendiste" : "Compraste"} ${objeto.nombre}.` }
          : { ok: false, texto: r.error },
      );
      router.refresh();
    });
  }

  return (
    <section
      aria-label={`Tienda de ${t.mercader}`}
      className="flex flex-col gap-2 rounded-xl border-2 border-oro bg-papel p-4"
    >
      <p className="text-sm font-bold tracking-wide text-oro uppercase">Tienda de {t.mercader}</p>
      {monedas !== null && (
        <p className="text-sm">
          Tenés: <strong>{monedas}</strong>
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {t.objetos.map((o) => (
          <li
            key={o.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-papel-2 px-3 py-2"
          >
            <span>
              {o.nombre}{" "}
              <span className="text-sm text-tinta-suave">
                · {o.precio} · quedan {o.stock}
              </span>
            </span>
            {monedas !== null && (
              <button
                type="button"
                onClick={() => trato(o, false)}
                disabled={comprando || !o.alcanza}
                className="min-h-11 cursor-pointer rounded-lg border-2 border-oro bg-lacre px-4 font-bold text-sobre-lacre disabled:cursor-default disabled:opacity-50"
              >
                {o.alcanza ? "Comprar" : "No te alcanza"}
              </button>
            )}
          </li>
        ))}
      </ul>
      {vendibles.length > 0 && (
        <details>
          <summary className="min-h-11 cursor-pointer py-2 font-bold">Venderle algo (paga la mitad)</summary>
          <ul className="flex flex-col gap-2">
            {vendibles.map((v) => (
              <li
                key={v.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-papel-2 px-3 py-2"
              >
                <span>
                  {v.nombre}
                  {v.cantidad > 1 && ` (x${v.cantidad})`}{" "}
                  <span className="text-sm text-tinta-suave">· te paga {v.paga}</span>
                </span>
                <button
                  type="button"
                  onClick={() => trato(v, true)}
                  disabled={comprando}
                  className="min-h-11 cursor-pointer rounded-lg border-2 border-oro bg-papel px-4 font-bold disabled:cursor-default disabled:opacity-50"
                >
                  Vender
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {aviso && (
        <p role={aviso.ok ? "status" : "alert"} className={aviso.ok ? "text-vida" : "text-enemigo"}>
          {aviso.texto}
        </p>
      )}
    </section>
  );
}

function Votacion({
  codigo,
  votacion: v,
  puedeVotar,
}: {
  codigo: string;
  votacion: NonNullable<Mesa["votacion"]>;
  puedeVotar: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [votando, startTransition] = useTransition();

  function votar(opcion: number) {
    startTransition(async () => {
      const r = await votarAccion(codigo, opcion).catch(() => ({
        ok: false as const,
        error: "No hay conexión: tu voto no llegó. Probá de nuevo en un rato.",
      }));
      setError(r.ok ? null : r.error);
      router.refresh();
    });
  }

  return (
    <section
      aria-label="Votación"
      className="flex flex-col gap-2 rounded-xl border-2 border-oro bg-papel p-4"
    >
      <p className="text-sm font-bold tracking-wide text-oro uppercase">Votación del grupo</p>
      <p className="font-titulo text-xl font-bold">{v.pregunta}</p>
      <div className="flex flex-col gap-2">
        {v.opciones.map((o, i) => (
          <button
            key={o.texto}
            type="button"
            onClick={() => votar(i)}
            disabled={votando || !puedeVotar}
            aria-pressed={v.miVoto === i}
            className={`flex min-h-12 cursor-pointer items-center justify-between gap-2 rounded-xl border-2 px-4 py-2 text-left disabled:cursor-default ${v.miVoto === i ? "border-lacre bg-papel-2 font-bold" : "border-linea bg-papel"}`}
          >
            <span>
              {v.miVoto === i && "✓ "}
              {o.texto}
            </span>
            <span className="text-sm text-tinta-suave">
              {o.votos.length > 0 ? `${o.votos.length}: ${o.votos.join(", ")}` : "sin votos"}
            </span>
          </button>
        ))}
      </div>
      <p className="text-sm text-tinta-suave">
        {v.faltan.length > 0
          ? `Faltan votar: ${v.faltan.join(", ")}. Podés cambiar tu voto hasta que voten todos.`
          : "Votaron todos."}
      </p>
      {error && (
        <p role="alert" className="text-enemigo">
          {error}
        </p>
      )}
    </section>
  );
}

/** Para cuando el grupo no se pone de acuerdo: cualquiera abre una votación; el resultado le llega al DM. */
function ProponerVotacion({ codigo }: { codigo: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [enviando, startTransition] = useTransition();
  const [abierto, setAbierto] = useState(false);

  function proponer(datos: FormData) {
    startTransition(async () => {
      const r = await proponerVotacionAccion(codigo, datos.get("pregunta"), datos.get("opciones")).catch(
        () => ({ ok: false as const, error: "No hay conexión: no se abrió la votación." }),
      );
      setError(r.ok ? null : r.error);
      if (r.ok) setAbierto(false);
      router.refresh();
    });
  }

  return (
    <details open={abierto} onToggle={(e) => setAbierto(e.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-2 gap-y-1 py-1 text-tinta-suave">
        ¿No se ponen de acuerdo?
        <span className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-linea bg-papel px-3 font-bold text-tinta shadow-sm transition-colors hover:border-cuero">
          <ListChecks aria-hidden className="size-4" /> Proponer votación
        </span>
      </summary>
      <form action={proponer} className="flex flex-col gap-2 rounded-xl border-2 border-linea bg-papel p-4">
        <label className="flex flex-col gap-1">
          <span className="font-bold">Pregunta</span>
          <input
            name="pregunta"
            required
            maxLength={200}
            placeholder="¿Entramos a la cripta esta noche?"
            className="min-h-11 rounded-lg border-2 border-linea bg-papel-2 px-3"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-bold">Opciones, una por renglón (de 2 a 6)</span>
          <textarea
            name="opciones"
            required
            rows={3}
            placeholder={"Sí, ahora\nMejor de día"}
            className="rounded-lg border-2 border-linea bg-papel-2 px-3 py-2"
          />
        </label>
        <button
          type="submit"
          disabled={enviando}
          className="min-h-11 cursor-pointer self-start rounded-lg border-2 border-oro bg-lacre px-4 font-bold text-sobre-lacre disabled:cursor-default disabled:opacity-50"
        >
          Abrir la votación
        </button>
        {error && (
          <p role="alert" className="text-enemigo">
            {error}
          </p>
        )}
      </form>
    </details>
  );
}

function Mensaje({ m }: { m: Mesa["mensajes"][number] }) {
  if (m.autor === "jugador") {
    return (
      // Lo que dijo un jugador, entre la narración: como una nota al margen, con su nombre.
      <p
        className={`rounded-r-lg border-l-[3px] bg-white/35 py-2 pr-3 pl-3 ${m.secreto ? "border-dashed border-lacre" : "border-cuero/50"}`}
      >
        {m.secreto && <span className="block text-sm font-bold text-lacre">En secreto · solo el DM</span>}
        <span className="font-bold text-lacre">{m.nombre ?? "Alguien"}:</span>{" "}
        <ConResultado texto={m.contenido} />
      </p>
    );
  }
  if (m.autor === "sistema") return <p className="text-sm text-tinta-suave italic">{m.contenido}</p>;
  return (
    <div className={m.secreto ? "rounded-xl border border-dashed border-lacre p-3" : ""}>
      {m.secreto && (
        <p className="mb-1 flex items-center gap-1.5 text-sm font-bold text-lacre">
          <Lock aria-hidden className="size-4" /> Solo para vos
        </p>
      )}
      <p className={narracion}>{conNegritas(m.contenido)}</p>
      <Escuchar id={m.id} texto={m.contenido} />
    </div>
  );
}
