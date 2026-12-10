"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { Mesa } from "@/modulos/dm";
import { alcanzables, nombreCasilla, OBSTACULO, type Casilla } from "@/modulos/reglas";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { BookOpen, Swords, UserRound } from "lucide-react";
import { abrirCanalSala } from "../canal";
import { D20 } from "../dado";
import {
  comprarAccion,
  hablarAccion,
  moverAccion,
  proponerVotacionAccion,
  tirarPedidaAccion,
  votarAccion,
} from "./acciones";
import { HojaPersonaje } from "../ficha/hoja";
import { MapaDelMundo } from "./mundo";
import { BotonHablar, Escuchar, VozDelDm } from "./voz";

/** Las columnas del costado quedan fijas mientras la narración corre. */
const pegado = "xl:sticky xl:top-4 xl:max-h-[calc(100dvh-2rem)] xl:self-start xl:overflow-y-auto";

export function PanelMesa({ mesa }: { mesa: Mesa }) {
  const router = useRouter();
  const [conexion, setConexion] = useState<"conectando" | "conectado" | "reconectando">("conectando");
  // Lo que el DM está narrando ahora, antes de que llegue el mensaje final.
  const [parcial, setParcial] = useState<{ turno: string; texto: string } | null>(null);
  const finRef = useRef<HTMLDivElement>(null);
  // Para la voz: el canal conectado y quién anuncia ser el parlante de la mesa.
  const [pantalla] = useState(() => crypto.randomUUID());
  const [canal, setCanal] = useState<RealtimeChannel | null>(null);
  const [presencia, setPresencia] = useState<Record<string, { parlante?: number }[]>>({});
  // En el celu se ve una cosa por vez: primero tu personaje (para hablar), si tenés.
  const [pestania, setPestania] = useState<"yo" | "mesa">(mesa.tienePersonaje ? "yo" : "mesa");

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
    finRef.current?.scrollIntoView({ block: "end" });
  }, [ultimo, verParcial?.texto]);

  const columna = "min-w-0 flex-col gap-4";
  // En la compu van las tres columnas; en el celu o la tablet, una por pestaña.
  const verMesa = pestania === "mesa" ? "flex" : "hidden xl:flex";
  const pestanias = [
    { id: "yo", nombre: "Tu personaje", Icono: UserRound },
    { id: "mesa", nombre: "La mesa", Icono: BookOpen },
  ] as const;

  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label="Qué ver" className="grid grid-cols-2 gap-2 xl:hidden">
        {pestanias.map(({ id, nombre, Icono }) => (
          <button
            key={id}
            type="button"
            aria-pressed={pestania === id}
            onClick={() => setPestania(id)}
            className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border font-bold ${
              pestania === id ? "border-lacre bg-lacre text-sobre-lacre" : "border-linea bg-papel-2"
            }`}
          >
            <Icono aria-hidden className="size-5" /> {nombre}
          </button>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem_24rem]">
        {/* La página del libro: lo que narra el DM. */}
        <section aria-label="Narración del DM" className={`${columna} ${verMesa}`}>
          {mesa.combate && <Combate combate={mesa.combate} />}
          <header>
            <p className="text-sm font-bold tracking-wide text-oro uppercase">{mesa.nombre}</p>
            <h1 className="font-titulo text-4xl font-bold text-lacre">{mesa.escena ?? mesa.mision.titulo}</h1>
          </header>

          {conexion === "reconectando" && (
            <p role="status" className="rounded-xl border border-enemigo bg-papel p-3">
              Se cortó la conexión. Reconectando… Lo que pase mientras tanto aparece cuando vuelva.
            </p>
          )}

          {mesa.combate?.participantes.some((p) => p.pos) && (
            <Mapa codigo={mesa.codigo} combate={mesa.combate} />
          )}

          {mesa.acertijo && (
            <section
              aria-labelledby="acertijo-titulo"
              className="rounded-xl border-2 border-oro bg-papel p-4"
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

          <ol className="flex flex-col gap-4" aria-live="polite" aria-label="Narración">
            {mesa.mensajes.length === 0 && (
              <li className="text-tinta-suave">Todavía nadie habló. Contale al DM qué hace tu personaje.</li>
            )}
            {mesa.mensajes.map((m) => (
              <li key={m.id}>
                <Mensaje m={m} />
              </li>
            ))}
          </ol>
          {verParcial ? (
            <p aria-hidden className="font-narracion text-xl leading-relaxed whitespace-pre-line">
              {verParcial.texto}
            </p>
          ) : (
            mesa.pensando && <p className="text-tinta-suave italic">El DM está pensando…</p>
          )}
          <div ref={finRef} />
          <DadoDeLaMesa tiradas={mesa.tiradas} />
        </section>

        {/* Al costado: dónde están, cómo está el grupo y lo que se decide entre todos. */}
        <aside aria-label="La mesa" className={`${columna} ${verMesa} ${pegado}`}>
          {mesa.mundo && !mesa.combate?.participantes.some((p) => p.pos) && (
            <MapaDelMundo mundo={mesa.mundo} />
          )}
          {mesa.grupo.length > 0 && (
            <section aria-labelledby="grupo-titulo" className="rounded-xl border border-linea bg-papel-2 p-3">
              <h2 id="grupo-titulo" className="font-titulo text-xl font-bold">
                El grupo
              </h2>
              <ul className="mt-2 flex flex-col gap-2">
                {mesa.grupo.map((p) => (
                  <li key={p.nombre} className="text-sm">
                    <p className="flex justify-between gap-2">
                      <span className="font-bold">{p.nombre}</span>
                      <span className="text-tinta-suave">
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
                        className="h-full rounded-full bg-vida"
                        style={{ width: `${Math.round((100 * Math.max(0, p.pv)) / Math.max(1, p.pvMax))}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="rounded-xl border border-linea bg-papel p-3">
            <p className="text-sm font-bold tracking-wide text-oro uppercase">Misión actual</p>
            <p className="font-titulo text-xl font-bold">{mesa.mision.titulo}</p>
            {mesa.mision.descripcion && <p className="mt-1 text-sm">{mesa.mision.descripcion}</p>}
          </div>
          {mesa.votacion ? (
            <Votacion codigo={mesa.codigo} votacion={mesa.votacion} puedeVotar={mesa.tienePersonaje} />
          ) : (
            mesa.tienePersonaje && <ProponerVotacion codigo={mesa.codigo} />
          )}
          <VozDelDm
            campaniaId={mesa.campaniaId}
            mensajes={mesa.mensajes}
            // Al reconectar se vuelve a pasar: la presencia se anuncia de nuevo.
            canal={conexion === "conectado" ? canal : null}
            pantalla={pantalla}
            presencia={presencia}
          />
          {mesa.pnj.length > 0 && (
            <section aria-labelledby="pnj-titulo" className="flex flex-col gap-2">
              <h2 id="pnj-titulo" className="font-titulo text-2xl font-bold">
                Personajes que conocieron
              </h2>
              <ul className="flex flex-col gap-2">
                {mesa.pnj.map((n) => (
                  <li
                    key={n.nombre}
                    className={`rounded-xl border border-linea bg-papel px-3 py-2 text-sm ${n.vivo ? "" : "opacity-60"}`}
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
            </section>
          )}
          {mesa.facciones.length > 0 && (
            <section aria-labelledby="facciones-titulo" className="flex flex-col gap-2">
              <h2 id="facciones-titulo" className="font-titulo text-2xl font-bold">
                Facciones
              </h2>
              <ul className="flex flex-col gap-2">
                {mesa.facciones.map((f) => (
                  <li key={f.nombre} className="rounded-xl border border-linea bg-papel px-3 py-2 text-sm">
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
            </section>
          )}
          <h2 className="font-titulo text-2xl font-bold">Tiradas</h2>
          {mesa.tiradas.length === 0 ? (
            <p className="text-tinta-suave">Cuando alguien tire dados, aparece acá.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {mesa.tiradas.map((t) => (
                <li key={t.id} className="rounded-xl border border-linea bg-papel px-3 py-2 text-sm">
                  {t.texto}
                </li>
              ))}
            </ul>
          )}
          <Link href={`/sala/${mesa.codigo}/cronica`} className="text-tinta-suave underline">
            Crónica de la campaña
          </Link>
        </aside>

        {/* Tu panel: lo que te toca a vos. */}
        <aside
          aria-label="Tu personaje"
          className={`${columna} ${pestania === "yo" ? "flex" : "hidden xl:flex"} ${pegado}`}
        >
          <Pendientes codigo={mesa.codigo} pendientes={mesa.pendientes} />
          {mesa.misionesPersonales.length > 0 && (
            <div className="flex flex-col gap-3 rounded-xl border-2 border-dashed border-oro bg-papel p-4">
              <p className="text-sm font-bold tracking-wide text-oro uppercase">
                Tus misiones personales · solo vos las ves
              </p>
              {mesa.misionesPersonales
                .filter((m) => m.estado === "activa")
                .map((m) => (
                  <div key={m.titulo}>
                    <p className="font-titulo text-xl font-bold">{m.titulo}</p>
                    {m.descripcion && <p className="mt-1">{m.descripcion}</p>}
                  </div>
                ))}
              {mesa.misionesPersonales.some((m) => m.estado !== "activa") && (
                <ul className="text-sm text-tinta-suave">
                  {mesa.misionesPersonales
                    .filter((m) => m.estado !== "activa")
                    .map((m) => (
                      <li key={m.titulo}>
                        {m.estado === "completada" ? "✓ Cumplida" : "✗ Perdida"}: {m.titulo}
                      </li>
                    ))}
                </ul>
              )}
            </div>
          )}

          {mesa.tienePersonaje ? (
            <FormularioHablar codigo={mesa.codigo} sugerencias={mesa.sugerencias} />
          ) : (
            <Link
              href={`/sala/${mesa.codigo}/personaje`}
              className="flex min-h-12 items-center justify-center rounded-xl bg-lacre px-5 font-bold text-sobre-lacre"
            >
              Para jugar, sumá tu personaje
            </Link>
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
          {mesa.hoja && <HojaPersonaje hoja={mesa.hoja} sala={mesa.codigo} />}
        </aside>
      </div>
    </div>
  );
}

function Combate({ combate }: { combate: NonNullable<Mesa["combate"]> }) {
  return (
    <section aria-labelledby="combate-titulo" className="flex flex-col gap-2">
      <h2 id="combate-titulo" className="sr-only">
        Combate
      </h2>
      <p aria-live="polite" className="text-sm text-tinta-suave">
        Combate · ronda {combate.ronda} · turno de <strong className="text-tinta">{combate.turnoDe}</strong>
      </p>
      <ol className="flex flex-wrap gap-2" aria-label="Orden de iniciativa">
        {combate.participantes.map((p) => (
          <li
            key={p.nombre}
            className={`flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-sm ${
              p.actual
                ? "border-lacre bg-lacre text-sobre-lacre"
                : p.enemigo
                  ? "border-enemigo/60 bg-papel"
                  : "border-linea bg-papel-2"
            } ${p.estado === "caído" || p.estado === "muerto" ? "line-through opacity-60" : ""}`}
          >
            {p.enemigo && <Swords aria-hidden className="size-4" />}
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
            {p.actual && <span className="sr-only"> (su turno)</span>}
          </li>
        ))}
      </ol>
    </section>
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
    const t = setTimeout(() => setActual(null), 4000);
    return () => clearTimeout(t);
  }, [actual]);
  if (!actual) return null;
  return (
    <div
      role="status"
      className="fixed bottom-4 left-1/2 z-30 flex w-[min(28rem,calc(100%-2rem))] -translate-x-1/2 items-center gap-3 rounded-2xl border-2 border-cuero bg-papel p-3 shadow-xl"
    >
      <D20 key={actual.id} valor={actual.dado!} exito={actual.exito} tamanio="size-16" />
      <p className="text-sm">{actual.texto}</p>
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
          <p key={t.personaje} role="status" className="rounded-xl border border-linea bg-papel px-3 py-2">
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
      <summary className="min-h-11 cursor-pointer py-2 text-tinta-suave">
        ¿No se ponen de acuerdo? Proponé una votación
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
      <p
        className={`ml-auto w-fit max-w-[85%] rounded-xl bg-papel-2 px-4 py-2 ${m.secreto ? "border-2 border-dashed border-lacre" : ""}`}
      >
        {m.secreto && <span className="block text-sm font-bold text-lacre">En secreto · solo el DM</span>}
        <span className="font-bold">{m.nombre ?? "Alguien"}:</span> {m.contenido}
      </p>
    );
  }
  if (m.autor === "sistema") return <p className="text-tinta-suave italic">{m.contenido}</p>;
  return (
    <div className={m.secreto ? "rounded-xl border-2 border-dashed border-lacre p-3" : ""}>
      {m.secreto && <p className="text-sm font-bold text-lacre">Solo para vos</p>}
      <p className="font-narracion text-xl leading-relaxed whitespace-pre-line">{m.contenido}</p>
      <Escuchar texto={m.contenido} />
    </div>
  );
}

function FormularioHablar({ codigo, sugerencias }: { codigo: string; sugerencias: Mesa["sugerencias"] }) {
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [secreto, setSecreto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, startTransition] = useTransition();

  function enviar(dicho = texto) {
    if (!dicho.trim() || enviando) return;
    startTransition(async () => {
      // Sin red la acción tira: se avisa y el texto queda para reintentar.
      const r = await hablarAccion(codigo, dicho, secreto).catch(() => ({
        ok: false as const,
        error: "No hay conexión: tu mensaje no se mandó. Probá de nuevo en un rato.",
      }));
      if (r.ok) {
        setTexto("");
        setSecreto(false);
        setError(null);
        // El aviso de Realtime puede llegar mientras la acción sigue en vuelo: quien habla recarga al terminar.
        router.refresh();
      } else setError(r.error);
    });
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        enviar();
      }}
    >
      <label htmlFor="hablar" className="font-bold">
        ¿Qué hace tu personaje?
      </label>
      {sugerencias.length > 0 && (
        <div className="flex flex-col gap-1">
          <p id="ideas" className="text-sm text-tinta-suave">
            Ideas para tu personaje (tocá una para usarla o cambiarla):
          </p>
          <ul aria-labelledby="ideas" className="flex flex-wrap gap-2">
            {sugerencias.map((s) => (
              <li key={s.texto}>
                <button
                  type="button"
                  onClick={() => {
                    setTexto(s.texto);
                    document.getElementById("hablar")?.focus();
                  }}
                  className="min-h-11 cursor-pointer rounded-xl border border-linea bg-papel-2 px-3 py-2 text-left text-sm hover:border-lacre"
                >
                  {s.texto}
                  {s.detalle && <span className="text-tinta-suave"> · {s.detalle}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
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
        className="rounded-xl border border-linea bg-papel p-3"
      />
      {error && (
        <p id="hablar-error" role="alert" className="text-enemigo">
          {error}
        </p>
      )}
      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={secreto}
          onChange={(e) => setSecreto(e.target.checked)}
          className="size-5 accent-lacre"
        />
        En secreto: solo lo ve el DM (para robar, mentir o algo que los demás no deben saber)
      </label>
      <button
        type="submit"
        disabled={enviando || !texto.trim()}
        className="min-h-12 cursor-pointer rounded-xl bg-lacre px-5 font-bold text-sobre-lacre disabled:cursor-default disabled:opacity-60"
      >
        {enviando ? "Mandando…" : secreto ? "Decírselo al DM en secreto" : "Mandar"}
      </button>
      <BotonHablar
        deshabilitado={enviando}
        alOir={setTexto}
        alTerminar={(dicho) => {
          setTexto(dicho);
          enviar(dicho);
        }}
      />
    </form>
  );
}
