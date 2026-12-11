"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Box, Diamond, Hexagon, Pentagon, Triangle, type LucideIcon } from "lucide-react";
import { tirarDadoAccion } from "./acciones";

/** Cada dado con una forma parecida a la suya. */
const DADOS: { caras: number; Icono: LucideIcon }[] = [
  { caras: 20, Icono: Hexagon },
  { caras: 12, Icono: Pentagon },
  { caras: 10, Icono: Diamond },
  { caras: 8, Icono: Diamond },
  { caras: 6, Icono: Box },
  { caras: 4, Icono: Triangle },
];

/**
 * Dados sueltos para lo que no pide el DM (el daño de un arma, un d4 de bendición…). Los tira el servidor y el
 * resultado lo ve toda la mesa. `grande`: la pestaña Dados del celu, con botones grandes.
 */
export function DadosLibres({ codigo, grande = false }: { codigo: string; grande?: boolean }) {
  const router = useRouter();
  const [tirando, startTransition] = useTransition();
  const [ultimo, setUltimo] = useState<{ texto: string; error: boolean } | null>(null);

  function tirar(caras: number) {
    startTransition(async () => {
      const r = await tirarDadoAccion(codigo, caras).catch(() => ({
        ok: false as const,
        error: "No hay conexión: no se tiró.",
      }));
      setUltimo(
        r.ok
          ? { texto: `Te salió ${r.total} en el d${caras}.`, error: false }
          : { texto: r.error, error: true },
      );
      if (r.ok) router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        role="group"
        aria-label="Tirar un dado suelto"
        className={`grid gap-1.5 ${grande ? "grid-cols-3" : "grid-cols-6"}`}
      >
        {DADOS.map(({ caras, Icono }) => (
          <button
            key={caras}
            type="button"
            disabled={tirando}
            onClick={() => tirar(caras)}
            aria-label={`Tirar un d${caras}`}
            className={`flex cursor-pointer items-center justify-center rounded-lg border border-linea bg-papel-2 font-bold text-tinta transition-colors hover:border-cuero active:bg-linea disabled:cursor-wait disabled:opacity-60 ${
              grande ? "min-h-20 flex-col gap-1.5 text-lg" : "min-h-11 gap-1 px-1 text-sm"
            }`}
          >
            <Icono aria-hidden className={`${grande ? "size-7" : "size-3.5 shrink-0"} text-oro`} />d{caras}
          </button>
        ))}
      </div>
      {/* Lo que salió ya lo muestra el aviso de la mesa: abajo de Hablar solo se avisa si falló. */}
      {ultimo && (grande || ultimo.error) && (
        <p
          role={ultimo.error ? "alert" : "status"}
          className={`text-center ${ultimo.error ? "text-sm text-enemigo" : "text-lg font-bold"}`}
        >
          {tirando ? "Tirando…" : ultimo.texto}
        </p>
      )}
    </div>
  );
}

/** Un dado que no es un d20, como lo muestra el aviso de la mesa: su número dentro de un cuadrado. */
export function CaraDado({ caras, valor }: { caras: number; valor: number }) {
  return (
    <span className="grid size-16 shrink-0 place-items-center rounded-xl border-2 border-cuero bg-papel-2 motion-safe:animate-rodar">
      <span className="text-center leading-none">
        <b className="block font-titulo text-3xl text-lacre">{valor}</b>
        <span className="text-xs text-tinta-suave">d{caras}</span>
      </span>
    </span>
  );
}
