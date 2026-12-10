"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { Mic } from "lucide-react";
import type { Mesa } from "@/modulos/dm";
import { callar, hayVoz, leer } from "../voz";

// ——— Botón Hablar: voz a texto con el reconocimiento del navegador (Chrome y Edge; gratis) ———

interface Reconocedor {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  onresult: ((e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type ConstructorReconocedor = new () => Reconocedor;

const reconocedor = (): ConstructorReconocedor | undefined =>
  typeof window === "undefined"
    ? undefined
    : ((window as unknown as Record<string, ConstructorReconocedor | undefined>).SpeechRecognition ??
      (window as unknown as Record<string, ConstructorReconocedor | undefined>).webkitSpeechRecognition);

const nada = () => () => {};
const MANTENER_MS = 400; // apretar más que esto es "mantener"; menos, "tocar para empezar y terminar"

const ERRORES: Record<string, string> = {
  "not-allowed":
    "El navegador no dejó usar el micrófono. Permitilo en el candado de la barra de direcciones.",
  "service-not-allowed":
    "El navegador no dejó usar el micrófono. Permitilo en el candado de la barra de direcciones.",
  "no-speech": "No te escuché. Probá de nuevo, más cerca del micrófono.",
  "audio-capture": "No encuentro un micrófono conectado.",
  network: "El reconocimiento de voz necesita internet. Probá de nuevo en un rato.",
};

/**
 * Mantené apretado para hablar (o tocá para empezar y tocá para terminar). Lo que va entendiendo aparece en el
 * cuadro (`alOir`); al terminar se manda (`alTerminar`, con todo lo dicho).
 */
export function BotonHablar({
  alOir,
  alTerminar,
  deshabilitado,
}: {
  alOir: (dicho: string) => void;
  alTerminar: (dicho: string) => void;
  deshabilitado: boolean;
}) {
  const soportado = useSyncExternalStore(
    nada,
    () => !!reconocedor(),
    () => false,
  );
  const [escuchando, setEscuchando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activo = useRef<Reconocedor | null>(null);
  const desde = useRef(0);

  useEffect(() => () => activo.current?.stop(), []);

  if (!soportado)
    return (
      <p className="text-sm text-tinta-suave">
        Para hablar con la voz, abrí la mesa en Chrome o en Edge. Mientras, escribí en el cuadro.
      </p>
    );

  function empezar() {
    const R = reconocedor()!;
    const r = new R();
    r.lang = "es-AR";
    r.continuous = true;
    r.interimResults = true;
    let dicho = "";
    r.onresult = (e) => {
      dicho = Array.from(e.results, (x) => x[0].transcript)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      alOir(dicho);
    };
    r.onerror = (e) => setError(ERRORES[e.error] ?? null);
    r.onend = () => {
      activo.current = null;
      setEscuchando(false);
      if (dicho) alTerminar(dicho);
    };
    callar(); // que el micrófono no escuche al DM
    setError(null);
    r.start();
    activo.current = r;
    desde.current = Date.now();
    setEscuchando(true);
  }

  const terminar = () => activo.current?.stop();

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={deshabilitado}
        aria-pressed={escuchando}
        onPointerDown={(e) => {
          e.preventDefault();
          if (escuchando) terminar();
          else empezar();
        }}
        onPointerUp={() => escuchando && Date.now() - desde.current > MANTENER_MS && terminar()}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          if (escuchando) terminar();
          else empezar();
        }}
        onContextMenu={(e) => e.preventDefault()}
        className={`min-h-18 w-full cursor-pointer touch-none rounded-xl px-5 text-xl font-bold select-none disabled:cursor-wait disabled:opacity-60 ${
          escuchando ? "animate-pulse bg-tinta text-sobre-lacre" : "bg-lacre text-sobre-lacre"
        }`}
      >
        <Mic aria-hidden className="mr-2 inline size-6 align-[-0.2em]" />
        {escuchando ? "Te escucho… soltá (o tocá) para mandar" : "Hablar"}
      </button>
      <p className="text-sm text-tinta-suave">
        Mantené apretado mientras hablás, o tocá para empezar y tocá de nuevo para terminar. Lo que dijiste
        aparece en el cuadro y se manda solo.
      </p>
      {error && (
        <p role="alert" className="text-enemigo">
          {error}
        </p>
      )}
    </div>
  );
}

// ——— Voz del DM ———

type Modo = "apagada" | "pantalla" | "parlante";

const avisar = () => window.dispatchEvent(new Event("voz-dm"));
const escucharCambios = (cb: () => void) => {
  window.addEventListener("voz-dm", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("voz-dm", cb);
    window.removeEventListener("storage", cb);
  };
};

/**
 * Cómo suena el DM en esta pantalla: apagado, en esta pantalla, o como parlante de la mesa (para cuando están todos
 * juntos: suena solo esta y las demás se callan). Lee cada narración nueva del DM con una voz por PNJ.
 */
export function VozDelDm({
  campaniaId,
  mensajes,
  canal,
  pantalla,
  presencia,
}: {
  campaniaId: string;
  mensajes: Mesa["mensajes"];
  /** El canal de la sala, ya conectado (null mientras no): por su presencia se anuncia el parlante. */
  canal: RealtimeChannel | null;
  /** La clave de presencia de esta pantalla en el canal. */
  pantalla: string;
  presencia: Record<string, { parlante?: number }[]>;
}) {
  const clave = `voz-dm:${campaniaId}`;
  const modo = useSyncExternalStore(
    escucharCambios,
    () => (localStorage.getItem(clave) as Modo | null) ?? "apagada",
    () => "apagada" as Modo,
  );
  const puede = useSyncExternalStore(nada, hayVoz, () => false);
  const desde = useRef(0); // desde cuándo es el parlante: lo conserva al reconectar
  // Otra pantalla es el parlante (si esta también, gana la que lo es desde antes).
  const yo = presencia[pantalla]?.[0]?.parlante;
  const otraParlante = Object.entries(presencia).some(
    ([k, metas]) => k !== pantalla && metas.some((m) => m.parlante && (!yo || m.parlante < yo)),
  );

  function cambiar(m: Modo) {
    localStorage.setItem(clave, m);
    avisar();
    if (m === "apagada") callar();
    else leer("La voz del DM suena en esta pantalla.", { cortar: true }); // también "desbloquea" el audio
  }

  // Anuncia (o deja de anunciar) que esta pantalla es el parlante.
  const esParlante = modo === "parlante";
  useEffect(() => {
    if (!esParlante) desde.current = 0;
    else desde.current ||= Date.now();
    if (canal) void (esParlante ? canal.track({ parlante: desde.current }) : canal.untrack());
  }, [canal, esParlante]);

  const suena = puede && modo !== "apagada" && !otraParlante;

  // Lee lo nuevo del DM. Lo que ya estaba al abrir no, salvo un «Anteriormente en…» que esta pantalla no oyó.
  const vistos = useRef<Set<string> | null>(null);
  useEffect(() => {
    const delDm = mensajes.filter((m) => m.autor === "dm" && !(esParlante && m.secreto));
    if (!vistos.current) {
      vistos.current = new Set(mensajes.map((m) => m.id));
      const ultimo = delDm.at(-1);
      if (
        suena &&
        ultimo?.contenido.startsWith("Anteriormente en") &&
        !localStorage.getItem(`oido:${ultimo.id}`)
      ) {
        localStorage.setItem(`oido:${ultimo.id}`, "1");
        leer(ultimo.contenido);
      }
      return;
    }
    const nuevos = delDm.filter((m) => !vistos.current!.has(m.id));
    for (const m of mensajes) vistos.current.add(m.id);
    if (!suena) return;
    for (const m of nuevos) {
      if (m.contenido.startsWith("Anteriormente en")) localStorage.setItem(`oido:${m.id}`, "1");
      leer(m.contenido);
    }
  }, [mensajes, suena, esParlante]);

  if (!puede) return null;
  return (
    <fieldset className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-linea bg-papel px-3 py-2 text-sm">
      <legend className="sr-only">Voz del DM</legend>
      <span className="font-bold">Voz del DM:</span>
      {(
        [
          ["apagada", "Apagada"],
          ["pantalla", "En esta pantalla"],
          ["parlante", "Parlante de la mesa"],
        ] as const
      ).map(([valor, texto]) => (
        <label key={valor} className="flex min-h-11 cursor-pointer items-center gap-2">
          <input
            type="radio"
            name="voz-dm"
            checked={modo === valor}
            onChange={() => cambiar(valor)}
            className="size-5 accent-lacre"
          />
          {texto}
        </label>
      ))}
      <p className="w-full text-tinta-suave">
        {otraParlante
          ? "Suena por otra pantalla de la mesa (la que es parlante): esta se queda callada."
          : modo === "parlante"
            ? "Solo suena esta pantalla: las demás se callan. Lo secreto de cada uno no se lee en voz alta."
            : "«Parlante de la mesa» es para cuando están todos juntos: suena una sola pantalla."}
      </p>
    </fieldset>
  );
}

/** Lee un mensaje del DM cuando el jugador lo pide. */
export function Escuchar({ texto }: { texto: string }) {
  const puede = useSyncExternalStore(nada, hayVoz, () => false);
  if (!puede) return null;
  return (
    <button
      type="button"
      onClick={() => leer(texto, { cortar: true })}
      className="min-h-11 cursor-pointer text-sm text-tinta-suave underline hover:text-lacre"
    >
      Escuchar
    </button>
  );
}
