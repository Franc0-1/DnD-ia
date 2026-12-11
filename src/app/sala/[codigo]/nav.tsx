"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Un enlace de la barra de arriba, marcado si es la pantalla donde estás. */
export function EnlaceBarra({
  href,
  exacto = false,
  children,
}: {
  href: string;
  exacto?: boolean;
  children: ReactNode;
}) {
  const ruta = usePathname();
  const aca = exacto ? ruta === href : ruta === href || ruta.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={aca ? "page" : undefined}
      className={`flex h-full shrink-0 items-center gap-1.5 px-2.5 font-bold transition-colors sm:px-3.5 ${
        aca
          ? "bg-white/10 text-white shadow-[inset_0_-3px_0_var(--color-dorado)]"
          : "text-papel-2/85 hover:bg-white/5 hover:text-white"
      }`}
    >
      {children}
    </Link>
  );
}

/**
 * En el celu la barra de arriba no entra con todos los enlaces: una flecha para volver (de la mesa a la sala,
 * de lo demás a la mesa) y el nombre de dónde estás, como «Mesa: La cosecha».
 */
export function TituloMovil({ base, nombre }: { base: string; nombre: string | null }) {
  const ruta = usePathname();
  const sala = nombre ?? "La sala";
  const [volver, destino, titulo] =
    ruta === base
      ? ["/", "el menú principal", sala]
      : ruta === `${base}/mesa`
        ? [base, "la sala", `Mesa: ${sala}`]
        : [`${base}/mesa`, "la mesa", ruta.endsWith("/ficha") ? "Mi ficha" : sala];
  return (
    <span className="flex min-w-0 items-center md:hidden">
      <Link
        href={volver}
        aria-label={`Volver a ${destino}`}
        className="grid size-11 shrink-0 place-items-center rounded-lg text-papel-2/85 hover:bg-white/5 hover:text-white"
      >
        <ArrowLeft aria-hidden className="size-5" />
      </Link>
      <span className="truncate font-titulo text-lg font-bold text-dorado">{titulo}</span>
    </span>
  );
}
