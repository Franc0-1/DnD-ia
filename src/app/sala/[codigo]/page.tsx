import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { codigoSala, tieneCodigoDeCuenta, verSala } from "@/modulos/campania";
import { idJugador } from "@/modulos/db";
import { usoDeLaSesion } from "@/modulos/dm";
import { CodigoDeCuenta, EntrarConCodigo } from "../../cuenta";
import { FormularioUnirse } from "../../formularios-sala";
import { personajesPorRevisar } from "@/modulos/personajes";
import { Lobby } from "./lobby";
import { Revision } from "./revision";

export const metadata: Metadata = { title: "Sala · dnd-ia" };

export default function PaginaSala({ params }: PageProps<"/sala/[codigo]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-12">
      <Suspense fallback={<p className="text-tinta-suave">Abriendo la sala…</p>}>
        <Sala params={params} />
      </Suspense>
    </main>
  );
}

async function Sala({ params }: { params: Promise<{ codigo: string }> }) {
  const codigo = codigoSala.safeParse((await params).codigo);
  if (!codigo.success) notFound();
  const id = await idJugador();
  const sala = id ? await verSala(id, codigo.data) : null;
  const yo = sala?.miembros.find((m) => m.id === id);
  if (!sala || !yo) {
    return (
      <>
        <h1 className="font-titulo text-4xl font-bold text-lacre">Sala {codigo.data}</h1>
        <p className="font-narracion text-lg">Para entrar, decinos cómo te llamás.</p>
        <FormularioUnirse codigo={codigo.data} />
        <EntrarConCodigo sala={codigo.data} />
      </>
    );
  }
  return (
    <>
      <Lobby sala={sala} yo={yo} />
      <CodigoDeCuenta tiene={await tieneCodigoDeCuenta(yo.id)} soloSiFalta />
      {yo.rol === "duenio" && <PorRevisar duenioId={yo.id} campaniaId={sala.id} codigo={sala.codigo} />}
      {yo.rol === "duenio" && <UsoIa campaniaId={sala.id} />}
    </>
  );
}

/** Solo para quien creó la sala: lo que tienen los personajes que no sale del Manual. */
async function PorRevisar(p: { duenioId: string; campaniaId: string; codigo: string }) {
  const personajes = await personajesPorRevisar(p.duenioId, p.campaniaId);
  return personajes.length > 0 && <Revision codigo={p.codigo} personajes={personajes} />;
}

const dolares = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 4,
});

/** Solo para quien creó la sala: cuánto lleva gastado el DM en esta sesión (últimas 12 horas). */
async function UsoIa({ campaniaId }: { campaniaId: string }) {
  const { costoUsd, topeUsd } = await usoDeLaSesion(campaniaId);
  return (
    <p className="text-sm text-tinta-suave">
      IA en esta sesión: {dolares.format(costoUsd)} de {dolares.format(topeUsd)}
    </p>
  );
}
