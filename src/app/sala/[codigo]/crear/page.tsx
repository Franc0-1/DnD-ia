import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { codigoSala, verSala } from "@/modulos/campania";
import { idJugador } from "@/modulos/db";
import { FormularioUnirse } from "../../../formularios-sala";
import { CharlaCreacion } from "./charla";

export const metadata: Metadata = { title: "Crear personaje · dnd-ia" };

export default function PaginaCrear({ params }: PageProps<"/sala/[codigo]/crear">) {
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
        <h1 className="font-titulo text-4xl font-bold text-lacre">Creá tu personaje</h1>
        <p className="font-narracion text-lg leading-relaxed">
          Contale a la IA qué héroe te imaginás. Ella elige y las reglas calculan los números: no hace falta
          saber nada.
          {yo.personaje && ` Reemplaza a ${yo.personaje.nombre}.`}
        </p>
      </header>
      <CharlaCreacion sala={sala.codigo} />
    </>
  );
}
