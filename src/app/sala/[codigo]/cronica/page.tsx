import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { codigoSala } from "@/modulos/campania";
import { idJugador } from "@/modulos/db";
import { verCronica } from "@/modulos/dm";

export const metadata: Metadata = { title: "Crónica · dnd-ia" };

const tarjeta = "rounded-xl border border-linea bg-papel p-4";
const ESTADO_MISION: Record<string, string> = {
  activa: "En curso",
  completada: "✓ Cumplida",
  fallida: "✗ Perdida",
};
const fecha = (iso: string) =>
  new Date(iso).toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" });

export default function PaginaCronica({ params }: PageProps<"/sala/[codigo]/cronica">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-6 sm:px-6 sm:py-10">
      <Suspense fallback={<p className="text-tinta-suave">Abriendo la crónica…</p>}>
        <Contenido params={params} />
      </Suspense>
    </main>
  );
}

async function Contenido({ params }: { params: Promise<{ codigo: string }> }) {
  const codigo = codigoSala.safeParse((await params).codigo);
  if (!codigo.success) notFound();
  const id = await idJugador();
  const c = id ? await verCronica(id, codigo.data) : null;
  if (!c) redirect(`/sala/${codigo.data}`);
  return (
    <>
      <Link href={`/sala/${c.codigo}/mesa`} className="text-tinta-suave underline">
        ← Volver a la mesa
      </Link>
      <header>
        <h1 className="font-titulo text-4xl font-bold text-lacre">Crónica de {c.nombre}</h1>
        <p className="text-tinta-suave">
          {c.personajes
            .map((p) => `${p.nombre} (${p.clase} ${p.nivel}${p.estado === "muerto" ? ", murió" : ""})`)
            .join(" · ") || "Todavía no hay personajes."}
        </p>
      </header>

      {c.sesiones.length === 0 && (
        <p className={`${tarjeta} text-tinta-suave`}>
          La historia todavía no empezó: la crónica se escribe sola a medida que juegan.
        </p>
      )}
      {c.sesiones.map((s) => (
        <section key={s.numero} className="flex flex-col gap-3">
          <h2 className="font-titulo text-2xl font-bold">
            Sesión {s.numero}{" "}
            <span className="text-base font-normal text-tinta-suave">· {fecha(s.iniciada)}</span>
          </h2>
          {s.resumen && <p className={`${tarjeta} font-narracion text-lg leading-relaxed`}>{s.resumen}</p>}
          <ol className="flex flex-col gap-2">
            {s.escenas.map((e, i) => (
              <li key={i} className="rounded-lg bg-papel-2 px-4 py-3">
                <p className="font-bold">{e.titulo}</p>
                <p className={e.resumen ? "" : "text-tinta-suave italic"}>
                  {e.resumen ?? "En curso: se resume cuando cambian de escena."}
                </p>
              </li>
            ))}
          </ol>
        </section>
      ))}

      {c.misiones.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-titulo text-2xl font-bold">Misiones</h2>
          <ul className={`${tarjeta} flex flex-col gap-2`}>
            {c.misiones.map((m, i) => (
              <li key={i}>
                <span className="font-bold">{m.titulo}</span>
                {m.personal && <span className="text-sm text-oro"> · tuya, solo vos la ves</span>}
                <span className="text-tinta-suave"> · {ESTADO_MISION[m.estado] ?? m.estado}</span>
                {m.descripcion && <p className="text-sm">{m.descripcion}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {c.pnj.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-titulo text-2xl font-bold">A quiénes conocieron</h2>
          <p className={tarjeta}>
            {c.pnj.map((n) => `${n.nombre} (${n.vivo ? n.actitud : "murió"})`).join(" · ")}
          </p>
        </section>
      )}
    </>
  );
}
