"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Shield, Sparkles } from "lucide-react";
import type { Hoja } from "@/modulos/personajes";
import { MAX_SINTONIAS } from "@/modulos/reglas";
import { ponerseAccion, sintonizarAccion } from "./acciones";

const NADA = "";

/** Lo que llevás puesto y los objetos mágicos con los que tenés sintonía. */
export function LoPuesto(props: { hoja: Hoja; sala: string }) {
  return (
    <>
      <Armadura {...props} />
      <Sintonias {...props} />
    </>
  );
}

/** Los objetos mágicos que piden sintonía: sin ella no hacen nada, y se puede con tres. */
function Sintonias({ hoja: h, sala }: { hoja: Hoja; sala: string }) {
  const router = useRouter();
  const [aviso, setAviso] = useState<{ texto: string; error: boolean } | null>(null);
  const [ocupado, startTransition] = useTransition();
  if (!h.sintonias.length) return null;
  const van = h.sintonias.filter((x) => x.sintonizado).length;

  const cambiar = (id: string, si: boolean) =>
    startTransition(async () => {
      const r = await sintonizarAccion(sala, id, si).catch(() => ({
        ok: false as const,
        error: "No hay conexión: no se cambió. Probá de nuevo.",
      }));
      setAviso(
        r.ok
          ? {
              texto: `${si ? `Tenés sintonía con ${r.nombre}` : `Dejaste ${r.nombre}`}. Tu CA es ${r.ca}.`,
              error: false,
            }
          : { texto: r.error, error: true },
      );
      router.refresh();
    });

  return (
    <section aria-label="Sintonía" className="rounded-xl border border-linea bg-papel-2 p-3">
      <h3 className="flex items-center gap-1.5 font-bold">
        <Sparkles aria-hidden className="size-4 text-cuero" /> Sintonía · {van} de {MAX_SINTONIAS}
      </h3>
      <p className="mt-1 text-sm text-tinta-suave">
        Estos objetos mágicos no hacen nada hasta que te sintonizás con ellos.
      </p>
      <ul className="mt-2 flex flex-col gap-2">
        {h.sintonias.map((x) => (
          <li key={x.id} className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1 basis-40 text-sm">
              <b>{x.nombre}</b>: {x.efecto.replace(/ \(sintonía.*\)$/, "")}
            </span>
            <button
              type="button"
              aria-pressed={x.sintonizado}
              aria-label={`Sintonía con ${x.nombre}`}
              disabled={ocupado || (!x.sintonizado && van >= MAX_SINTONIAS)}
              onClick={() => cambiar(x.id, !x.sintonizado)}
              className={`min-h-11 cursor-pointer rounded-xl border-2 border-cuero px-4 font-bold disabled:cursor-not-allowed disabled:opacity-60 ${
                x.sintonizado ? "bg-cuero-oscuro text-sobre-lacre" : "bg-papel"
              }`}
            >
              {x.sintonizado ? "Dejar" : "Sintonizar"}
            </button>
          </li>
        ))}
      </ul>
      {van >= MAX_SINTONIAS && h.sintonias.length > van && (
        <p className="mt-2 text-sm text-tinta-suave">Ya tenés tres: para sumar otro, dejá uno.</p>
      )}
      <p
        role={aviso?.error ? "alert" : "status"}
        className={`text-sm ${aviso ? "mt-2" : ""} ${aviso?.error ? "text-lacre" : ""}`}
      >
        {aviso?.texto}
      </p>
    </section>
  );
}

/** Qué armadura y escudo llevás puestos: al cambiarlos, la CA se calcula sola. */
function Armadura({ hoja: h, sala }: { hoja: Hoja; sala: string }) {
  const router = useRouter();
  const [aviso, setAviso] = useState<{ texto: string; error: boolean } | null>(null);
  const [ocupado, startTransition] = useTransition();
  if (!h.armaduras.length && !h.escudos.length && !h.puestosPosibles.length) return null;

  const nombre = (p: { armadura: string | null; escudo: string | null }) =>
    [p.armadura, p.escudo].filter(Boolean).join(" y ");

  function poner(cambio: Partial<{ armadura: string | null; escudo: string | null }>) {
    startTransition(async () => {
      const r = await ponerseAccion(sala, {
        armadura: (cambio.armadura ?? h.puesto?.armadura) || null,
        escudo: (cambio.escudo ?? h.puesto?.escudo) || null,
      }).catch(() => ({ ok: false as const, error: "No hay conexión: no se cambió. Probá de nuevo." }));
      setAviso(
        r.ok ? { texto: `Listo: tu CA ahora es ${r.ca}.`, error: false } : { texto: r.error, error: true },
      );
      router.refresh();
    });
  }

  const campo = (
    cual: "armadura" | "escudo",
    titulo: string,
    ninguno: string,
    opciones: string[],
    puesto: string | null | undefined,
  ) =>
    opciones.length > 0 && (
      <label className="flex min-w-0 flex-1 basis-40 flex-col gap-1 text-sm">
        <span className="font-bold">{titulo}</span>
        <select
          value={puesto ?? NADA}
          disabled={ocupado}
          onChange={(e) => poner({ [cual]: e.target.value })}
          className="min-h-11 w-full cursor-pointer rounded-lg border border-linea bg-papel px-2 text-base disabled:cursor-wait"
        >
          <option value={NADA}>{ninguno}</option>
          {[...new Set(opciones)].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
    );

  return (
    <section aria-label="Lo que llevás puesto" className="rounded-xl border border-linea bg-papel-2 p-3">
      <h3 className="flex items-center gap-1.5 font-bold">
        <Shield aria-hidden className="size-4 text-cuero" /> Lo que llevás puesto · CA {h.ca}
      </h3>
      {!h.puesto && (
        <p className="mt-1 text-sm text-tinta-suave">
          {h.puestosPosibles.length
            ? "Tu hoja no dice qué armadura es. Elegí la tuya y desde ahora la CA se calcula sola."
            : "No sabemos qué tenés puesto. Elegilo y tu CA se calcula sola."}
        </p>
      )}
      {h.puestosPosibles.length > 0 && (
        <select
          aria-label="¿Cuál es tu armadura?"
          value={NADA}
          disabled={ocupado}
          onChange={(e) => poner(h.puestosPosibles.find((p) => nombre(p) === e.target.value) ?? {})}
          className="mt-2 min-h-11 w-full cursor-pointer rounded-lg border border-linea bg-papel px-2 text-base disabled:cursor-wait"
        >
          <option value={NADA}>¿Cuál es la tuya?</option>
          {h.puestosPosibles.map((p) => (
            <option key={nombre(p)}>{nombre(p)}</option>
          ))}
        </select>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        {campo("armadura", "Armadura", "Sin armadura", h.armaduras, h.puesto?.armadura)}
        {campo("escudo", "Escudo", "Sin escudo", h.escudos, h.puesto?.escudo)}
      </div>
      {h.puestoAjeno && (
        <p className="mt-2 text-sm font-bold text-lacre">
          No sabés usar {h.puestoAjeno}: tirás con desventaja lo de Fuerza y Destreza, y no podés lanzar
          conjuros.
        </p>
      )}
      <p
        role={aviso?.error ? "alert" : "status"}
        className={`text-sm ${aviso ? "mt-2" : ""} ${aviso?.error ? "text-lacre" : ""}`}
      >
        {aviso?.texto}
      </p>
    </section>
  );
}
