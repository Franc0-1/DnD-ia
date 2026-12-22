import { Skull } from "lucide-react";

const COLUMNAS = 12; // de cada hoja de Kenney

/** El muñeco de cada clase en Tiny Dungeon (índice en su hoja). */
const MUNIECO: Record<string, number> = {
  barbaro: 88,
  bardo: 99,
  brujo: 98,
  clerigo: 100,
  druida: 87,
  explorador: 112,
  guerrero: 97,
  hechicero: 85,
  mago: 84,
  monje: 86,
  paladin: 96,
  picaro: 111,
};

const clave = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

/** El recorte del muñeco de una clase en la hoja de Tiny Dungeon, como fondo CSS. */
export function fondoMunieco(clase: string) {
  const m = MUNIECO[clave(clase)] ?? 85;
  return {
    backgroundImage: "url(/pixel/tiny-dungeon.png)",
    backgroundSize: `${COLUMNAS * 100}% 1100%`,
    backgroundPosition: `${((m % COLUMNAS) / (COLUMNAS - 1)) * 100}% ${(Math.floor(m / COLUMNAS) / 10) * 100}%`,
  };
}

/** El retrato redondo de un personaje (su foto o, si no tiene, el muñeco de su clase) o de un enemigo (una calavera). */
export function Retrato({
  clase,
  foto,
  enemigo = false,
  tamanio = "size-7",
  forma = "rounded-full",
}: {
  clase?: string | null;
  /** El id de su foto. */
  foto?: string | null;
  forma?: string;
  enemigo?: boolean;
  tamanio?: string;
}) {
  if (foto)
    return (
      // La sirve una ruta que pide sesión: next/image no manda las cookies.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/retrato/${foto}`}
        alt=""
        className={`${tamanio} ${forma} shrink-0 border border-tinta/30 bg-papel-2 object-cover`}
      />
    );
  if (enemigo || !clase)
    return (
      <span
        aria-hidden
        className={`${tamanio} grid shrink-0 place-items-center ${forma} border border-tinta/30 ${
          enemigo ? "bg-tinta text-sobre-lacre" : "bg-papel-2 text-tinta-suave"
        }`}
      >
        <Skull className="size-[60%]" />
      </span>
    );
  return (
    <span
      aria-hidden
      className={`${tamanio} relative shrink-0 overflow-hidden ${forma} border border-tinta/30 bg-[#c9b48a]`}
    >
      <span className="absolute inset-[14%] [image-rendering:pixelated]" style={fondoMunieco(clase)} />
    </span>
  );
}
