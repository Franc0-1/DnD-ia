"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { Mesa } from "@/modulos/dm";
import { abrirCanalSala } from "../canal";
import { hablarAccion } from "./acciones";

export function PanelMesa({ mesa }: { mesa: Mesa }) {
  const router = useRouter();
  const [conexion, setConexion] = useState<"conectando" | "conectado" | "reconectando">("conectando");
  // Lo que el DM está narrando ahora, antes de que llegue el mensaje final.
  const [parcial, setParcial] = useState<{ turno: string; texto: string } | null>(null);
  const finRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let espera: ReturnType<typeof setTimeout> | undefined;
    // Un canal ya descartado (desmontaje, doble montaje en dev) todavía avisa CLOSED: se ignora.
    let vivo = true;
    // Un turno manda varios avisos seguidos: se recarga una vez cuando se calman.
    const recargar = () => {
      clearTimeout(espera);
      espera = setTimeout(() => router.refresh(), 250);
    };
    const cerrar = abrirCanalSala(mesa.campaniaId, {}, (canal) =>
      canal
        .on("broadcast", { event: "mesa" }, recargar)
        .on("broadcast", { event: "narracion" }, ({ payload }) =>
          setParcial(payload as { turno: string; texto: string }),
        )
        .subscribe((s) => {
          if (!vivo) return;
          if (s === "SUBSCRIBED") {
            setConexion("conectado");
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
  }, [mesa.campaniaId, router]);

  const ultimo = mesa.mensajes.at(-1)?.id;
  // Se deja de mostrar cuando llega el mensaje final del turno, o si el turno ya no está en curso (se perdió).
  const verParcial =
    mesa.pensando && parcial && !mesa.mensajes.some((m) => m.turnoId === parcial.turno) ? parcial : null;
  useEffect(() => {
    finRef.current?.scrollIntoView({ block: "end" });
  }, [ultimo, verParcial?.texto]);

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
      <section className="flex min-w-0 flex-col gap-4">
        <header className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h1 className="font-titulo text-3xl font-bold text-lacre">{mesa.nombre}</h1>
            {mesa.escena && <p className="text-tinta-suave">Escena: {mesa.escena}</p>}
          </div>
          <Link href={`/sala/${mesa.codigo}`} className="text-tinta-suave underline">
            Volver a la sala
          </Link>
        </header>

        <div className="rounded-xl border border-linea bg-papel p-4">
          <p className="text-sm font-bold tracking-wide text-oro uppercase">Misión actual</p>
          <p className="font-titulo text-2xl font-bold">{mesa.mision.titulo}</p>
          {mesa.mision.descripcion && <p className="mt-1">{mesa.mision.descripcion}</p>}
        </div>

        {conexion === "reconectando" && (
          <p role="status" className="rounded-xl border border-enemigo bg-papel p-3">
            Se cortó la conexión. Reconectando… Lo que pase mientras tanto aparece cuando vuelva.
          </p>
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
      </section>

      <aside className="flex flex-col gap-3 lg:sticky lg:top-6 lg:self-start">
        {mesa.combate && <Combate combate={mesa.combate} />}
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
      </aside>
    </div>
  );
}

function Combate({ combate }: { combate: NonNullable<Mesa["combate"]> }) {
  return (
    <section aria-labelledby="combate-titulo" className="flex flex-col gap-2">
      <h2 id="combate-titulo" className="font-titulo text-2xl font-bold">
        Combate · ronda {combate.ronda}
      </h2>
      <p aria-live="polite">
        Turno de <strong>{combate.turnoDe}</strong>
      </p>
      <ol className="flex flex-col gap-1">
        {combate.participantes.map((p) => (
          <li
            key={p.nombre}
            className={`flex items-center justify-between gap-2 rounded-xl border-2 bg-papel px-3 py-2 text-sm ${
              p.actual ? "border-lacre" : p.enemigo ? "border-enemigo/40" : "border-linea"
            } ${p.estado === "caído" || p.estado === "muerto" ? "opacity-60" : ""}`}
          >
            <span>
              <span className="font-bold">{p.nombre}</span>
              {p.enemigo && <span className="text-enemigo"> · enemigo</span>}
              {p.actual && <span className="text-lacre"> · su turno</span>}
            </span>
            <span className="text-tinta-suave">
              {p.pv ? `${p.pv} PV${p.estado === "consciente" ? "" : `, ${p.estado}`}` : p.estado}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Mensaje({ m }: { m: Mesa["mensajes"][number] }) {
  if (m.autor === "jugador") {
    return (
      <p className="ml-auto w-fit max-w-[85%] rounded-xl bg-papel-2 px-4 py-2">
        <span className="font-bold">{m.nombre ?? "Alguien"}:</span> {m.contenido}
      </p>
    );
  }
  if (m.autor === "sistema") return <p className="text-tinta-suave italic">{m.contenido}</p>;
  return (
    <div className={m.secreto ? "rounded-xl border-2 border-dashed border-lacre p-3" : ""}>
      {m.secreto && <p className="text-sm font-bold text-lacre">Solo para vos</p>}
      <p className="font-narracion text-xl leading-relaxed whitespace-pre-line">{m.contenido}</p>
    </div>
  );
}

function FormularioHablar({ codigo, sugerencias }: { codigo: string; sugerencias: Mesa["sugerencias"] }) {
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, startTransition] = useTransition();

  function enviar() {
    if (!texto.trim() || enviando) return;
    startTransition(async () => {
      // Sin red la acción tira: se avisa y el texto queda para reintentar.
      const r = await hablarAccion(codigo, texto).catch(() => ({
        ok: false as const,
        error: "No hay conexión: tu mensaje no se mandó. Probá de nuevo en un rato.",
      }));
      if (r.ok) {
        setTexto("");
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
      <button
        type="submit"
        disabled={enviando || !texto.trim()}
        className="min-h-12 cursor-pointer rounded-xl bg-lacre px-5 font-bold text-sobre-lacre disabled:cursor-default disabled:opacity-60"
      >
        {enviando ? "Mandando…" : "Hablar"}
      </button>
    </form>
  );
}
