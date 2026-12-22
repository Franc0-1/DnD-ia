"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Minus, Plus } from "lucide-react";
import { DadoQuieto } from "../dado";
import { tirarDadoAccion } from "./acciones";

const DADOS = [20, 12, 10, 8, 6, 4];

/** Un número con sus botones de más y de menos. */
function Contador({
  titulo,
  valor,
  min,
  max,
  cambiar,
  texto = `${valor}`,
}: {
  titulo: string;
  valor: number;
  min: number;
  max: number;
  cambiar: (n: number) => void;
  texto?: string;
}) {
  const boton =
    "grid size-11 cursor-pointer place-items-center rounded-lg border border-linea bg-papel hover:border-cuero disabled:cursor-default disabled:opacity-40";
  return (
    <div role="group" aria-label={titulo} className="flex flex-col items-center gap-1">
      <span className="text-sm text-tinta-suave">{titulo}</span>
      <span className="flex items-center gap-1">
        <button
          type="button"
          aria-label={`${titulo}: uno menos`}
          disabled={valor <= min}
          onClick={() => cambiar(valor - 1)}
          className={boton}
        >
          <Minus aria-hidden className="size-4" />
        </button>
        <output className="w-10 text-center font-titulo text-2xl font-bold tabular-nums">{texto}</output>
        <button
          type="button"
          aria-label={`${titulo}: uno más`}
          disabled={valor >= max}
          onClick={() => cambiar(valor + 1)}
          className={boton}
        >
          <Plus aria-hidden className="size-4" />
        </button>
      </span>
    </div>
  );
}

/**
 * Dados sueltos para lo que no pide el DM (un d4 de bendición, una apuesta…): se toca el dado y sale. Los tira el
 * servidor y lo ve toda la mesa. `grande`: con cuántos y cuánto sumar, y el d100.
 */
export function DadosLibres({ codigo, grande = false }: { codigo: string; grande?: boolean }) {
  const router = useRouter();
  const [tirando, startTransition] = useTransition();
  const [cual, setCual] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cantidad, setCantidad] = useState(1);
  const [suma, setSuma] = useState(0);
  const conSuma = suma > 0 ? `+${suma}` : suma < 0 ? `${suma}` : "";

  function tirar(caras: number) {
    setCual(caras);
    startTransition(async () => {
      const r = await tirarDadoAccion(codigo, caras, cantidad, suma).catch(() => ({
        ok: false as const,
        error: "No hay conexión: no se tiró.",
      }));
      setError(r.ok ? null : r.error);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {grande && (
        <div className="flex flex-wrap justify-center gap-x-3 gap-y-2 sm:gap-x-8 rounded-xl bg-papel-2 p-3">
          <Contador titulo="Cuántos dados" valor={cantidad} min={1} max={10} cambiar={setCantidad} />
          <Contador titulo="Sumar" valor={suma} min={-30} max={30} cambiar={setSuma} texto={conSuma || "0"} />
        </div>
      )}
      <div
        role="group"
        aria-label="Tirar dados sueltos"
        className={`grid ${grande ? "grid-cols-3 gap-2 sm:grid-cols-4" : "grid-cols-6 gap-1"}`}
      >
        {[...DADOS, ...(grande ? [100] : [])].map((caras) => (
          <button
            key={caras}
            type="button"
            disabled={tirando}
            onClick={() => tirar(caras)}
            aria-label={
              cantidad === 1 && !suma ? `Tirar un d${caras}` : `Tirar ${cantidad}d${caras}${conSuma}`
            }
            className={`group flex cursor-pointer flex-col items-center justify-center rounded-xl transition-colors hover:bg-papel-2 disabled:cursor-wait ${
              grande ? "min-h-24 gap-1 border border-linea bg-papel-2 p-2 hover:border-cuero" : "min-h-12"
            }`}
          >
            <DadoQuieto
              caras={caras}
              className={`${grande ? "size-16" : "size-11"} transition-transform motion-safe:group-hover:-rotate-12 motion-safe:group-active:scale-90 ${
                tirando && cual === caras ? "motion-safe:animate-spin" : tirando ? "opacity-50" : ""
              }`}
            />
            {grande && (cantidad > 1 || suma !== 0) && (
              <span aria-hidden className="font-bold tabular-nums">
                {cantidad}d{caras}
                {conSuma}
              </span>
            )}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-center text-sm text-enemigo">
          {error}
        </p>
      )}
    </div>
  );
}
