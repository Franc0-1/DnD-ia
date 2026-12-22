"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import type { Sala } from "@/modulos/campania";
import { expulsarAccion, gestionarCampaniaAccion } from "../../acciones-sala";
import { abrirCanalSala } from "./canal";
import { Retrato } from "./mesa/retrato";

type Miembro = Sala["miembros"][number];

export function Lobby({ sala, yo }: { sala: Sala; yo: Miembro }) {
  // Quién tiene la sala abierta ahora: id → nombre.
  const [conectados, setConectados] = useState<Record<string, string>>({});
  const [estado, setEstado] = useState<"conectando" | "conectado" | "error">("conectando");
  const [copiado, setCopiado] = useState(false);
  const router = useRouter();
  const [enCurso, startTransition] = useTransition();
  const [aSacar, setASacar] = useState<string | null>(null);
  // Los que saqué pueden seguir con la página abierta: que no vuelvan a aparecer por la presencia.
  const [sacados, setSacados] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const admin = yo.rol === "duenio";

  function hacer(accion: () => Promise<{ error: string } | null>, alTerminar?: () => void) {
    startTransition(async () => {
      const r = await accion().catch(() => ({ error: "No hay conexión: probá de nuevo en un rato." }));
      setError(r?.error ?? null);
      if (!r) alTerminar?.();
      setASacar(null);
      router.refresh();
    });
  }

  useEffect(
    () =>
      abrirCanalSala(sala.id, { presence: { key: yo.id } }, (canal) =>
        canal
          .on("presence", { event: "sync" }, () => {
            const estadoPresencia = canal.presenceState<{ nombre: string }>();
            setConectados(
              Object.fromEntries(
                // Solo los que anuncian su nombre: la mesa también anuncia su parlante en este canal.
                Object.entries(estadoPresencia)
                  .filter(([, metas]) => metas.some((m) => m.nombre))
                  .map(([id, metas]) => [id, metas.find((m) => m.nombre)!.nombre]),
              ),
            );
          })
          .subscribe((s) => {
            if (s === "SUBSCRIBED") {
              setEstado("conectado");
              void canal.track({ nombre: yo.nombre });
            } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") setEstado("error");
          }),
      ),
    [sala.id, yo.id, yo.nombre],
  );

  // Los que se unieron después de abrir la página aparecen por la presencia.
  const nuevos: Miembro[] = Object.entries(conectados)
    .filter(([id]) => !sala.miembros.some((m) => m.id === id) && !sacados.includes(id))
    .map(([id, nombre]) => ({ id, nombre, rol: "jugador", personaje: null }));
  const jugadores = [...sala.miembros, ...nuevos];
  const enLinea = jugadores.filter((j) => j.id in conectados).length;

  async function copiarEnlace() {
    await navigator.clipboard.writeText(`${location.origin}/sala/${sala.codigo}`);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  }

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <p className="text-tinta-suave">Sala de espera</p>
        <h1 className="font-titulo text-4xl font-bold text-lacre">{sala.nombre}</h1>
        <p className="text-tinta-suave">
          {sala.modoMuerte === "suave"
            ? "Nadie muere: a 0 PV se queda inconsciente."
            : "Se puede morir, como en el libro."}
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-linea bg-papel p-5">
        <div>
          <p className="text-sm text-tinta-suave">Código para tus amigos</p>
          <p className="font-titulo text-4xl font-bold tracking-[0.3em]">{sala.codigo}</p>
        </div>
        <button
          type="button"
          onClick={copiarEnlace}
          className="min-h-11 cursor-pointer rounded-xl border border-cuero px-4 font-bold text-cuero"
        >
          {copiado ? "¡Enlace copiado!" : "Copiar enlace"}
        </button>
        {admin && (
          <div className="flex w-full flex-wrap items-center gap-3 border-t border-linea pt-3">
            <p className="text-sm text-tinta-suave">
              {sala.cerrada
                ? "Sala cerrada: nadie nuevo puede entrar con el código."
                : "Cualquiera con el código puede entrar."}
            </p>
            <button
              type="button"
              disabled={enCurso}
              onClick={() =>
                hacer(() => gestionarCampaniaAccion(sala.codigo, sala.cerrada ? "abrir" : "cerrar"))
              }
              className="min-h-11 cursor-pointer rounded-xl border border-linea bg-papel-2 px-4 text-sm font-bold disabled:cursor-wait disabled:opacity-60"
            >
              {sala.cerrada ? "Abrir la sala" : "Cerrar la sala a gente nueva"}
            </button>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="text-lacre">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-3">
        <h2 className="font-titulo text-2xl font-bold" aria-live="polite">
          {estado === "conectando" && "Conectando…"}
          {estado === "error" && "Se cortó la conexión con la sala. Reconectando…"}
          {estado === "conectado" && `Jugadores (${enLinea} de ${jugadores.length} en la sala)`}
        </h2>
        <ul className="flex flex-col gap-2" aria-live="polite">
          {jugadores.map((j) => {
            const presente = j.id in conectados;
            return (
              <li
                key={j.id}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-linea bg-papel px-4 py-3"
              >
                <span
                  aria-hidden
                  className={`size-3 rounded-full ${presente ? "bg-vida" : "border border-tinta-suave"}`}
                />
                {j.personaje && (
                  <Retrato clase={j.personaje.clase} foto={j.personaje.foto} tamanio="size-10" />
                )}
                <span className="flex flex-col">
                  <span className="font-bold">
                    {j.nombre}
                    {j.id === yo.id && " (vos)"}
                    {j.rol === "duenio" && (
                      <span className="font-normal text-tinta-suave"> · creó la sala</span>
                    )}
                  </span>
                  <span className="text-sm text-tinta-suave">
                    {j.personaje ? `${j.personaje.nombre}, ${j.personaje.clases}` : "sin personaje todavía"}
                  </span>
                </span>
                <span className="ml-auto text-sm text-tinta-suave">
                  {presente ? "en la sala" : "no está"}
                </span>
                {admin && j.id !== yo.id && sala.miembros.some((m) => m.id === j.id) && (
                  <span className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
                    {aSacar === j.id ? (
                      <>
                        <span className="text-sm">
                          {j.personaje ? `Se borra ${j.personaje.nombre}.` : "¿Seguro?"}
                        </span>
                        <button
                          type="button"
                          disabled={enCurso}
                          onClick={() =>
                            hacer(
                              () => expulsarAccion(sala.codigo, j.id),
                              () => setSacados((s) => [...s, j.id]),
                            )
                          }
                          className="min-h-11 cursor-pointer rounded-lg bg-lacre px-3 text-sm font-bold text-sobre-lacre disabled:cursor-wait disabled:opacity-60"
                        >
                          Sí, sacar a {j.nombre}
                        </button>
                        <button
                          type="button"
                          onClick={() => setASacar(null)}
                          className="min-h-11 cursor-pointer rounded-lg border border-linea bg-papel-2 px-3 text-sm"
                        >
                          No
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={enCurso}
                        onClick={() => setASacar(j.id)}
                        aria-label={`Sacar a ${j.nombre} de la sala`}
                        className="min-h-11 cursor-pointer rounded-lg border border-linea bg-papel-2 px-3 text-sm disabled:opacity-60"
                      >
                        Sacar
                      </button>
                    )}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {yo.personaje ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Link
            href={`/sala/${sala.codigo}/ficha`}
            className="flex min-h-12 flex-1 items-center justify-center rounded-xl bg-lacre px-5 font-bold text-sobre-lacre"
          >
            Tu ficha: tirar dados
          </Link>
          <Link
            href={`/sala/${sala.codigo}/personaje`}
            className="flex min-h-12 items-center justify-center rounded-xl border border-cuero px-5 font-bold text-cuero"
          >
            Cambiar tu personaje
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Link
            href={`/sala/${sala.codigo}/crear`}
            className="flex min-h-12 flex-1 items-center justify-center rounded-xl bg-lacre px-5 font-bold text-sobre-lacre"
          >
            Crear tu personaje con la IA
          </Link>
          <Link
            href={`/sala/${sala.codigo}/personaje`}
            className="flex min-h-12 items-center justify-center rounded-xl border border-cuero px-5 font-bold text-cuero"
          >
            Importar tu personaje (PDF)
          </Link>
        </div>
      )}
      <Link
        href={`/sala/${sala.codigo}/mesa`}
        className="flex min-h-12 items-center justify-center rounded-xl border-2 border-lacre px-5 font-bold text-lacre"
      >
        Ir a la mesa de juego
      </Link>
    </section>
  );
}
