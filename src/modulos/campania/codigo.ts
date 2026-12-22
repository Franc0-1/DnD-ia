import { z } from "zod";

// Sin 0/O ni 1/I para que el código se pueda dictar por Discord sin confusiones.
const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Código al azar; el de sala tiene 6 caracteres. Son ~10⁹ combinaciones: alcanza para que no se adivine uno por azar. */
export function generarCodigo(largo = 6): string {
  const bytes = crypto.getRandomValues(new Uint8Array(largo));
  return Array.from(bytes, (b) => ALFABETO[b % ALFABETO.length]).join("");
}

/** Acepta el código como lo escriba el jugador: " abc-234 " → "ABC234". */
export const codigoSala = z
  .string()
  .transform((t) => t.toUpperCase().replace(/[^A-Z0-9]/g, ""))
  .pipe(z.string().regex(/^[A-Z0-9]{6}$/, "El código tiene 6 letras y números."));

export const nombreJugador = z
  .string()
  .trim()
  .min(1, "Escribí tu nombre.")
  .max(40, "El nombre puede tener hasta 40 letras.");

export const nuevaSala = z.object({
  nombreJugador,
  nombreCampania: z
    .string()
    .trim()
    .min(1, "Ponele un nombre a la campaña.")
    .max(60, "El nombre de la campaña puede tener hasta 60 letras."),
  modoMuerte: z.enum(["suave", "reglas"]),
});
