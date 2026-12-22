"use client";

import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type KeyboardEvent as TeclaReact,
  type PointerEvent as PunteroReact,
} from "react";
import type { MapaMundo } from "@/modulos/dm";
import { MAP_ASSETS, type Punto, type TipoLugar } from "@/modulos/reglas";
import { Flag, LocateFixed, Maximize2, Minus, Plus, X } from "lucide-react";
import { Esquinas } from "./adornos";
import { acercar, encuadrar, type Camara } from "./camara";
import { fondoMunieco } from "./retrato";
import { dibujarMapa, LADO } from "./terreno";

const PASO_MS = 140;
/** Cuántos muñecos se muestran en fila; los demás se cuentan en un «+N». */
const MUNIECOS = 3;
const ZOOM = 1.35;

const NOMBRE_TIPO: Record<TipoLugar, string> = {
  pueblo: "Aldea",
  ciudad: "Ciudad",
  castillo: "Castillo",
  torre: "Torre",
  templo: "Templo",
  ruinas: "Ruinas",
  cueva: "Cueva",
  mazmorra: "Mazmorra",
  campamento: "Campamento",
  puerto: "Puerto",
  mina: "Mina",
  claro: "Claro",
};

function cargarImagen(src: string) {
  const img = new Image();
  img.src = src;
  return img.decode().then(() => img);
}

/** Para qué lado queda `b` desde `a`: «al noreste». */
function rumbo(a: Punto, b: Punto) {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  // Es diagonal si un eje no le gana por más del doble al otro.
  const ns = Math.abs(dy) * 2 >= Math.abs(dx) ? (dy < 0 ? "norte" : "sur") : "";
  const eo = Math.abs(dx) * 2 >= Math.abs(dy) ? (dx < 0 ? "oeste" : "este") : "";
  return `al ${ns && eo ? `${ns === "norte" ? "nor" : "sud"}${eo}` : ns || eo}`;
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
  const [ventana, setVentana] = useState({ ancho: 360, alto: 270 });
  const [camara, setCamara] = useState<Camara>({
    x: (ax ?? mundo.ancho / 2) + 0.5,
    y: (ay ?? mundo.alto / 2) + 0.5,
    lado: null,
  });
  /** Al centrar o viajar, el mapa se desliza; al arrastrar sigue al dedo. */
  const [suave, setSuave] = useState(false);
  /** El banderín con el cartelito abierto. */
  const [cartel, setCartel] = useState<string | null>(null);
  const dedos = useRef(new Map<number, Punto>());
  const arrastra = useRef(false);

  const vista = encuadrar(camara, mundo, ventana);
  const { lado } = vista;

  const zoom = (factor: number, punto: Punto = { x: 0, y: 0 }) => {
    setSuave(false);
    setCamara((c) => acercar(c, factor, punto, mundo, ventana));
  };
  const irA = (p: Punto) => {
    setSuave(true);
    setCamara((c) => ({ ...c, x: p.x + 0.5, y: p.y + 0.5 }));
  };
  const correr = (dx: number, dy: number) => {
    setCamara((c) => {
      const v = encuadrar(c, mundo, ventana);
      return { lado: v.lado, x: v.x - dx / v.lado, y: v.y - dy / v.lado };
    });
  };

  // Escape cierra primero el cartelito y después el mapa grande.
  useEffect(() => {
    if (!grande && !cartel) return;
    const cerrar = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (cartel) setCartel(null);
      else setGrande(false);
    };
    window.addEventListener("keydown", cerrar);
    return () => window.removeEventListener("keydown", cerrar);
  }, [grande, cartel]);

  useEffect(() => {
    const m = marco.current;
    if (!m) return;
    const mide = new ResizeObserver(() => {
      // Con la pestaña escondida mide 0: se queda con lo último.
      if (m.clientWidth && m.clientHeight) setVentana({ ancho: m.clientWidth, alto: m.clientHeight });
    });
    mide.observe(m);
    return () => mide.disconnect();
  }, []);

  // La rueda acerca en el mapa grande; en la columna, solo con Ctrl, para no robarle el scroll a la página.
  const rueda = useEffectEvent((e: WheelEvent) => {
    if (!grande && !e.ctrlKey) return;
    e.preventDefault();
    zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) / 200), desdeElCentro(e));
  });
  useEffect(() => {
    const m = marco.current;
    // React escucha la rueda en modo pasivo, y ahí no se puede frenar el scroll.
    const alGirar = (e: WheelEvent) => rueda(e);
    m?.addEventListener("wheel", alGirar, { passive: false });
    return () => m?.removeEventListener("wheel", alGirar);
  }, []);

  function desdeElCentro(e: { clientX: number; clientY: number }): Punto {
    const r = marco.current!.getBoundingClientRect();
    return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
  }
  function apoyar(e: PunteroReact) {
    if (e.button !== 0) return;
    if (dedos.current.size === 0) arrastra.current = false;
    dedos.current.set(e.pointerId, desdeElCentro(e));
    setCartel(null);
  }
  function mover(e: PunteroReact) {
    const antes = dedos.current.get(e.pointerId);
    if (!antes) return;
    const ahora = desdeElCentro(e);
    // Un toque con el dedo tiembla un poco: recién a los 5 píxeles es arrastrar.
    if (!arrastra.current && Math.hypot(ahora.x - antes.x, ahora.y - antes.y) < 5) return;
    if (!arrastra.current) {
      arrastra.current = true;
      setSuave(false);
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const otro = [...dedos.current].find(([id]) => id !== e.pointerId)?.[1];
    dedos.current.set(e.pointerId, ahora);
    if (!otro) return correr(ahora.x - antes.x, ahora.y - antes.y);
    // Pellizco: se acerca según cuánto se separan los dedos, y sigue al punto del medio.
    const largo = (p: Punto) => Math.max(1, Math.hypot(p.x - otro.x, p.y - otro.y));
    zoom(largo(ahora) / largo(antes), { x: (ahora.x + otro.x) / 2, y: (ahora.y + otro.y) / 2 });
    correr((ahora.x - antes.x) / 2, (ahora.y - antes.y) / 2);
  }
  const levantar = (e: PunteroReact) => dedos.current.delete(e.pointerId);
  function tecla(e: TeclaReact) {
    if (e.target !== e.currentTarget) return;
    const paso = 60;
    const accion = {
      ArrowLeft: () => correr(paso, 0),
      ArrowRight: () => correr(-paso, 0),
      ArrowUp: () => correr(0, paso),
      ArrowDown: () => correr(0, -paso),
      "+": () => zoom(ZOOM),
      "-": () => zoom(1 / ZOOM),
    }[e.key];
    if (!accion) return;
    e.preventDefault();
    accion();
  }

  // El terreno: se dibuja de nuevo solo cuando cambia lo que se ve (la mesa se recarga seguido con lo mismo).
  const dibujo = JSON.stringify([mundo.suelo, mundo.adorno, mundo.caminos, mundo.lugares]);
  const dibujar = useEffectEvent((hoja: HTMLImageElement) => {
    if (lienzo.current) dibujarMapa(lienzo.current, hoja, mundo);
  });
  useEffect(() => {
    let vivo = true;
    void cargarImagen(MAP_ASSETS.hoja).then((hoja) => {
      if (vivo) dibujar(hoja);
    });
    return () => {
      vivo = false;
    };
  }, [dibujo]);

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

  // Cuando el grupo llega a otro lugar, los muñecos caminan hasta ahí, una casilla por vez, y el mapa los sigue.
  useEffect(() => {
    if (ax === undefined || ay === undefined) return;
    const hasta = { x: ax, y: ay };
    const desde = destino.current ?? hasta;
    if (destino.current && desde.x === ax && desde.y === ay) return;
    destino.current = hasta;
    const pasos = pasosEntre(desde, hasta);
    let i = 0;
    const reloj = setInterval(() => {
      const p = pasos[i]!;
      setPos(p);
      setSuave(true);
      setCamara((c) => ({ ...c, x: p.x + 0.5, y: p.y + 0.5 }));
      if (++i >= pasos.length) clearInterval(reloj);
    }, PASO_MS);
    return () => clearInterval(reloj);
  }, [ax, ay]);

  const pc = (v: number, total: number) => `${(v / total) * 100}%`;
  const sinExplorar = mundo.lugares.filter((l) => !l.nombre);
  const clave = (l: Punto) => `${l.x},${l.y}`;
  const conCartel = sinExplorar.find((l) => clave(l) === cartel);
  const textoDe = (l: Punto) => `Sin explorar${aca ? `, ${rumbo(aca, l)}` : ""}`;
  const tipos = [...new Set(mundo.lugares.flatMap((l) => (l.tipo ? [l.tipo] : [])))];
  const munieco = Math.max(20, lado * 1.1);
  const boton =
    "grid size-11 cursor-pointer place-items-center rounded-lg border border-linea bg-papel/95 text-tinta shadow transition-colors hover:border-cuero disabled:cursor-default disabled:text-tinta/35";
  // Los controles van encima del mapa, pero tocarlos no lo arrastra.
  const aparte = (e: PunteroReact) => e.stopPropagation();

  return (
    <section aria-labelledby="mundo-titulo" className="flex shrink-0 grow flex-col gap-2 xl:grow-0">
      <h2 id="mundo-titulo" className="font-titulo text-xl font-bold">
        Mapa de la región
      </h2>
      {grande && (
        <div aria-hidden onClick={() => setGrande(false)} className="fixed inset-0 z-40 bg-tinta/50" />
      )}
      <div
        role={grande ? "dialog" : undefined}
        aria-modal={grande || undefined}
        aria-label={grande ? "Mapa de la región" : undefined}
        className={`rounded-lg border-[5px] border-double border-cuero/70 bg-[#dccdab] shadow-[inset_0_0_0_1px_rgba(43,29,18,0.25)] ${
          grande
            ? "fixed inset-3 z-50 shadow-2xl sm:inset-6"
            : "relative min-h-72 grow xl:aspect-[5/4] xl:min-h-0 xl:grow-0"
        }`}
      >
        <div
          ref={marco}
          role="group"
          tabIndex={0}
          aria-label="Mapa: arrastralo o usá las flechas para moverlo, más y menos para acercarlo"
          onPointerDown={apoyar}
          onPointerMove={mover}
          onPointerUp={levantar}
          onPointerCancel={levantar}
          onPointerLeave={levantar}
          onKeyDown={tecla}
          className="absolute inset-0 cursor-grab touch-none overflow-clip rounded select-none active:cursor-grabbing"
        >
          <div
            style={{
              width: mundo.ancho * lado,
              height: mundo.alto * lado,
              transform: `translate(${ventana.ancho / 2 - vista.x * lado}px, ${ventana.alto / 2 - vista.y * lado}px)`,
            }}
            className={`absolute top-0 left-0 ${suave ? "transition-transform duration-200 ease-out motion-reduce:transition-none" : ""}`}
          >
            <canvas
              ref={lienzo}
              width={mundo.ancho * LADO}
              height={mundo.alto * LADO}
              aria-hidden
              className="block size-full [filter:sepia(0.25)_saturate(0.9)]"
            />
            <RosaDeLosVientos />
            {pos && mundo.grupo.length > 0 && (
              <span
                title={mundo.grupo.map((p) => p.nombre).join(", ")}
                style={{
                  left: pc(pos.x + 0.5, mundo.ancho),
                  top: pc(pos.y + 0.45, mundo.alto),
                  transitionDuration: `${PASO_MS}ms`,
                }}
                className="absolute z-10 flex -translate-x-1/2 items-center transition-[left,top] ease-linear motion-reduce:transition-none"
              >
                {mundo.grupo.slice(0, MUNIECOS).map((p, i) => (
                  <span
                    key={i}
                    style={{
                      width: munieco,
                      height: munieco,
                      marginLeft: i ? -munieco * 0.15 : 0,
                      ...fondoMunieco(p.clase),
                    }}
                    className="shrink-0 [image-rendering:pixelated] drop-shadow-[0_1px_0_rgba(0,0,0,0.6)]"
                  />
                ))}
                {mundo.grupo.length > MUNIECOS && (
                  <span className="rounded-full bg-tinta px-1.5 text-xs font-bold text-sobre-lacre">
                    +{mundo.grupo.length - MUNIECOS}
                  </span>
                )}
              </span>
            )}
            {mundo.lugares.map((l) =>
              l.nombre ? (
                <span
                  key={clave(l)}
                  style={{ left: pc(l.x + 0.5, mundo.ancho), top: pc(l.y, mundo.alto) }}
                  className={`pointer-events-none absolute max-w-40 -translate-x-1/2 -translate-y-full truncate rounded-full border bg-papel px-2 py-0.5 text-xs font-bold text-tinta shadow-sm ${
                    l.aca ? "z-20 border-lacre ring-1 ring-lacre" : "z-10 border-cuero/50"
                  }`}
                >
                  {l.nombre}
                </span>
              ) : (
                <button
                  key={clave(l)}
                  type="button"
                  aria-label={`${textoDe(l)}. Díganle al DM si quieren ir.`}
                  onClick={() => setCartel(clave(l))}
                  onPointerEnter={(e) => e.pointerType === "mouse" && setCartel(clave(l))}
                  onPointerLeave={(e) => e.pointerType === "mouse" && setCartel(null)}
                  onFocus={(e) => {
                    // Con el teclado, el mapa va hasta el banderín; con el dedo ya se está viendo.
                    if (!e.currentTarget.matches(":focus-visible")) return;
                    setCartel(clave(l));
                    irA(l);
                  }}
                  onBlur={() => setCartel(null)}
                  style={{ left: pc(l.x + 0.5, mundo.ancho), top: pc(l.y + 0.5, mundo.alto) }}
                  className="absolute z-10 grid size-11 -translate-1/2 cursor-pointer place-items-center rounded-full"
                >
                  <span className="grid size-7 place-items-center rounded-full border border-cuero bg-papel text-lacre shadow">
                    <Flag aria-hidden className="size-4" fill="currentColor" />
                  </span>
                </button>
              ),
            )}
          </div>
          {/* Viñeta de pergamino viejo, fija aunque el mapa se mueva. */}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 shadow-[inset_0_0_28px_rgba(91,70,54,0.55)]"
          />
          {conCartel && (
            <Cartel
              texto={textoDe(conCartel)}
              x={ventana.ancho / 2 + (conCartel.x + 0.5 - vista.x) * lado}
              y={ventana.alto / 2 + (conCartel.y + 0.5 - vista.y) * lado}
              ancho={ventana.ancho}
            />
          )}
        </div>
        <Esquinas />
        <div onPointerDown={aparte} className="absolute top-2 right-2 z-30 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => setGrande(!grande)}
            aria-label={grande ? "Cerrar el mapa grande" : "Ver el mapa grande"}
            className={boton}
          >
            {grande ? <X aria-hidden className="size-5" /> : <Maximize2 aria-hidden className="size-4" />}
          </button>
          <button
            type="button"
            onClick={() => zoom(ZOOM)}
            disabled={lado >= vista.maximo}
            aria-label="Acercar el mapa"
            className={boton}
          >
            <Plus aria-hidden className="size-5" />
          </button>
          <button
            type="button"
            onClick={() => zoom(1 / ZOOM)}
            disabled={lado <= vista.minimo}
            aria-label="Alejar el mapa"
            className={boton}
          >
            <Minus aria-hidden className="size-5" />
          </button>
          {pos && (
            <button type="button" onClick={() => irA(pos)} aria-label="Centrar en el grupo" className={boton}>
              <LocateFixed aria-hidden className="size-5" />
            </button>
          )}
        </div>
        <details className="absolute bottom-2 left-2 z-30 max-h-[calc(100%-1rem)] overflow-y-auto rounded-lg border border-linea bg-papel/95 text-sm shadow">
          <summary className="flex min-h-11 cursor-pointer items-center px-3 font-bold">Referencias</summary>
          <ul className="flex flex-col gap-1.5 px-3 pb-3">
            {tipos.map((t) => (
              <li key={t} className="flex items-center gap-2">
                <Baldosa i={MAP_ASSETS.lugares[t]} />
                {NOMBRE_TIPO[t]}
              </li>
            ))}
            <li className="flex items-center gap-2">
              <span aria-hidden className="grid size-6 place-items-center rounded bg-[#83c464]">
                <span className="h-2 w-full border-y border-[#9c7440] bg-[#e6ad72]" />
              </span>
              Camino
            </li>
            <li className="flex items-center gap-2">
              <span aria-hidden className="grid size-6 place-items-center rounded bg-[#dccba2] text-lacre">
                <Flag className="size-4" fill="currentColor" />
              </span>
              Sin explorar
            </li>
          </ul>
        </details>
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
      {sinExplorar.length > 0 && (
        <p className="text-sm text-tinta-suave">
          Los banderines son lugares que todavía no conocen: díganle al DM hacia dónde van.
        </p>
      )}
    </section>
  );
}

const ANCHO_CARTEL = 176;

/** El cartelito de un banderín, sin salirse del mapa. `x`, `y`: el banderín, en píxeles de la ventana. */
function Cartel({ texto, x, y, ancho }: { texto: string; x: number; y: number; ancho: number }) {
  const medio = ANCHO_CARTEL / 2 + 6;
  const abajo = y < 90;
  return (
    <span
      aria-hidden
      style={{
        width: ANCHO_CARTEL,
        left: Math.max(medio, Math.min(ancho - medio, x)),
        top: y + (abajo ? 20 : -20),
      }}
      className={`pointer-events-none absolute z-30 -translate-x-1/2 rounded-lg border border-cuero bg-papel px-3 py-2 text-center text-sm leading-snug shadow-lg ${
        abajo ? "" : "-translate-y-full"
      }`}
    >
      <b className="block">{texto}</b>
      Díganle al DM si quieren ir.
    </span>
  );
}

/** Una baldosa suelta de la hoja, sobre pasto. */
function Baldosa({ i }: { i: number }) {
  const { hoja, columnas, filas } = MAP_ASSETS;
  return (
    <span
      aria-hidden
      style={{
        backgroundImage: `url(${hoja})`,
        backgroundSize: `${columnas * 100}% ${filas * 100}%`,
        backgroundPosition: `${((i % columnas) / (columnas - 1)) * 100}% ${(Math.floor(i / columnas) / (filas - 1)) * 100}%`,
      }}
      className="size-6 shrink-0 rounded bg-[#83c464] [image-rendering:pixelated]"
    />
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
