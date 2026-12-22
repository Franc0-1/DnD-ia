"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Hoja } from "@/modulos/personajes";
import { completarAccion } from "./acciones";
import { Elegir } from "./elegir";

/** Lo que el personaje tendría que haber elegido y no está en su hoja: estilo de combate, dominio, idiomas… */
export function FaltaElegir({ faltan, sala }: { faltan: Hoja["faltan"]; sala: string }) {
  const router = useRouter();
  const [elegido, setElegido] = useState<Record<string, string[]>>({});
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [guardando, startTransition] = useTransition();
  const completas = faltan.filter((f) => (elegido[f.id] ?? []).length === f.cuantos);

  function guardar() {
    startTransition(async () => {
      const r = await completarAccion(
        sala,
        Object.fromEntries(completas.map((f) => [f.id, elegido[f.id]!])),
      ).catch(() => ({
        ok: false as const,
        error: "No hay conexión: no se guardó. Probá de nuevo en un rato.",
      }));
      setAviso(r.ok ? { ok: true, texto: `¡Listo! ${r.texto}.` } : { ok: false, texto: r.error });
      if (!r.ok) return;
      setElegido({});
      router.refresh();
    });
  }

  if (!faltan.length && !aviso) return null;
  return (
    <section
      aria-labelledby="faltan-titulo"
      className="flex flex-col gap-3 rounded-xl border-2 border-oro bg-papel p-4"
    >
      <div>
        <h2 id="faltan-titulo" className="font-titulo text-2xl font-bold">
          {faltan.length ? "Te falta elegir" : "Tu hoja está completa"}
        </h2>
        {faltan.length > 0 && (
          <p className="text-tinta-suave">
            Tu personaje tiene derecho a esto por su raza, su clase o sus dotes. Podés elegir una parte ahora
            y el resto después. Una vez guardado, no se cambia.
          </p>
        )}
      </div>
      {faltan.map((f, i) => (
        <details key={f.id} open={i === 0} className="rounded-lg border border-linea px-3">
          <summary className="min-h-11 cursor-pointer content-center font-bold">
            {f.titulo}
            <span className="font-normal text-tinta-suave">
              {" "}
              · {(elegido[f.id] ?? []).length} de {f.cuantos}
            </span>
          </summary>
          <div className="pb-3">
            <Elegir
              titulo={`Elegí ${f.cuantos}`}
              ayuda={f.ayuda}
              opciones={f.opciones.map((o) => ({ valor: o.valor, nombre: o.nombre, detalle: o.texto }))}
              cuantos={f.cuantos}
              elegidos={elegido[f.id] ?? []}
              cambiar={(v) => {
                setAviso(null);
                setElegido((previo) => ({ ...previo, [f.id]: v }));
              }}
            />
          </div>
        </details>
      ))}
      {aviso && (
        <p role={aviso.ok ? "status" : "alert"} className={aviso.ok ? "font-bold text-vida" : "text-lacre"}>
          {aviso.texto}
        </p>
      )}
      {faltan.length > 0 && (
        <button
          type="button"
          onClick={guardar}
          disabled={guardando || !completas.length}
          className="min-h-11 cursor-pointer self-start rounded-lg border-2 border-oro bg-lacre px-4 font-bold text-sobre-lacre disabled:cursor-default disabled:opacity-50"
        >
          {guardando ? "Guardando…" : `Guardar lo elegido (${completas.length} de ${faltan.length})`}
        </button>
      )}
    </section>
  );
}
