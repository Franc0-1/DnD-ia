"use client";

import { startTransition, useActionState, useState } from "react";
import type { Aviso, Borrador } from "@/modulos/personajes";
import { textoClases } from "@/modulos/reglas";
import { guardarHojaPdf, importarHojaPdf, type Resultado } from "./acciones";

const ATRIBUTOS = [
  ["fue", "FUE"],
  ["des", "DES"],
  ["con", "CON"],
  ["intel", "INT"],
  ["sab", "SAB"],
  ["car", "CAR"],
] as const;

/** Con `sala`, después de revisar se puede guardar el personaje en esa sala. */
export function FormularioImportar({ sala }: { sala?: string }) {
  const [resultado, accion, cargando] = useActionState<Resultado, FormData>(importarHojaPdf, null);
  const [guardado, guardar, guardando] = useActionState<Resultado, FormData>(guardarHojaPdf, null);
  // React vacía el formulario después de la acción: el archivo se guarda aparte para volver a mandarlo al guardar.
  const [archivo, setArchivo] = useState<File | null>(null);

  function guardarEnSala() {
    if (!archivo || !sala) return;
    const datos = new FormData();
    datos.set("pdf", archivo);
    datos.set("sala", sala);
    startTransition(() => guardar(datos));
  }

  return (
    <div className="flex flex-col gap-6">
      <form action={accion} className="flex flex-col gap-3 rounded-xl border border-linea bg-papel p-5">
        <label htmlFor="pdf" className="font-bold">
          Hoja de personaje (PDF, hasta 4 MB)
        </label>
        <input
          id="pdf"
          name="pdf"
          type="file"
          accept="application/pdf,.pdf"
          required
          onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
          className="min-h-11 rounded-lg border border-linea bg-papel-2 p-2 file:mr-3 file:min-h-9 file:cursor-pointer file:rounded-md file:border-0 file:bg-cuero file:px-3 file:text-sobre-lacre"
        />
        <button
          type="submit"
          disabled={cargando}
          className="min-h-12 cursor-pointer rounded-xl bg-lacre px-5 font-bold text-sobre-lacre transition-opacity disabled:cursor-wait disabled:opacity-60"
        >
          {cargando ? "Leyendo la hoja…" : "Importar"}
        </button>
      </form>

      <div aria-live="polite">
        {resultado && !resultado.ok && (
          <p role="alert" className="rounded-xl border border-lacre bg-papel p-4 text-lacre">
            {resultado.error}
          </p>
        )}
        {resultado?.ok && (
          <div className="flex flex-col gap-4">
            <Revision borrador={resultado.importacion.borrador} avisos={resultado.importacion.avisos} />
            {sala ? (
              <>
                {guardado && !guardado.ok && (
                  <p role="alert" className="text-lacre">
                    {guardado.error}
                  </p>
                )}
                <button
                  type="button"
                  onClick={guardarEnSala}
                  disabled={guardando || !archivo}
                  className="min-h-12 cursor-pointer rounded-xl bg-lacre px-5 font-bold text-sobre-lacre transition-opacity disabled:cursor-wait disabled:opacity-60"
                >
                  {guardando ? "Guardando…" : "Guardar en la sala"}
                </button>
              </>
            ) : (
              <p className="text-sm text-tinta-suave">
                Para guardarlo, entrá a tu sala y usá «Importar tu personaje» desde ahí.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Revision({ borrador: b, avisos }: { borrador: Borrador; avisos: Aviso[] }) {
  return (
    <section className="flex flex-col gap-5">
      <div className="rounded-xl border border-linea bg-papel p-5">
        <h2 className="font-titulo text-3xl font-bold">{b.nombre}</h2>
        <p className="text-tinta-suave">
          {textoClases({ clase: b.clase, nivel: b.nivel, otras_clases: b.otrasClases })} ·{" "}
          {b.raza || "raza sin completar"} · {b.trasfondo}
        </p>
        <dl className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {ATRIBUTOS.map(([clave, sigla]) => (
            <div key={clave} className="rounded-lg bg-papel-2 p-2 text-center">
              <dt className="text-sm text-tinta-suave">{sigla}</dt>
              <dd className="text-xl font-bold">{b.atributos[clave]}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 flex flex-wrap gap-x-6 gap-y-1">
          <span>
            <b>PV</b> {b.pvActual}/{b.pvMax}
          </span>
          <span>
            <b>CA</b> {b.ca}
          </span>
          <span>
            <b>Velocidad</b> {b.velocidad} pies
          </span>
        </p>
        {b.ataques.length > 0 && (
          <p className="mt-2">
            <b>Ataques:</b> {b.ataques.join(" · ")}
          </p>
        )}
        {b.conjuros.length > 0 && (
          <p className="mt-2">
            <b>Conjuros:</b> {b.conjuros.join(", ")}
          </p>
        )}
        {b.equipo.length > 0 && (
          <p className="mt-2">
            <b>Lleva:</b> {b.equipo.join(", ")}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <h3 className="font-titulo text-2xl font-bold">
          {avisos.length === 0 ? "Todo cuadra con las reglas" : `Hay ${avisos.length} cosas para revisar`}
        </h3>
        {avisos.length > 0 && (
          <p className="text-tinta-suave">
            Cuando se guarde el personaje se van a usar los valores calculados.
          </p>
        )}
        <ul className="flex flex-col gap-2">
          {avisos.map((a) => (
            <li key={a.campo} className="rounded-xl border border-dashed border-lacre bg-papel p-4">
              <p className="font-bold">{a.campo}</p>
              <p>
                En tu hoja: <b>{a.enHoja}</b> · Según las reglas: <b>{a.calculado}</b>
              </p>
              <p className="text-tinta-suave">{a.mensaje}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
