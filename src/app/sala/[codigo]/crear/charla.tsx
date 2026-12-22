"use client";

import { useState, useTransition } from "react";
import type { Borrador, Charla, Eleccion } from "@/modulos/personajes";
import { esHabilidad, NOMBRE_HABILIDAD, PERICIA_LADRON } from "@/modulos/reglas";
import { charlarAccion, guardarCreadoAccion } from "./acciones";

const SALUDO =
  "¡Hola! Contame qué héroe te imaginás: ¿te gusta pelear de cerca, de lejos, con magia, a escondidas o hablando? Y algo de su historia, si se te ocurre.";

const SIGLAS = [
  ["fue", "FUE"],
  ["des", "DES"],
  ["con", "CON"],
  ["intel", "INT"],
  ["sab", "SAB"],
  ["car", "CAR"],
] as const;

export function CharlaCreacion({ sala }: { sala: string }) {
  const [charla, setCharla] = useState<Charla>([{ rol: "guia", texto: SALUDO }]);
  const [texto, setTexto] = useState("");
  const [propuesta, setPropuesta] = useState<{ eleccion: Eleccion; borrador: Borrador } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pensando, startPensar] = useTransition();
  const [guardando, startGuardar] = useTransition();

  function mandar() {
    if (!texto.trim() || pensando) return;
    const nueva: Charla = [...charla, { rol: "jugador", texto: texto.trim() }];
    setCharla(nueva);
    setTexto("");
    startPensar(async () => {
      const r = await charlarAccion(sala, nueva).catch(() => ({
        ok: false as const,
        error: "No hay conexión. Probá de nuevo en un rato.",
      }));
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setError(null);
      setCharla([...nueva, { rol: "guia", texto: r.mensaje }]);
      if (r.eleccion && r.borrador) setPropuesta({ eleccion: r.eleccion, borrador: r.borrador });
    });
  }

  function guardar() {
    if (!propuesta) return;
    startGuardar(async () => {
      const r = await guardarCreadoAccion(sala, propuesta.eleccion);
      if (r) setError(r.error);
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <ol className="flex flex-col gap-3" aria-live="polite" aria-label="Charla">
        {charla.map((m, i) => (
          <li
            key={i}
            className={
              m.rol === "jugador"
                ? "w-fit max-w-[85%] self-end rounded-xl bg-papel-2 px-4 py-2"
                : "font-narracion text-lg leading-relaxed"
            }
          >
            {m.texto}
          </li>
        ))}
        {pensando && <li className="text-tinta-suave">Pensando tu personaje…</li>}
      </ol>

      {propuesta && <Ficha b={propuesta.borrador} />}
      {propuesta && (
        <button
          type="button"
          onClick={guardar}
          disabled={guardando || pensando}
          className="min-h-12 cursor-pointer rounded-xl bg-lacre px-5 font-bold text-sobre-lacre disabled:cursor-wait disabled:opacity-60"
        >
          {guardando ? "Guardando…" : `Jugar con ${propuesta.borrador.nombre}`}
        </button>
      )}

      {error && (
        <p role="alert" className="rounded-xl border border-enemigo bg-papel p-3 text-enemigo">
          {error}
        </p>
      )}

      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          mandar();
        }}
      >
        <label htmlFor="charla" className="font-bold">
          {propuesta ? "¿Querés cambiar algo?" : "Tu respuesta"}
        </label>
        <textarea
          id="charla"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            // Enter manda; Shift+Enter baja de línea.
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              mandar();
            }
          }}
          maxLength={2000}
          rows={2}
          placeholder={
            propuesta ? "Ej.: Que sea enano y use un hacha" : "Ej.: Una arquera que creció en el bosque"
          }
          className="rounded-xl border border-linea bg-papel p-3"
        />
        <button
          type="submit"
          disabled={pensando || !texto.trim()}
          className="min-h-12 cursor-pointer rounded-xl border-2 border-lacre px-5 font-bold text-lacre disabled:cursor-default disabled:opacity-60"
        >
          {pensando ? "Pensando…" : "Mandar"}
        </button>
      </form>
    </div>
  );
}

function Ficha({ b }: { b: Borrador }) {
  const con = (prefijo: string) =>
    b.competencias
      .filter((c) => c.startsWith(prefijo))
      .map((c) => c.slice(prefijo.length))
      .map((h) => (esHabilidad(h) ? NOMBRE_HABILIDAD[h] : h));
  const habilidades = con("habilidad:");
  const pericias = [
    ...con("pericia:"),
    ...(b.rasgos.includes(PERICIA_LADRON) ? ["Herramientas de ladrón"] : []),
  ];
  return (
    <section aria-label={`Ficha de ${b.nombre}`} className="rounded-xl border-2 border-oro bg-papel p-5">
      <h2 className="font-titulo text-3xl font-bold">{b.nombre}</h2>
      <p className="text-tinta-suave">
        {b.raza} · <span className="capitalize">{b.clase}</span> nivel 1 · {b.trasfondo}
      </p>
      <dl className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
        {SIGLAS.map(([clave, sigla]) => (
          <div key={clave} className="rounded-lg bg-papel-2 p-2 text-center">
            <dt className="text-sm text-tinta-suave">{sigla}</dt>
            <dd className="text-xl font-bold">{b.atributos[clave]}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 flex flex-wrap gap-x-6 gap-y-1">
        <span>
          <b>PV</b> {b.pvMax}
        </span>
        <span>
          <b>CA</b> {b.ca}
        </span>
        <span>
          <b>Velocidad</b> {b.velocidad} pies
        </span>
      </p>
      <p className="mt-2">
        <b>Bueno en:</b> {habilidades.join(", ")}
      </p>
      {pericias.length > 0 && (
        <p className="mt-2">
          <b>Experto en:</b> {pericias.join(", ")} (el doble de bono)
        </p>
      )}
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
          <b>Lleva:</b> {b.equipo.join(", ")} y {b.monedas.oro} monedas de oro
        </p>
      )}
      {b.historia && <p className="mt-2 font-narracion">{b.historia}</p>}
    </section>
  );
}
