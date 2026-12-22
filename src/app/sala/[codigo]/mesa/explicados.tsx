import { Crosshair, Sparkles, Sword } from "lucide-react";
import type { ConjuroExplicado } from "@/modulos/personajes";
import { leerAtaque } from "./ataques";

const fila = "rounded-xl border border-linea bg-papel-2 px-3 py-2 shadow-sm";

/** Los ataques de la hoja, cada uno con cuánto pega y cómo se usa. */
export function ListaAtaques({ ataques }: { ataques: string[] }) {
  return (
    <ul className="flex flex-col gap-1.5 text-sm">
      {ataques.map((linea, i) => {
        const a = leerAtaque(linea);
        if (!a)
          return (
            <li key={i} className={fila}>
              {linea}
            </li>
          );
        const Icono = a.tipo === "Distancia" ? Crosshair : Sword;
        return (
          <li key={i} className={fila}>
            <p className="flex items-center gap-1.5">
              <Icono aria-hidden className="size-4 shrink-0 text-cuero" />
              <span>
                <b>{a.nombre}</b> <span className="text-tinta-suave">· {a.tipo}</span>
              </span>
            </p>
            <dl className="mt-1 flex flex-wrap gap-x-3 text-xs text-tinta-suave">
              {[
                ["Para pegar", `d20 ${a.ataque}`],
                ["Daño", a.danio],
                ["Alcance", a.alcance],
              ].map(([que, cuanto]) => (
                <div key={que}>
                  <dt className="inline">{que}: </dt>
                  <dd className="inline font-bold text-tinta">{cuanto}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-1">{a.queHace}</p>
          </li>
        );
      })}
    </ul>
  );
}

/** Los conjuros de la hoja, con qué hace cada uno. */
export function ListaConjuros({ conjuros }: { conjuros: ConjuroExplicado[] }) {
  return (
    <ul className="flex flex-col gap-1.5 text-sm">
      {conjuros.map((c, i) => (
        <li key={i} className={fila}>
          <p className="flex items-center gap-1.5">
            <Sparkles aria-hidden className="size-4 shrink-0 text-oro" />
            <b>{c.texto}</b>
          </p>
          {c.datos && <p className="mt-0.5 text-xs text-tinta-suave">{c.datos}</p>}
          {c.queHace && <p className="mt-0.5 first-letter:uppercase">{c.queHace}.</p>}
        </li>
      ))}
    </ul>
  );
}
