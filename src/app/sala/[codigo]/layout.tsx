import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

const enlace =
  "flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-2.5 font-bold text-tinta hover:bg-papel-2 hover:text-lacre sm:px-3";

/** Barra para moverse entre la sala, la mesa, la ficha y el menú principal desde cualquier pantalla. */
export default function LayoutSala({ children, params }: LayoutProps<"/sala/[codigo]">) {
  return (
    <>
      {/* Fija arriba y de 48 px (h-12): la mesa calcula su alto con eso. */}
      <nav aria-label="Navegación" className="sticky top-0 z-30 h-12 border-b border-linea bg-papel">
        <div className="mx-auto flex h-full w-full max-w-[110rem] items-center gap-1 overflow-x-auto px-2 whitespace-nowrap sm:px-4">
          <Link href="/" className={enlace}>
            <ArrowLeft aria-hidden className="size-4" />
            <span className="sm:hidden">Inicio</span>
            <span className="hidden sm:inline">Menú principal</span>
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
  return (
    <>
      <Link href={base} className={enlace}>
        Sala
      </Link>
      <Link href={`${base}/mesa`} className={enlace}>
        Mesa
      </Link>
      <Link href={`${base}/ficha`} className={enlace}>
        Mi ficha
      </Link>
    </>
  );
}
