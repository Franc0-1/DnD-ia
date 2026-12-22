"use client";

import { Camera, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { Hoja } from "@/modulos/personajes";
import { Retrato } from "../mesa/retrato";
import { cambiarFotoAccion } from "./acciones";
import { encuadrar } from "./encuadre";

const LADO = 256; // el recuadro en pantalla
const SALIDA = 512; // lo que se guarda

/** El retrato grande de la ficha, con su botón para poner, cambiar o sacar la foto. */
export function FotoPersonaje({ hoja: h, sala }: { hoja: Hoja; sala: string }) {
  const router = useRouter();
  const archivo = useRef<HTMLInputElement>(null);
  const ventana = useRef<HTMLDialogElement>(null);
  const [foto, setFoto] = useState<ImageBitmap | null>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);
  // Dónde estaba el dedo: en iPhone, movementX no anda con el dedo.
  const dedo = useRef({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [centro, setCentro] = useState({ x: 0.5, y: 0.5 });
  const [error, setError] = useState<string | null>(null);
  const [guardando, startTransition] = useTransition();

  // La foto nunca sale del navegador así como está: se manda solo el recorte, en JPEG y sin sus datos ocultos.
  useEffect(() => {
    const ctx = lienzo.current?.getContext("2d");
    if (!ctx || !foto) return;
    const e = encuadrar({ ancho: foto.width, alto: foto.height }, SALIDA, zoom, centro);
    // Una imagen con partes transparentes quedaría negra en JPEG.
    ctx.fillStyle = "#f3e9d2";
    ctx.fillRect(0, 0, SALIDA, SALIDA);
    ctx.drawImage(foto, e.izquierda, e.arriba, e.ancho, e.alto);
  }, [foto, zoom, centro]);

  async function elegir(f: File | undefined) {
    if (archivo.current) archivo.current.value = ""; // para poder elegir la misma otra vez
    if (!f) return;
    const imagen = await createImageBitmap(f).catch(() => null);
    if (!imagen) {
      setFoto(null);
      return setError("No pudimos abrir esa imagen. Probá con una foto en JPG o PNG.");
    }
    setError(null);
    setZoom(1);
    // En una foto vertical, la cara suele estar en el tercio de arriba.
    setCentro({ x: 0.5, y: imagen.height > imagen.width ? 0.35 : 0.5 });
    setFoto(imagen);
  }

  function correr(dx: number, dy: number) {
    if (!foto) return;
    setCentro((c) => {
      const e = encuadrar({ ancho: foto.width, alto: foto.height }, LADO, zoom, c);
      return encuadrar({ ancho: foto.width, alto: foto.height }, LADO, zoom, {
        x: e.centro.x - dx / e.ancho,
        y: e.centro.y - dy / e.alto,
      }).centro;
    });
  }

  function guardar(blob: Blob | null) {
    startTransition(async () => {
      const datos = new FormData();
      if (blob) datos.set("foto", blob);
      const r = await cambiarFotoAccion(sala, datos).catch(() => ({
        ok: false as const,
        error: "No hay conexión: la foto no se guardó. Probá de nuevo en un rato.",
      }));
      if (!r.ok) return setError(r.error);
      setError(null);
      setFoto(null);
      ventana.current?.close();
      router.refresh();
    });
  }

  const boton =
    "flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 font-bold disabled:cursor-wait disabled:opacity-60";
  return (
    <>
      <button
        type="button"
        onClick={() => ventana.current?.showModal()}
        aria-label={h.foto ? "Cambiar la foto de tu personaje" : "Ponerle una foto a tu personaje"}
        className="group relative shrink-0 cursor-pointer rounded-2xl"
      >
        <Retrato
          clase={h.clase}
          foto={h.foto}
          tamanio="block size-28 sm:size-40"
          forma="rounded-2xl ring-4 ring-dorado/70"
        />
        <span
          aria-hidden
          className="absolute -right-2 -bottom-2 grid size-11 place-items-center rounded-full border-2 border-dorado bg-lacre text-sobre-lacre shadow-md transition-transform group-hover:scale-110"
        >
          <Camera className="size-5" />
        </span>
      </button>
      <dialog
        ref={ventana}
        aria-label="La foto de tu personaje"
        onClose={() => {
          setFoto(null);
          setError(null);
        }}
        className="m-auto w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-linea bg-papel p-4 text-tinta shadow-xl backdrop:bg-tinta/50"
      >
        <div className="flex flex-col items-center gap-3">
          <h2 className="font-titulo text-2xl font-bold">La foto de {h.nombre}</h2>
          {foto ? (
            <>
              <canvas
                ref={lienzo}
                width={SALIDA}
                height={SALIDA}
                tabIndex={0}
                role="img"
                aria-label="Así va a quedar. Con las flechas la corrés."
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  dedo.current = { x: e.clientX, y: e.clientY };
                }}
                onPointerMove={(e) => {
                  if (!e.buttons) return;
                  correr(e.clientX - dedo.current.x, e.clientY - dedo.current.y);
                  dedo.current = { x: e.clientX, y: e.clientY };
                }}
                onKeyDown={(e) => {
                  const paso = {
                    ArrowLeft: [8, 0],
                    ArrowRight: [-8, 0],
                    ArrowUp: [0, 8],
                    ArrowDown: [0, -8],
                  }[e.key];
                  if (!paso) return;
                  e.preventDefault();
                  correr(paso[0]!, paso[1]!);
                }}
                className="size-64 cursor-move touch-none rounded-2xl border border-linea"
              />
              <p className="text-sm text-tinta-suave">Arrastrala para acomodarla.</p>
              <label className="flex w-full items-center gap-3 text-sm">
                Acercar
                <input
                  type="range"
                  min={1}
                  max={4}
                  step={0.05}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="h-11 flex-1 accent-lacre"
                />
              </label>
              <button
                type="button"
                disabled={guardando}
                onClick={() => lienzo.current?.toBlob(guardar, "image/jpeg", 0.85)}
                className={`${boton} w-full bg-lacre text-sobre-lacre`}
              >
                {guardando ? "Guardando…" : "Usar esta foto"}
              </button>
            </>
          ) : (
            <>
              <Retrato clase={h.clase} foto={h.foto} tamanio="size-40" forma="rounded-2xl" />
              <p className="text-center text-sm text-tinta-suave">
                La ven solo los de tu sala: en la mesa, en el combate y en el grupo.
              </p>
            </>
          )}
          {error && (
            <p role="alert" className="text-center text-sm text-enemigo">
              {error}
            </p>
          )}
          <input
            ref={archivo}
            type="file"
            accept="image/*"
            aria-label="Elegir una foto"
            className="hidden"
            onChange={(e) => elegir(e.target.files?.[0])}
          />
          <button
            type="button"
            disabled={guardando}
            onClick={() => archivo.current?.click()}
            className={`${boton} w-full ${foto ? "border border-linea bg-papel-2" : "bg-lacre text-sobre-lacre"}`}
          >
            <Camera aria-hidden className="size-5" /> {foto || h.foto ? "Elegir otra" : "Elegir una foto"}
          </button>
          {h.foto && !foto && (
            <button
              type="button"
              disabled={guardando}
              onClick={() => guardar(null)}
              className={`${boton} w-full border border-linea bg-papel-2`}
            >
              <Trash2 aria-hidden className="size-5" /> Sacar la foto
            </button>
          )}
          <button
            type="button"
            onClick={() => ventana.current?.close()}
            className="min-h-11 cursor-pointer px-4 text-sm underline"
          >
            Cerrar
          </button>
        </div>
      </dialog>
    </>
  );
}
