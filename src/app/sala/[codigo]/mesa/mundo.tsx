"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { MapaMundo } from "@/modulos/dm";
import { AGUA, NIEBLA, type Punto } from "@/modulos/reglas";
import { Maximize2, X } from "lucide-react";
import { Esquinas } from "./adornos";
import { COLUMNAS, fondoMunieco } from "./retrato";

const T = 16; // las baldosas de Kenney
const PASO_MS = 140;
const TAMANIO_MUNIECO = 1.4; // en casillas: un poco más grandes que el terreno, para verlos
// Hasta 6 muñecos alrededor de la casilla, sin taparse del todo.
const DESVIO: [number, number][] = [
  [0, 0],
  [0.45, 0.2],
  [-0.45, 0.2],
  [0.25, -0.35],
  [-0.25, -0.35],
  [0, 0.45],
];

function cargarImagen(src: string) {
  const img = new Image();
  img.src = src;
  return img.decode().then(() => img);
}

/** El mapa de la región en pixel art, con el grupo caminando de un lugar a otro. */
export function MapaDelMundo({ mundo }: { mundo: MapaMundo }) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const aca = mundo.lugares.find((l) => l.aca) ?? null;
  const [pos, setPos] = useState<Punto | null>(aca && { x: aca.x, y: aca.y });
  const ax = aca?.x;
  const ay = aca?.y;
  const destino = useRef<Punto | null>(pos);
  const marco = useRef<HTMLDivElement>(null);
  const [grande, setGrande] = useState(false);

  // Con el mapa grande abierto, Escape lo cierra.
  useEffect(() => {
    if (!grande) return;
    const cerrar = (e: KeyboardEvent) => e.key === "Escape" && setGrande(false);
    window.addEventListener("keydown", cerrar);
    return () => window.removeEventListener("keydown", cerrar);
  }, [grande]);

  // Al abrir, si el mapa no entra entero, se centra en el grupo.
  useEffect(() => {
    const m = marco.current;
    if (!m || ax === undefined) return;
    m.scrollLeft = (ax / mundo.ancho) * m.scrollWidth - m.clientWidth / 2;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir: después lo mueve quien mira
  }, []);

  // El terreno: se dibuja de nuevo solo cuando cambia lo que se ve.
  useEffect(() => {
    let vivo = true;
    void cargarImagen("/pixel/tiny-town.png").then((hoja) => {
      const g = lienzo.current?.getContext("2d");
      if (!vivo || !g) return;
      g.imageSmoothingEnabled = false;
      const baldosa = (i: number, x: number, y: number) =>
        g.drawImage(hoja, (i % COLUMNAS) * T, Math.floor(i / COLUMNAS) * T, T, T, x * T, y * T, T, T);
      for (let k = 0; k < mundo.suelo.length; k++) {
        const x = k % mundo.ancho;
        const y = Math.floor(k / mundo.ancho);
        const s = mundo.suelo[k]!;
        if (s === NIEBLA) {
          // Tierra sin explorar: pergamino con un rayado, como en los mapas viejos.
          g.fillStyle = "#d8c8a0";
          g.fillRect(x * T, y * T, T, T);
          g.fillStyle = "#c6b48a";
          for (let d = (x + y) % 2 ? 2 : 6; d < T; d += 8) g.fillRect(x * T + d, y * T, 1, T);
          continue;
        }
        if (s === AGUA) {
          g.fillStyle = "#3d8fd1";
          g.fillRect(x * T, y * T, T, T);
          g.fillStyle = "#7cc0ee";
          g.fillRect(x * T + ((x * 7 + y * 3) % 10), y * T + ((x * 5 + y) % 12) + 2, 4, 1);
        } else baldosa(s, x, y);
        const a = mundo.adorno[k]!;
        if (a >= 0) baldosa(a, x, y);
      }
    });
    return () => {
      vivo = false;
    };
  }, [mundo.suelo, mundo.adorno, mundo.ancho]);

  // Por dónde caminar de un lugar a otro: el camino que conocen, o derecho si no hay uno.
  const pasosEntre = useEffectEvent((desde: Punto, hasta: Punto): Punto[] => {
    const igual = (a: Punto, b: Punto) => a.x === b.x && a.y === b.y;
    const camino = mundo.caminos.find(
      (c) =>
        (igual(c[0]!, desde) && igual(c.at(-1)!, hasta)) || (igual(c[0]!, hasta) && igual(c.at(-1)!, desde)),
    );
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return [hasta];
    return camino ? (igual(camino[0]!, desde) ? camino : [...camino].reverse()) : [desde, hasta];
  });

  // Cuando el grupo llega a otro lugar, los muñecos caminan hasta ahí, una casilla por vez.
  useEffect(() => {
    if (ax === undefined || ay === undefined) return;
    const hasta = { x: ax, y: ay };
    const desde = destino.current ?? hasta;
    destino.current = hasta;
    const pasos = pasosEntre(desde, hasta);
    let i = 0;
    const reloj = setInterval(() => {
      setPos(pasos[i]!);
      if (++i >= pasos.length) clearInterval(reloj);
    }, PASO_MS);
    return () => clearInterval(reloj);
  }, [ax, ay]);

  const pc = (v: number, total: number) => `${(v / total) * 100}%`;
  const sinExplorar = mundo.lugares.filter((l) => !l.nombre).length;

  return (
    <section aria-labelledby="mundo-titulo" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2 id="mundo-titulo" className="font-titulo text-xl font-bold">
          Mapa de la región
        </h2>
        <button
          type="button"
          onClick={() => setGrande(true)}
          aria-label="Ver el mapa grande"
          className="grid size-11 cursor-pointer place-items-center rounded-lg border border-linea text-tinta-suave transition-colors hover:border-cuero hover:text-tinta"
        >
          <Maximize2 aria-hidden className="size-4" />
        </button>
      </div>
      {grande && (
        <div aria-hidden onClick={() => setGrande(false)} className="fixed inset-0 z-40 bg-tinta/50" />
      )}
      {/* En pantallas angostas el mapa no se achica de más: se desliza de costado, centrado en el grupo. */}
      <div
        ref={marco}
        role={grande ? "dialog" : undefined}
        aria-modal={grande || undefined}
        aria-label={grande ? "Mapa de la región" : undefined}
        className={`overflow-x-auto rounded-lg border-[5px] border-double border-cuero/70 bg-[#d9c79f] p-1 shadow-[inset_0_0_0_1px_rgba(43,29,18,0.25)] ${
          grande
            ? "fixed inset-x-4 top-1/2 z-50 mx-auto max-w-[min(100%,140dvh)] -translate-y-1/2 shadow-2xl"
            : ""
        }`}
      >
        <div className="relative w-full min-w-[32rem] xl:min-w-0">
          <canvas
            ref={lienzo}
            width={mundo.ancho * T}
            height={mundo.alto * T}
            aria-hidden
            className="block h-auto w-full [image-rendering:pixelated] [filter:sepia(0.3)_saturate(0.85)_contrast(1.05)]"
          />
          {/* Viñeta de pergamino viejo y la rosa de los vientos, como en los mapas dibujados. */}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 shadow-[inset_0_0_28px_rgba(91,70,54,0.55)]"
          />
          <RosaDeLosVientos />
          <Esquinas />
          {grande && (
            <button
              type="button"
              onClick={() => setGrande(false)}
              aria-label="Cerrar el mapa grande"
              className="absolute top-2 right-2 grid size-11 cursor-pointer place-items-center rounded-lg bg-papel/90 shadow"
            >
              <X aria-hidden className="size-5" />
            </button>
          )}
          {mundo.lugares.map((l) => (
            <span
              key={`${l.x},${l.y}`}
              aria-hidden
              style={{ left: pc(l.x + 0.5, mundo.ancho), top: pc(l.y + 1, mundo.alto) }}
              className={`pointer-events-none absolute -translate-x-1/2 rounded px-1 text-[0.65rem] leading-tight font-bold whitespace-nowrap sm:text-xs ${
                l.nombre ? "bg-papel/90 text-tinta" : "bg-tinta/80 text-sobre-lacre"
              } ${l.aca ? "ring-2 ring-lacre" : ""}`}
            >
              {l.nombre ?? "?"}
            </span>
          ))}
          {pos &&
            mundo.grupo.slice(0, DESVIO.length).map((p, i) => {
              return (
                <span
                  key={p.nombre}
                  title={p.nombre}
                  style={{
                    left: pc(pos.x - 0.2 + DESVIO[i]![0], mundo.ancho),
                    top: pc(pos.y - 0.7 + DESVIO[i]![1], mundo.alto),
                    width: pc(TAMANIO_MUNIECO, mundo.ancho),
                    aspectRatio: "1",
                    ...fondoMunieco(p.clase),
                    transitionDuration: `${PASO_MS}ms`,
                  }}
                  className="absolute [image-rendering:pixelated] drop-shadow-[0_1px_0_rgba(0,0,0,0.6)] transition-[left,top] ease-linear motion-reduce:transition-none"
                />
              );
            })}
        </div>
      </div>
      <p>
        {aca?.nombre ? (
          <>
            Están en <strong>{aca.nombre}</strong>
            {aca.descripcion && `: ${aca.descripcion}`}
          </>
        ) : (
          "El grupo todavía no llegó a ningún lugar del mapa."
        )}
      </p>
      {sinExplorar > 0 && (
        <p className="text-sm text-tinta-suave">
          Los «?» son lugares que todavía no conocen: díganle al DM hacia dónde van.
        </p>
      )}
    </section>
  );
}

/** La rosa de los vientos de la esquina, en tinta sobre el pergamino. */
function RosaDeLosVientos() {
  return (
    <svg
      aria-hidden
      viewBox="-50 -50 100 100"
      className="pointer-events-none absolute right-[3%] bottom-[4%] w-[17%] max-w-24 text-tinta/75"
    >
      <circle r="30" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle r="26" fill="none" stroke="currentColor" strokeWidth="0.75" />
      <path
        d="M0-44 6-6 0 0-6-6Z M44 0 6 6 0 0 6-6Z M0 44-6 6 0 0 6 6Z M-44 0-6-6 0 0-6 6Z"
        fill="currentColor"
      />
      <path
        d="M0-44-6-6 0 0Z M44 0 6-6 0 0Z M0 44 6 6 0 0Z M-44 0-6 6 0 0Z"
        fill="#f3e9d2"
        stroke="currentColor"
        strokeWidth="0.75"
      />
      <path d="M22-22 4-4 M22 22 4 4 M-22 22-4 4 M-22-22-4-4" stroke="currentColor" strokeWidth="2" />
      <text y="-46" textAnchor="middle" fontSize="11" fontWeight="bold" fill="currentColor">
        N
      </text>
    </svg>
  );
}
