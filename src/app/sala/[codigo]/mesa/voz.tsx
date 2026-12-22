"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { AudioLines, Mic, Volume2 } from "lucide-react";
import type { Mesa } from "@/modulos/dm";
import { callar, decir, hayVoz, leer, unirDictado } from "../voz";

// ——— Botón Hablar: voz a texto con el reconocimiento del navegador (Chrome y Edge; gratis) ———

interface Reconocedor {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  /** Chrome y Edge nuevos: reconocer en el aparato, sin el servicio de Google. */
  processLocally?: boolean;
}
type OpcionesLocal = { langs: string[]; processLocally: true };
type ConstructorReconocedor = (new () => Reconocedor) & {
  available?: (o: OpcionesLocal) => Promise<"available" | "downloadable" | "downloading" | "unavailable">;
  install?: (o: OpcionesLocal) => Promise<boolean>;
};

const reconocedor = (): ConstructorReconocedor | undefined =>
  typeof window === "undefined"
    ? undefined
    : ((window as unknown as Record<string, ConstructorReconocedor | undefined>).SpeechRecognition ??
      (window as unknown as Record<string, ConstructorReconocedor | undefined>).webkitSpeechRecognition);

const nada = () => () => {};
const MANTENER_MS = 400; // apretar más que esto es "mantener"; menos, "tocar para empezar y terminar"
const CIERRE_MS = 2500; // si al soltar el navegador no avisa que terminó (pasa en el celu), se cierra igual
const MAXIMO_MS = 60_000; // nadie dicta más de un minuto: si quedó escuchando, se corta solo

const ERRORES: Record<string, string> = {
  "not-allowed":
    "El navegador no dejó usar el micrófono. Permitilo en el candado de la barra de direcciones.",
  "service-not-allowed":
    "El navegador no dejó usar el micrófono. Permitilo en el candado de la barra de direcciones.",
  "no-speech": "No te escuché. Probá de nuevo, más cerca del micrófono.",
  "audio-capture": "No encuentro un micrófono conectado.",
  network: "El reconocimiento de voz necesita internet. Probá de nuevo en un rato.",
};
// Con internet y aun así "network": no se llegó al servicio de dictado de Google (un antivirus, una VPN, una
// extensión o la red del lugar lo bloquean; o es un navegador sin ese servicio, como el de una app de escritorio).
const SIN_SERVICIO =
  "El dictado no pudo conectarse con el servicio de voz del navegador. Suele pasar con un antivirus, una VPN, una extensión o la red del lugar. Probá en Edge o desde otra red; mientras, escribí lo que hace tu personaje.";
/** Dónde se guarda el idioma del dictado en el aparato, una vez bajado: se usa siempre después. */
const CLAVE_LOCAL = "dictado-local";
const IDIOMAS_LOCAL = ["es-AR", "es-419", "es-US", "es-ES", "es-MX"];

/** El primer español que se puede usar (o bajar) para dictar en el aparato; null si este navegador no puede. */
async function dictadoLocal(R: ConstructorReconocedor) {
  if (!R.available) return null;
  for (const lang of IDIOMAS_LOCAL) {
    const estado = await R.available({ langs: [lang], processLocally: true }).catch(() => "unavailable");
    if (estado !== "unavailable") return { lang, listo: estado === "available" };
  }
  return null;
}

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
  const cerrar = useRef<(() => void) | null>(null); // termina a mano si el navegador no avisa
  // Si el servicio de Google falla, se ofrece bajar el español para dictar en el aparato.
  const [paraBajar, setParaBajar] = useState<string | null>(null);
  const [bajando, setBajando] = useState(false);

  useEffect(() => () => activo.current?.abort(), []);

  if (!soportado)
    return (
      <p className="text-sm text-tinta-suave">
        Para hablar con la voz, abrí la mesa en Chrome o en Edge. Mientras, escribí en el cuadro.
      </p>
    );

  function empezar() {
    const R = reconocedor()!;
    const r = new R();
    const local = localStorage.getItem(CLAVE_LOCAL);
    r.lang = local ?? "es-AR";
    if (local) r.processLocally = true;
    r.continuous = true;
    r.interimResults = true;
    let dicho = "";
    let cerrado = false;
    let espera: ReturnType<typeof setTimeout> | undefined;
    const fin = () => {
      if (cerrado) return;
      cerrado = true;
      clearTimeout(tope);
      clearTimeout(espera);
      activo.current = null;
      cerrar.current = null;
      setEscuchando(false);
      if (dicho) alTerminar(dicho);
    };
    r.onresult = (e) => {
      dicho = unirDictado(Array.from(e.results, (x) => x[0].transcript));
      alOir(dicho);
    };
    r.onerror = (e) => {
      if (local && (e.error === "language-not-supported" || e.error === "service-not-allowed")) {
        // Lo bajado ya no sirve (se borró o cambió el navegador): se vuelve al servicio de Google.
        localStorage.removeItem(CLAVE_LOCAL);
        return setError("El dictado en el aparato dejó de andar. Tocá Hablar de nuevo.");
      }
      if (e.error !== "network" || !navigator.onLine) return setError(ERRORES[e.error] ?? null);
      setError(SIN_SERVICIO);
      void dictadoLocal(R).then((d) => {
        if (!d) return;
        if (d.listo) {
          localStorage.setItem(CLAVE_LOCAL, d.lang);
          setError("Pasé al dictado en el aparato, que no depende de ese servicio. Tocá Hablar de nuevo.");
        } else setParaBajar(d.lang);
      });
    };
    r.onend = fin;
    // Al soltar: se pide terminar y, si en un rato el navegador no avisa, se corta y se manda lo que haya.
    cerrar.current = () => {
      clearTimeout(espera);
      espera = setTimeout(() => {
        r.abort();
        fin();
      }, CIERRE_MS);
      r.stop();
    };
    callar(); // que el micrófono no escuche al DM
    setError(null);
    try {
      r.start();
    } catch {
      return setError("No se pudo prender el micrófono. Tocá Hablar de nuevo.");
    }
    const tope = setTimeout(() => cerrar.current?.(), MAXIMO_MS);
    activo.current = r;
    desde.current = Date.now();
    setEscuchando(true);
  }

  const terminar = () => cerrar.current?.();

  async function bajar(lang: string) {
    setBajando(true);
    const ok = await reconocedor()!
      .install?.({ langs: [lang], processLocally: true })
      .catch(() => false);
    setBajando(false);
    setParaBajar(null);
    if (ok) localStorage.setItem(CLAVE_LOCAL, lang);
    setError(ok ? "Listo: ya podés dictar sin depender de ese servicio. Tocá Hablar." : SIN_SERVICIO);
  }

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
        // En el celu el sistema a veces se queda con el dedo (un aviso, el permiso del micrófono): cuenta como soltar.
        onPointerCancel={() => escuchando && Date.now() - desde.current > MANTENER_MS && terminar()}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          if (escuchando) terminar();
          else empezar();
        }}
        onContextMenu={(e) => e.preventDefault()}
        className={`relative flex min-h-18 w-full max-xl:min-h-12 max-xl:text-lg bajo:min-h-12 bajo:text-lg cursor-pointer touch-none items-center justify-center gap-2 rounded-xl border border-black/20 px-5 text-xl font-bold text-sobre-lacre shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_2px_6px_rgba(43,29,18,0.3)] select-none disabled:cursor-wait disabled:opacity-60 ${
          escuchando
            ? "animate-pulse bg-tinta"
            : "bg-[linear-gradient(180deg,#a32a24,#7a1818)] hover:bg-[linear-gradient(180deg,#b0302a,#851b1b)]"
        }`}
      >
        <Mic aria-hidden className="size-6 shrink-0" />
        {escuchando ? "Te escucho… soltá (o tocá) para mandar" : "Hablar"}
        {!escuchando && <AudioLines aria-hidden className="absolute right-5 size-6 opacity-60" />}
      </button>
      <p className="text-center text-xs text-tinta-suave bajo:hidden">
        Mantené apretado, o tocá una vez para empezar y otra para terminar
      </p>
      {error && (
        <p role="alert" className="text-sm text-enemigo">
          {error}
        </p>
      )}
      {paraBajar && (
        <button
          type="button"
          disabled={bajando}
          onClick={() => bajar(paraBajar)}
          className="min-h-11 cursor-pointer rounded-xl border-2 border-lacre px-3 text-sm font-bold text-lacre hover:bg-lacre hover:text-sobre-lacre disabled:cursor-wait disabled:opacity-60"
        >
          {bajando
            ? "Bajando el español…"
            : "Bajar el dictado en español (una vez, sin depender de internet)"}
        </button>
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
        decir(ultimo.id, ultimo.contenido);
      }
      return;
    }
    const nuevos = delDm.filter((m) => !vistos.current!.has(m.id));
    for (const m of mensajes) vistos.current.add(m.id);
    if (!suena) return;
    for (const m of nuevos) {
      if (m.contenido.startsWith("Anteriormente en")) localStorage.setItem(`oido:${m.id}`, "1");
      decir(m.id, m.contenido);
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
export function Escuchar({ id, texto }: { id: string; texto: string }) {
  const puede = useSyncExternalStore(nada, hayVoz, () => false);
  if (!puede) return null;
  return (
    <button
      type="button"
      onClick={() => decir(id, texto, { cortar: true })}
      className="mt-2 inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-linea bg-papel/70 px-3 text-sm text-tinta-suave transition-colors hover:border-cuero hover:text-lacre"
    >
      <Volume2 aria-hidden className="size-4" /> Escuchar narración
    </button>
  );
}
