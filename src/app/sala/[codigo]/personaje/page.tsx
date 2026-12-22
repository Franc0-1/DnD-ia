import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { codigoSala, verSala } from "@/modulos/campania";
import { idJugador } from "@/modulos/db";
import { FormularioUnirse } from "../../../formularios-sala";
import { FormularioImportar } from "../../../importar/formulario";

export const metadata: Metadata = { title: "Tu personaje · dnd-ia" };

export default function PaginaPersonaje({ params }: PageProps<"/sala/[codigo]/personaje">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-12">
      <Suspense fallback={<p className="text-tinta-suave">Abriendo la sala…</p>}>
        <Contenido params={params} />
      </Suspense>
    </main>
  );
}

async function Contenido({ params }: { params: Promise<{ codigo: string }> }) {
  const codigo = codigoSala.safeParse((await params).codigo);
  if (!codigo.success) notFound();
  const id = await idJugador();
  const sala = id ? await verSala(id, codigo.data) : null;
  const yo = sala?.miembros.find((m) => m.id === id);
  if (!sala || !yo) return <FormularioUnirse codigo={codigo.data} />;
  return (
    <>
      <header className="flex flex-col gap-2">
        <Link href={`/sala/${sala.codigo}`} className="flex min-h-11 items-center text-tinta-suave underline">
          ← Volver a {sala.nombre}
        </Link>
        <h1 className="font-titulo text-4xl font-bold text-lacre">Tu personaje</h1>
        <p className="font-narracion text-lg leading-relaxed">
          Subí tu hoja de D&amp;D Beyond en PDF rellenable. Revisá lo que encontramos y guardala en la sala.
          {yo.personaje && ` Reemplaza a ${yo.personaje.nombre}.`}
        </p>
        <p>
          ¿No tenés hoja?{" "}
          <Link href={`/sala/${sala.codigo}/crear`} className="font-bold text-lacre underline">
            Crealo charlando con la IA
          </Link>
        </p>
      </header>
      <FormularioImportar sala={sala.codigo} />
    </>
  );
}
