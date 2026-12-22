"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

const CLAVE = "aviso-turno";
const CAMBIO = "aviso-turno-cambio";
const escuchar = (f: () => void) => {
  window.addEventListener(CAMBIO, f);
  return () => window.removeEventListener(CAMBIO, f);
};

let audio: AudioContext | null = null;
/** El navegador solo deja sonar después de que toques algo: se prepara con el primer toque. */
function preparar() {
  audio ??= new AudioContext();
  void audio.resume();
}

/** Dos notas cortas, como una campanita. */
function sonar() {
  if (!audio || audio.state !== "running") return;
  for (const [i, tono] of [660, 880].entries()) {
    const desde = audio.currentTime + i * 0.18;
    const nota = audio.createOscillator();
    const volumen = audio.createGain();
    nota.frequency.value = tono;
    volumen.gain.setValueAtTime(0.25, desde);
    volumen.gain.exponentialRampToValueAtTime(0.001, desde + 0.35);
    nota.connect(volumen).connect(audio.destination);
    nota.start(desde);
    nota.stop(desde + 0.35);
  }
}

function avisar() {
  sonar();
  navigator.vibrate?.([180, 80, 180]);
}

/**
 * Suena y vibra cuando empieza tu turno o el DM te pide una tirada; con la página atrás, además lo dice en el título.
 * `turno`: la ronda si es tu turno, null si no. `tirar`: tenés una tirada por hacer.
 */
export function AvisoDeTurno({ turno, tirar }: { turno: number | null; tirar: boolean }) {
  const activo = useSyncExternalStore(
    escuchar,
    () => localStorage.getItem(CLAVE) !== "no",
    () => true,
  );
  const antes = useRef({ turno, tirar });

  useEffect(() => {
    window.addEventListener("pointerdown", preparar);
    window.addEventListener("keydown", preparar);
    return () => {
      window.removeEventListener("pointerdown", preparar);
      window.removeEventListener("keydown", preparar);
    };
  }, []);

  useEffect(() => {
    const a = antes.current;
    antes.current = { turno, tirar };
    const teToca = (turno !== null && turno !== a.turno) || (tirar && !a.tirar);
    if (!teToca || !activo) return;
    avisar();
    if (!document.hidden) return;
    const titulo = document.title;
    document.title = tirar ? "¡Tirá los dados!" : "¡Te toca!";
    document.addEventListener("visibilitychange", () => (document.title = titulo), { once: true });
  }, [turno, tirar, activo]);

  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-linea bg-papel px-3 py-2 text-sm">
      <input
        type="checkbox"
        checked={activo}
        onChange={(e) => {
          localStorage.setItem(CLAVE, e.target.checked ? "si" : "no");
          window.dispatchEvent(new Event(CAMBIO));
          if (e.target.checked) avisar(); // de muestra
        }}
        className="size-5 accent-lacre"
      />
      <span>
        <span className="font-bold">Avisarme cuando me toca</span>
        <span className="block text-tinta-suave">Suena y, en el celu, vibra.</span>
      </span>
    </label>
  );
}
