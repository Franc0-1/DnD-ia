/** Las cuatro esquinas de un marco de pergamino, dibujadas a pluma. El padre tiene que ser `relative`. */
export function Esquinas() {
  const esquina = (giro: number, lugar: string) => (
    <svg
      key={giro}
      aria-hidden
      viewBox="0 0 24 24"
      style={{ rotate: `${giro}deg` }}
      className={`pointer-events-none absolute size-5 text-cuero/45 ${lugar}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    >
      <path d="M3 21V9a6 6 0 0 1 6-6h12" />
      <path d="M7 21v-9a5 5 0 0 1 5-5h9" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  );
  return (
    <>
      {esquina(0, "top-1 left-1")}
      {esquina(90, "top-1 right-1")}
      {esquina(180, "right-1 bottom-1")}
      {esquina(270, "bottom-1 left-1")}
    </>
  );
}

/** El color de una barra de PV según cuánta vida queda: verde, ámbar desde la mitad, rojo desde un cuarto. */
export function colorVida(pv: number, max: number) {
  const parte = max > 0 ? pv / max : 0;
  return parte > 0.5 ? "bg-vida" : parte > 0.25 ? "bg-oro" : "bg-enemigo";
}

/** «Tiré Atletismo: 17 contra 15 (…) · éxito»: el texto, y el resultado aparte para mostrarlo como etiqueta. */
export function partirResultado(texto: string): {
  texto: string;
  resultado: "éxito" | "fallo" | null;
  resto: string;
} {
  const r = /^(Tiré .*?) · (éxito|fallo)(.*)$/su.exec(texto);
  return r
    ? { texto: r[1]!, resultado: r[2] as "éxito" | "fallo", resto: r[3]! }
    : { texto, resultado: null, resto: "" };
}

/** «Nera tiró Atletismo: 17 contra 15 (dado 12, +5) · éxito»: qué se tiró, el total y la cuenta. null si no es así. */
export function partirTirada(texto: string) {
  const r = /^.*? tiró (.+?): (-?\d+)(?!\d)\s*(.*)$/su.exec(texto);
  return r && { que: r[1]!, total: Number(r[2]), cuenta: r[3]! };
}

/** La etiqueta del resultado de una tirada: verde si salió, roja si no. */
export function EtiquetaResultado({ resultado }: { resultado: "éxito" | "fallo" }) {
  return (
    <span
      className={`ml-1 inline-flex rounded-full px-2 py-px text-xs font-bold ${
        resultado === "éxito" ? "bg-vida/15 text-vida" : "bg-enemigo/10 text-enemigo"
      }`}
    >
      {resultado}
    </span>
  );
}
