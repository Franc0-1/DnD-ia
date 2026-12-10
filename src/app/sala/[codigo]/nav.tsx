"use client";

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
