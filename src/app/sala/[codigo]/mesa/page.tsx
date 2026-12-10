import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { Suspense } from "react";
import { codigoSala } from "@/modulos/campania";
import { idJugador } from "@/modulos/db";
import { llmDelDm, prepararLugares, verMesa } from "@/modulos/dm";
import { PanelMesa } from "./panel";

export const metadata: Metadata = { title: "La mesa · dnd-ia" };

export default function PaginaMesa({ params }: PageProps<"/sala/[codigo]/mesa">) {
  return (
    // Del alto de la pantalla menos la barra de arriba: cada columna tiene su propio scroll.
    <main className="mx-auto flex h-[calc(100dvh-3rem)] w-full max-w-[110rem] flex-col px-3 py-3 sm:px-5 sm:py-4">
      <Suspense fallback={<p className="text-tinta-suave">Abriendo la mesa…</p>}>
        <Contenido params={params} />
      </Suspense>
    </main>
  );
}

async function Contenido({ params }: { params: Promise<{ codigo: string }> }) {
  const codigo = codigoSala.safeParse((await params).codigo);
  if (!codigo.success) notFound();
  const id = await idJugador();
  const mesa = id ? await verMesa(id, codigo.data) : null;
  if (!mesa) redirect(`/sala/${codigo.data}`);
  // La primera vez, el DM arma el mapa de la región desde la biblia (de fondo; avisa a las pantallas al terminar).
  if (!mesa.mundo) after(() => prepararLugares(llmDelDm(), mesa.campaniaId));
  return <PanelMesa mesa={mesa} />;
}
