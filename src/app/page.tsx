import Link from "next/link";
import { Suspense } from "react";
import { misCampanias, type CampaniaGuardada } from "@/modulos/campania";
import { idJugador } from "@/modulos/db";
import { FormularioCrear, FormularioUnirse, OpcionesCampania } from "./formularios-sala";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center gap-8 px-6 py-16">
      <header className="flex flex-col gap-3">
        <h1 className="font-titulo text-5xl font-bold text-lacre">dnd-ia</h1>
        <p className="font-narracion text-xl leading-relaxed">
          Una mesa de D&amp;D para jugar con amigos, aunque nadie sepa las reglas. La IA hace de DM: narra, te
          escucha y tira los dados.
        </p>
      </header>
      <Suspense fallback={null}>
        <TusCampanias />
      </Suspense>
      <div className="grid gap-6 md:grid-cols-2 [&>*]:min-w-0">
        <FormularioCrear />
        <FormularioUnirse />
      </div>
      <p className="text-tinta-suave">
        ¿Ya tenés personaje en D&amp;D Beyond?{" "}
        <Link href="/importar" className="font-bold text-lacre underline">
          Importá tu hoja en PDF
        </Link>
        .
      </p>
    </main>
  );
}

/** Las campañas guardadas del jugador, para volver a cualquiera. Nada si todavía no entró a ninguna. */
async function TusCampanias() {
  const id = await idJugador();
  const campanias = id ? await misCampanias(id) : [];
  if (campanias.length === 0) return null;
  const activas = campanias.filter((c) => !c.archivada);
  const archivadas = campanias.filter((c) => c.archivada);
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-titulo text-2xl font-bold">Tus campañas</h2>
      {activas.length > 0 && <ListaCampanias campanias={activas} />}
      {archivadas.length > 0 && (
        <details>
          <summary className="min-h-11 cursor-pointer py-2 text-tinta-suave">
            Archivadas ({archivadas.length})
          </summary>
          <ListaCampanias campanias={archivadas} />
        </details>
      )}
    </section>
  );
}

function ListaCampanias({ campanias }: { campanias: CampaniaGuardada[] }) {
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {campanias.map((c) => (
        <li key={c.codigo} className="flex flex-col gap-2 rounded-xl border border-linea bg-papel p-4">
          <Link href={`/sala/${c.codigo}`} className="flex min-h-11 flex-col gap-1 hover:text-lacre">
            <span className="font-titulo text-xl font-bold">{c.nombre}</span>
            <span className="text-sm text-tinta-suave">
              {c.personaje
                ? `${c.personaje.nombre}, ${c.personaje.clase} ${c.personaje.nivel}`
                : "Sin personaje"}
              {" · "}
              {c.jugadores} {c.jugadores === 1 ? "jugador" : "jugadores"}
              {c.duenio && " · la creaste vos"}
              {" · "}
              {c.actividad.toLocaleDateString("es-AR", { day: "numeric", month: "short" })} · código{" "}
              {c.codigo}
            </span>
          </Link>
          {c.duenio && <OpcionesCampania codigo={c.codigo} archivada={c.archivada} />}
        </li>
      ))}
    </ul>
  );
}
