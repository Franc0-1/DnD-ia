"use client";

import { useEffect } from "react";
import { Dado } from "./dado";

export interface TiradaALaVista {
  /** Qué se tiró: "Atletismo", "2d6+3". */
  que: string;
  total: number;
  dados: { caras: number; valor: number; descartado?: boolean }[];
  /** "contra 15 (dado 12, +5) · éxito". */
  cuenta: string;
  exito?: boolean | null;
}

/**
 * Lo que tiraste, en grande y en el medio de la pantalla: los dados ruedan y después aparece el total. Se va solo
 * o al tocarlo, y no tapa los toques de lo que hay atrás. Con ventaja, el dado que no cuenta queda apagado.
 */
export function TuTirada({ tirada: t, cerrar }: { tirada: TiradaALaVista; cerrar: () => void }) {
  useEffect(() => {
    const reloj = setTimeout(cerrar, 6000);
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && cerrar();
    window.addEventListener("keydown", tecla);
    return () => {
      clearTimeout(reloj);
      window.removeEventListener("keydown", tecla);
    };
    // Un reloj por tirada: quien la muestra le pone una key distinta a cada una.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [unico] = t.dados;
  const natural = unico?.caras === 20 ? t.dados.find((d) => !d.descartado)?.valor : undefined;
  const tono =
    t.exito === true
      ? "border-vida"
      : t.exito === false
        ? "border-enemigo"
        : natural === 20
          ? "border-oro"
          : "border-cuero";
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 top-[12dvh] z-40 flex justify-center px-4 xl:top-[20dvh]"
    >
      <button
        type="button"
        onClick={cerrar}
        aria-label="Cerrar el resultado"
        className={`pointer-events-auto flex w-[min(24rem,100%)] cursor-pointer flex-col items-center gap-2 rounded-3xl border-4 bg-papel px-5 pt-5 pb-4 text-center shadow-2xl ${tono}`}
      >
        <span className="font-titulo text-xl font-bold first-letter:uppercase">{t.que}</span>
        <span className="flex flex-wrap justify-center gap-3 py-1">
          {t.dados.map((d, i) => (
            <span key={i} className={d.descartado ? "opacity-40" : ""}>
              <Dado
                caras={d.caras}
                valor={d.valor}
                exito={d.descartado ? null : t.exito}
                tamanio={t.dados.length === 1 ? "size-28" : t.dados.length <= 2 ? "size-24" : "size-14"}
              />
            </span>
          ))}
        </span>
        <span className="flex flex-col items-center gap-1 motion-safe:animate-revelar">
          <span className="font-titulo text-6xl leading-none font-bold text-lacre tabular-nums">
            {t.total}
          </span>
          {natural === 20 && (
            <span className="font-bold text-vida">¡20 natural! Lo mejor que puede salir.</span>
          )}
          {natural === 1 && (
            <span className="font-bold text-enemigo">1 natural: lo peor que puede salir.</span>
          )}
          {t.cuenta && <span className="text-sm text-balance text-tinta-suave">{t.cuenta}</span>}
        </span>
      </button>
      {/* El botón se lee como «Cerrar»: el resultado va aparte para los lectores de pantalla. */}
      <span className="sr-only">
        {t.que}: {t.total}. {t.cuenta}
      </span>
    </div>
  );
}
