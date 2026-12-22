"use client";

import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Hoja } from "@/modulos/personajes";
import { guardarHistoriaAccion } from "./acciones";

/** Quién es: trasfondo, alineamiento, idiomas y su historia, que se puede escribir o corregir acá. */
export function Historia({ hoja: h, sala }: { hoja: Hoja; sala: string }) {
  const router = useRouter();
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(h.historia ?? "");
  const [error, setError] = useState<string | null>(null);
  const [guardando, startTransition] = useTransition();
  const datos = [
    ["Trasfondo", h.trasfondo],
    ["Alineamiento", h.alineamiento],
    ["Idiomas", h.idiomas.join(", ")],
  ].filter(([, v]) => v);

  function guardar() {
    startTransition(async () => {
      const r = await guardarHistoriaAccion(sala, texto).catch(() => ({
        ok: false as const,
        error: "No hay conexión: no se guardó. Probá de nuevo en un rato.",
      }));
      setError(r.ok ? null : r.error);
      if (r.ok) {
        setEditando(false);
        router.refresh();
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {datos.length > 0 && (
        <dl className="grid gap-2 sm:grid-cols-3">
          {datos.map(([que, valor]) => (
            <div key={que} className="rounded-xl border border-linea bg-papel-2 px-3 py-2">
              <dt className="text-sm text-tinta-suave">{que}</dt>
              <dd className="font-bold first-letter:uppercase">{valor}</dd>
            </div>
          ))}
        </dl>
      )}
      {editando ? (
        <div className="flex flex-col gap-2">
          <label htmlFor="historia" className="font-bold">
            Su historia
          </label>
          <textarea
            id="historia"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            maxLength={4000}
            rows={10}
            className="w-full rounded-xl border border-linea bg-papel p-3 font-narracion text-lg"
          />
          <p className="text-sm text-tinta-suave">
            De dónde viene, qué busca, cómo es. El DM la usa para tu misión personal; no te da poderes ni
            objetos.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={guardar}
              disabled={guardando}
              className="min-h-11 cursor-pointer rounded-xl bg-lacre px-5 font-bold text-sobre-lacre disabled:cursor-wait disabled:opacity-60"
            >
              {guardando ? "Guardando…" : "Guardar"}
            </button>
            <button
              type="button"
              onClick={() => {
                setTexto(h.historia ?? "");
                setEditando(false);
              }}
              className="min-h-11 cursor-pointer rounded-xl border border-linea bg-papel-2 px-5"
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <>
          {h.historia ? (
            <p className="font-narracion text-lg leading-relaxed whitespace-pre-line">{h.historia}</p>
          ) : (
            <p className="text-tinta-suave">Todavía no tiene historia escrita.</p>
          )}
          <button
            type="button"
            onClick={() => setEditando(true)}
            className="flex min-h-11 cursor-pointer items-center gap-2 self-start rounded-xl border border-linea bg-papel-2 px-4 font-bold hover:border-cuero"
          >
            <Pencil aria-hidden className="size-4" /> {h.historia ? "Editar" : "Escribir su historia"}
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="text-enemigo">
          {error}
        </p>
      )}
    </div>
  );
}
