"use client";

export const opcion =
  "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-linea bg-papel-2 px-3 py-2 has-checked:border-cuero has-checked:bg-papel has-disabled:cursor-default has-disabled:opacity-60";

export type OpcionLista = { valor: string; nombre: string; detalle?: string };

/** Una lista de casillas para elegir hasta `cuantos`: las demás se apagan al llegar. */
export function Elegir({
  titulo,
  ayuda,
  opciones,
  cuantos,
  elegidos,
  cambiar,
}: {
  titulo: string;
  ayuda: string;
  opciones: OpcionLista[];
  cuantos: number;
  elegidos: string[];
  cambiar: (v: string[]) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 font-bold">{titulo}</legend>
      <p className="text-sm text-tinta-suave">
        {ayuda} Elegidos: {elegidos.length} de {cuantos}.
      </p>
      <div className="grid max-h-72 gap-1 overflow-y-auto rounded-lg border border-linea p-1 sm:grid-cols-2">
        {opciones.map((o) => {
          const marcado = elegidos.includes(o.valor);
          return (
            <label key={o.valor} className={opcion}>
              <input
                type="checkbox"
                checked={marcado}
                disabled={!marcado && elegidos.length >= cuantos}
                onChange={() =>
                  cambiar(marcado ? elegidos.filter((x) => x !== o.valor) : [...elegidos, o.valor])
                }
              />
              <span>
                {o.nombre}
                {o.detalle && <span className="text-sm text-tinta-suave"> · {o.detalle}</span>}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Conjuros del catálogo como opciones de la lista, con su nivel. */
export const comoOpciones = (lista: { nombre: string; nivel: number; queHace?: string }[]): OpcionLista[] =>
  lista.map((c) => ({
    valor: c.nombre,
    nombre: c.nombre,
    detalle: [c.nivel && `nivel ${c.nivel}`, c.queHace].filter(Boolean).join(" · ") || undefined,
  }));
