"use client";

import { useEffect, useState } from "react";

/** Lo que dura la tirada (igual que `--animate-lanzar` en globals.css): después aparece el resultado. */
const DURACION_MS = 1200;

const quieto = () =>
  typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** La silueta de cada dado, en un cuadro de 100×100, y dónde va su número. */
const FORMA: Record<number, { puntos: string; interior: string; y: number }> = {
  4: { puntos: "50,6 95,88 5,88", interior: "50,30 77,80 23,80", y: 66 },
  6: { puntos: "10,10 90,10 90,90 10,90", interior: "22,22 78,22 78,78 22,78", y: 52 },
  8: { puntos: "50,3 95,50 50,97 5,50", interior: "50,20 78,50 50,80 22,50", y: 52 },
  10: { puntos: "50,3 92,42 50,97 8,42", interior: "50,22 74,44 50,80 26,44", y: 50 },
  100: { puntos: "50,3 92,42 50,97 8,42", interior: "50,22 74,44 50,80 26,44", y: 50 },
  12: { puntos: "50,4 95,37 78,93 22,93 5,37", interior: "50,22 78,42 67,78 33,78 22,42", y: 56 },
  20: { puntos: "50,2 93,27 93,73 50,98 7,73 7,27", interior: "50,22 78,68 22,68", y: 56 },
};

/** Un dado quieto, sin tirar, para tocar: su forma y «d20» en la cara. */
export function DadoQuieto({ caras, className = "" }: { caras: number; className?: string }) {
  const forma = FORMA[caras] ?? FORMA[20]!;
  return (
    <svg viewBox="0 0 100 100" aria-hidden className={`drop-shadow-md ${className}`}>
      <polygon
        points={forma.puntos}
        className="fill-lacre stroke-tinta"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <polygon
        points={forma.interior}
        className="fill-white/10 stroke-sobre-lacre/45"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {caras === 20 && <Aristas />}
      <text
        x="50"
        y={forma.y}
        textAnchor="middle"
        dominantBaseline="middle"
        className="fill-sobre-lacre font-titulo font-bold"
        fontSize={caras >= 10 ? 20 : 24}
      >
        d{caras}
      </text>
    </svg>
  );
}

/** Las aristas del icosaedro, de la cara del medio al hexágono de afuera. */
const Aristas = () => (
  <path
    d="M50,22 L50,2 M50,22 L93,27 M50,22 L7,27 M78,68 L93,27 M78,68 L93,73 M78,68 L50,98 M22,68 L7,27 M22,68 L7,73 M22,68 L50,98"
    className="stroke-sobre-lacre/40"
    strokeWidth="1.5"
  />
);

/**
 * Un dado que se tira sobre la mesa: entra de costado, rebota dos veces con su sombra, los números giran cada vez
 * más lento y cae en `valor` (que ya tiró el servidor: esto solo lo muestra). Al caer: un 20 natural brilla en
 * oro, un 1 tiembla, y `exito` marca el borde en verde o rojo. Con «reducir movimiento» aparece quieto.
 */
export function Dado({
  caras = 20,
  valor,
  exito = null,
  tamanio = "size-20",
}: {
  caras?: number;
  valor: number;
  exito?: boolean | null;
  tamanio?: string;
}) {
  const [rodando, setRodando] = useState(() => !quieto());
  const [cara, setCara] = useState(valor);

  useEffect(() => {
    if (!rodando) return;
    // Los números cambian rápido al principio y frenan, como un dado que pierde fuerza.
    const inicio = performance.now();
    let reloj: ReturnType<typeof setTimeout>;
    const girar = () => {
      const pasado = performance.now() - inicio;
      if (pasado >= DURACION_MS) {
        setRodando(false);
        return;
      }
      setCara(1 + Math.floor(Math.random() * caras));
      reloj = setTimeout(girar, 45 + 160 * (pasado / DURACION_MS) ** 2);
    };
    girar();
    return () => clearTimeout(reloj);
  }, [rodando, caras]);

  const forma = FORMA[caras] ?? FORMA[20]!;
  const numero = rodando ? cara : valor;
  const critico = !rodando && valor === caras && caras === 20;
  const pifia = !rodando && valor === 1 && caras === 20;
  // El fondo cuenta cómo salió: dorado (con el número oscuro) el máximo, verde si le salió, rojo si no (o un 1).
  const fondo = rodando
    ? "fill-cuero"
    : valor === caras
      ? "fill-dorado"
      : exito === true
        ? "fill-vida"
        : exito === false || pifia
          ? "fill-lacre"
          : "fill-cuero";
  const anillo = critico
    ? "border-dorado"
    : exito === true
      ? "border-vida"
      : exito === false || pifia
        ? "border-lacre"
        : null;

  return (
    <span
      role="img"
      aria-label={rodando ? `Rodando el d${caras}` : `d${caras}: ${valor}`}
      className={`relative inline-grid shrink-0 place-items-center ${tamanio}`}
    >
      {/* La sombra en la mesa: se achica cuando el dado salta y se marca cuando toca. */}
      <span
        aria-hidden
        className={`absolute -bottom-[6%] left-[15%] h-[12%] w-[70%] rounded-[50%] bg-tinta/30 blur-[2px] ${
          rodando ? "motion-safe:animate-sombra-dado" : ""
        }`}
      />
      {/* Al caer: un aro que se abre (dorado en el 20 natural) y, en el 20, un segundo destello. */}
      {!rodando && anillo && (
        <span
          aria-hidden
          className={`absolute inset-0 rounded-full border-4 ${anillo} motion-safe:animate-destello motion-reduce:hidden`}
        />
      )}
      {critico && (
        <span
          aria-hidden
          className="absolute -inset-2 rounded-full bg-dorado/40 blur-md motion-safe:animate-destello motion-reduce:hidden"
        />
      )}
      <svg
        viewBox="0 0 100 100"
        aria-hidden
        className={`relative size-full drop-shadow-md ${
          rodando ? "motion-safe:animate-lanzar" : pifia ? "motion-safe:animate-temblor" : ""
        }`}
      >
        <polygon
          points={forma.puntos}
          className={`${fondo} stroke-tinta transition-colors`}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <polygon
          points={forma.interior}
          className="fill-white/10 stroke-sobre-lacre/45"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        {caras === 20 && <Aristas />}
        <text
          // Cambia de key al caer: el número final «salta» al aparecer.
          key={rodando ? "rodando" : "quieto"}
          x="50"
          y={forma.y}
          textAnchor="middle"
          dominantBaseline="middle"
          className={`${!rodando && valor === caras ? "fill-tinta" : "fill-sobre-lacre"} font-titulo font-bold [transform-box:fill-box] [transform-origin:center] ${
            rodando ? "" : "motion-safe:animate-asomar"
          }`}
          fontSize={caras === 4 ? (numero >= 10 ? 18 : 22) : numero >= 10 ? 24 : 28}
        >
          {numero}
        </text>
      </svg>
    </span>
  );
}
