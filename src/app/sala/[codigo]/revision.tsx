"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { PorRevisar } from "@/modulos/personajes";
import { decidirRaroAccion } from "../../acciones-sala";

/** Para quien creó la sala: lo que tienen los personajes que no sale del Manual, y qué hacer con cada cosa. */
export function Revision({ codigo, personajes }: { codigo: string; personajes: PorRevisar[] }) {
  const router = useRouter();
  const [ocupado, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function decidir(personaje: string, raro: string, queda: boolean) {
    startTransition(async () => {
      const r = await decidirRaroAccion(codigo, personaje, raro, queda).catch(() => ({
        error: "No hay conexión: probá de nuevo en un rato.",
      }));
      setError(r?.error ?? null);
      router.refresh();
    });
  }

  return (
    <section aria-labelledby="revision" className="flex flex-col gap-3">
      <h2 id="revision" className="font-titulo text-2xl font-bold">
        Personajes para revisar
      </h2>
      <p className="text-tinta-suave">
        Esto no sale del Manual o es más de lo que les toca por su nivel. Vos decidís si se queda.
      </p>
      {error && (
        <p role="alert" className="text-lacre">
          {error}
        </p>
      )}
      {personajes.map((p) => (
        <div key={p.id} className="rounded-xl border border-linea bg-papel p-4">
          <h3 className="text-lg font-bold">{p.nombre}</h3>
          <ul className="divide-y divide-linea">
            {p.raros.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <p className="min-w-0 flex-1 basis-56 [overflow-wrap:anywhere]">
                  <span className="font-bold">{x.que}</span>
                  <span className="block text-sm text-tinta-suave">
                    {x.motivo}
                    {x.arreglo?.tipo === "corregir" && `. Quedaría: ${x.arreglo.por}`}
                  </span>
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={ocupado}
                    aria-label={`${x.que} se queda`}
                    onClick={() => decidir(p.id, x.id, true)}
                    className="min-h-11 cursor-pointer rounded-xl border border-linea bg-papel-2 px-4 text-sm font-bold disabled:cursor-wait disabled:opacity-60"
                  >
                    Se queda
                  </button>
                  {x.arreglo && (
                    <button
                      type="button"
                      disabled={ocupado}
                      aria-label={`${x.arreglo.tipo === "sacar" ? "Sacar" : "Corregir"} ${x.que}`}
                      onClick={() => decidir(p.id, x.id, false)}
                      className="min-h-11 cursor-pointer rounded-xl border border-lacre px-4 text-sm font-bold text-lacre disabled:cursor-wait disabled:opacity-60"
                    >
                      {x.arreglo.tipo === "sacar" ? "Sacar" : "Corregir"}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
