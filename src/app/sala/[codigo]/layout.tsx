import Link from "next/link";
import { Suspense } from "react";

const enlace =
  "flex min-h-11 items-center rounded-lg px-3 font-bold text-tinta hover:bg-papel-2 hover:text-lacre";

/** Barra para moverse entre la sala, la mesa, la ficha y el menú principal desde cualquier pantalla. */
export default function LayoutSala({ children, params }: LayoutProps<"/sala/[codigo]">) {
  return (
    <>
      <nav aria-label="Navegación" className="border-b border-linea bg-papel">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap gap-1 px-2 py-1 sm:px-4">
          <Link href="/" className={enlace}>
            ← Menú principal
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
