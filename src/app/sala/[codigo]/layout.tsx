import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { verSala } from "@/modulos/campania";
import { idJugador } from "@/modulos/db";
import { Retrato } from "./mesa/retrato";
import { EnlaceBarra, TituloMovil } from "./nav";

/** Barra de cuero para moverse entre la sala, la mesa, la ficha y el menú principal desde cualquier pantalla. */
export default function LayoutSala({ children, params }: LayoutProps<"/sala/[codigo]">) {
  return (
    <>
      {/* Fija arriba y de 48 px (h-12): la mesa calcula su alto con eso. */}
      <nav
        aria-label="Navegación"
        className="sticky top-0 z-30 h-12 border-b-2 border-dorado/60 bg-cuero-oscuro bg-[linear-gradient(180deg,rgba(255,255,255,0.06),rgba(0,0,0,0.18))] text-papel-2 shadow-md"
      >
        <div className="mx-auto flex h-full w-full max-w-[110rem] items-center gap-1 overflow-x-auto px-1 whitespace-nowrap sm:px-4">
          {/* El menú principal nunca es la pantalla actual acá: enlace común (usePathname va dentro de Suspense). */}
          <Link
            href="/"
            className="hidden h-full shrink-0 items-center gap-1.5 px-3.5 font-bold text-papel-2/85 transition-colors hover:bg-white/5 hover:text-white md:flex"
          >
            <ArrowLeft aria-hidden className="size-4" />
            Menú principal
          </Link>
          <Suspense fallback={null}>
            <EnlacesSala params={params} />
          </Suspense>
        </div>
      </nav>
      {children}
    </>
  );
}

async function EnlacesSala({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  const base = `/sala/${encodeURIComponent(codigo)}`;
  const perfil = await idJugador();
  const sala = perfil ? await verSala(perfil, codigo) : null;
  const yo = sala?.miembros.find((m) => m.id === perfil);
  return (
    <>
      <TituloMovil base={base} nombre={sala?.nombre ?? null} />
      <span className="hidden h-full md:flex">
        <EnlaceBarra href={base} exacto>
          Sala
        </EnlaceBarra>
        <EnlaceBarra href={`${base}/mesa`}>Mesa</EnlaceBarra>
        <EnlaceBarra href={`${base}/ficha`}>Mi ficha</EnlaceBarra>
      </span>
      {sala && (
        <span className="ml-2 hidden max-w-[22rem] truncate rounded-md border border-dorado/40 bg-black/15 px-2.5 py-1 text-xs font-bold tracking-wide text-dorado uppercase md:inline">
          {sala.nombre}
        </span>
      )}
      {yo && (
        <span className="ml-auto flex max-w-[40%] shrink-0 items-center gap-2 pl-3 font-bold">
          <Retrato clase={yo.personaje?.clase} foto={yo.personaje?.foto} tamanio="size-8" />
          <span className="truncate">{yo.personaje?.nombre ?? yo.nombre}</span>
        </span>
      )}
    </>
  );
}
