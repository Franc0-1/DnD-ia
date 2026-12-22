"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Shield } from "lucide-react";
import type { Hoja } from "@/modulos/personajes";
import { ponerseAccion } from "./acciones";

const NADA = "";

/** Qué armadura y escudo llevás puestos: al cambiarlos, la CA se calcula sola. */
export function LoPuesto({ hoja: h, sala }: { hoja: Hoja; sala: string }) {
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
