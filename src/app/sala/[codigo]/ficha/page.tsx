import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { codigoSala } from "@/modulos/campania";
import { idJugador } from "@/modulos/db";
import { verHoja, verMulticlase } from "@/modulos/personajes";
import { HojaPersonaje } from "./hoja";

export const metadata: Metadata = { title: "Tu ficha · dnd-ia" };

export default function PaginaFicha({ params }: PageProps<"/sala/[codigo]/ficha">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-6 sm:px-6 sm:py-10">
      <Suspense fallback={<p className="text-tinta-suave">Abriendo tu ficha…</p>}>
        <Contenido params={params} />
      </Suspense>
    </main>
  );
}

async function Contenido({ params }: { params: Promise<{ codigo: string }> }) {
  const codigo = codigoSala.safeParse((await params).codigo);
  if (!codigo.success) notFound();
  const id = await idJugador();
  if (!id) redirect(`/sala/${codigo.data}`);
  const hoja = await verHoja(id, codigo.data);
  if (!hoja) redirect(`/sala/${codigo.data}/personaje`);
  const multiclase = hoja.subida && (await verMulticlase(id, codigo.data));
  return <HojaPersonaje hoja={hoja} multiclase={multiclase} sala={codigo.data} />;
}
