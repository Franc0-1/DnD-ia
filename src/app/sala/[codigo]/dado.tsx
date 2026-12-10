"use client";

import { useEffect, useState } from "react";

const DURACION_MS = 900;

const quieto = () =>
  typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Un d20 que rueda y cae en `valor`: el número ya lo tiró el servidor, esto solo lo muestra.
 * Con "reducir movimiento" aparece quieto con su número.
 */
export function D20({
  valor,
  exito = null,
  tamanio = "size-20",
}: {
  valor: number;
  exito?: boolean | null;
  tamanio?: string;
}) {
  const [rodando, setRodando] = useState(() => !quieto());
  const [cara, setCara] = useState(valor);

  useEffect(() => {
    if (!rodando) return;
    const caras = setInterval(() => setCara(1 + Math.floor(Math.random() * 20)), 70);
    const fin = setTimeout(() => {
      clearInterval(caras);
      setCara(valor);
      setRodando(false);
    }, DURACION_MS);
    return () => {
      clearInterval(caras);
      clearTimeout(fin);
    };
  }, [rodando, valor]);

  const numero = rodando ? cara : valor;
  // El número siempre claro; el fondo cuenta cómo salió: oro el 20, verde si le salió, rojo si no (o un 1).
  const fondo = rodando
    ? "fill-cuero"
    : valor === 20
      ? "fill-oro"
      : exito === true
        ? "fill-vida"
        : exito === false || valor === 1
          ? "fill-lacre"
          : "fill-cuero";

  return (
    <svg
      viewBox="0 0 100 100"
      role="img"
      aria-label={rodando ? "Rodando el d20" : `d20: ${valor}`}
      className={`${tamanio} shrink-0 drop-shadow-md ${rodando ? "motion-safe:animate-rodar" : ""}`}
    >
      {/* Un icosaedro de frente: el hexágono de afuera, la cara del medio y las aristas que las unen. */}
      <polygon
        points="50,2 93,27 93,73 50,98 7,73 7,27"
        className={`${fondo} stroke-tinta`}
        strokeWidth="2"
      />
      <polygon points="50,22 78,68 22,68" className="fill-white/10 stroke-sobre-lacre/50" strokeWidth="1.5" />
      <path
        d="M50,22 L50,2 M50,22 L93,27 M50,22 L7,27 M78,68 L93,27 M78,68 L93,73 M78,68 L50,98 M22,68 L7,27 M22,68 L7,73 M22,68 L50,98"
        className="stroke-sobre-lacre/40"
        strokeWidth="1.5"
      />
      <text
        x="50"
        y="56"
        textAnchor="middle"
        dominantBaseline="middle"
        className="fill-sobre-lacre font-titulo font-bold"
        fontSize={numero >= 10 ? 22 : 26}
      >
        {numero}
      </text>
    </svg>
  );
}
