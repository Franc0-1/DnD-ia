import { Crosshair, Sparkles, Sword } from "lucide-react";
import type { ConjuroExplicado, Hoja } from "@/modulos/personajes";
import { leerAtaque } from "./ataques";

const fila = "rounded-xl border border-linea bg-papel-2 px-3 py-2 shadow-sm";

/** Los usos que quedan, como puntos: llenos los libres. */
const Puntos = ({ max, usados }: { max: number; usados: number }) => (
  <>
    <span aria-hidden className="flex flex-wrap gap-0.5">
      {Array.from({ length: max }, (_, i) => (
        <span
          key={i}
          className={`size-3 rounded-full border border-cuero ${i < max - usados ? "bg-oro" : ""}`}
        />
      ))}
    </span>
    <span className="sr-only">
      {max - usados} de {max} libres
    </span>
  </>
);

/** Los espacios de conjuro por nivel. */
export function Espacios({ espacios }: { espacios: Hoja["espacios"] }) {
  if (!Object.keys(espacios).length) return null;
  return (
    <ul aria-label="Espacios de conjuro" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {Object.entries(espacios).map(([nivel, e]) => (
        <li key={nivel} className="flex items-center gap-1.5">
          <span className="text-tinta-suave">Nivel {nivel}</span>
          <Puntos max={e.max} usados={e.usados} />
        </li>
      ))}
    </ul>
  );
}

/** Los rasgos de clase que se gastan, con cuántos usos quedan y cuándo vuelven. */
export function RasgosConUsos({ rasgos }: { rasgos: Hoja["rasgosConUsos"] }) {
  return (
    <ul aria-label="Rasgos con usos" className="flex flex-col gap-1.5 text-sm">
      {rasgos.map((r) => (
        <li key={r.nombre} className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 ${fila}`}>
          <b>{r.nombre}</b>
          {r.max === null ? (
            <span className="text-tinta-suave">sin límite</span>
          ) : (
            <span className="flex items-center gap-2 text-tinta-suave tabular-nums">
              {r.max <= 10 && <Puntos max={r.max} usados={r.usados} />}
              <span aria-hidden={r.max <= 10}>
                {r.max - r.usados} de {r.max}
              </span>
              <span>· vuelven con el descanso {r.recupera}</span>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Lleva el ataque o el conjuro al cuadro de Hablar, para decir a quién y mandarlo. */
const Usar = ({ que, texto, usar }: { que: string; texto: string; usar: () => void }) => (
  <button
    type="button"
    onClick={usar}
    aria-label={`${texto}: ${que}`}
    className="ml-auto min-h-11 shrink-0 cursor-pointer rounded-lg bg-lacre px-3 font-bold text-sobre-lacre"
  >
    {texto}
  </button>
);

/** Los ataques de la hoja, cada uno con cuánto pega y cómo se usa. `usar`: en la mesa, el botón para atacar. */
export function ListaAtaques({ ataques, usar }: { ataques: string[]; usar?: (ataque: string) => void }) {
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
              {usar && <Usar que={a.nombre} texto="Atacar" usar={() => usar(a.nombre)} />}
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

/** Los conjuros de la hoja, con qué hace cada uno. `usar`: en la mesa, el botón para lanzarlo. */
export function ListaConjuros({
  conjuros,
  usar,
}: {
  conjuros: ConjuroExplicado[];
  usar?: (conjuro: string) => void;
}) {
  return (
    <ul className="flex flex-col gap-1.5 text-sm">
      {conjuros.map((c, i) => (
        <li key={i} className={fila}>
          <p className="flex items-center gap-1.5">
            <Sparkles aria-hidden className="size-4 shrink-0 text-oro" />
            <b>{c.texto}</b>
            {usar && <Usar que={c.texto} texto="Lanzar" usar={() => usar(c.texto.replace(/ \(.*$/, ""))} />}
          </p>
          {c.datos && <p className="mt-0.5 text-xs text-tinta-suave">{c.datos}</p>}
          {c.queHace && <p className="mt-0.5 first-letter:uppercase">{c.queHace}.</p>}
        </li>
      ))}
    </ul>
  );
}
