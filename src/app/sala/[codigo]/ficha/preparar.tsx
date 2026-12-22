"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Hoja } from "@/modulos/personajes";
import { NOMBRE_CLASE } from "@/modulos/reglas";
import { prepararAccion } from "./acciones";
import { comoOpciones, Elegir } from "./elegir";

/** Clérigo, druida y paladín eligen cada día qué conjuros de su lista tienen listos. */
export function PrepararConjuros({
  prepara: p,
  varias,
  sala,
}: {
  prepara: Hoja["prepara"][number];
  /** Tiene más de una clase: hay que decir de cuál son. */
  varias: boolean;
  sala: string;
}) {
  const router = useRouter();
  const enLista = p.preparados.filter((n) => p.opciones.some((o) => o.nombre === n));
  const [elegidos, setElegidos] = useState(enLista.slice(0, p.cuantos));
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [guardando, startTransition] = useTransition();
  const cambio = elegidos.join("|") !== enLista.join("|");

  function guardar() {
    startTransition(async () => {
      const r = await prepararAccion(sala, elegidos, p.clase).catch(() => ({
        ok: false as const,
        error: "No hay conexión: no se guardaron. Probá de nuevo en un rato.",
      }));
      setAviso(
        r.ok
          ? { ok: true, texto: "Listo: esos son tus conjuros preparados." }
          : { ok: false, texto: r.error },
      );
      if (r.ok) router.refresh();
    });
  }

  return (
    <details className="rounded-xl border border-linea bg-papel p-4">
      <summary className="min-h-11 cursor-pointer content-center font-titulo text-xl font-bold">
        Conjuros preparados{varias && ` de ${NOMBRE_CLASE[p.clase]}`} ({enLista.length} de {p.cuantos})
      </summary>
      <div className="mt-2 flex flex-col gap-3">
        <Elegir
          titulo="Elegí los que tenés listos hoy"
          ayuda={`Cada día, después de descansar, elegís hasta ${p.cuantos} de toda tu lista (nivel 1 a ${p.nivelMaximo}). Los trucos no cuentan. En pleno combate no se cambian.`}
          opciones={comoOpciones(p.opciones)}
          cuantos={p.cuantos}
          elegidos={elegidos}
          cambiar={setElegidos}
        />
        {aviso && (
          <p role={aviso.ok ? "status" : "alert"} className={aviso.ok ? "text-vida" : "text-lacre"}>
            {aviso.texto}
          </p>
        )}
        <button
          type="button"
          onClick={guardar}
          disabled={guardando || !cambio}
          className="min-h-11 cursor-pointer self-start rounded-lg border-2 border-oro bg-lacre px-4 font-bold text-sobre-lacre disabled:cursor-default disabled:opacity-50"
        >
          {guardando ? "Guardando…" : "Guardar preparados"}
        </button>
      </div>
    </details>
  );
}
