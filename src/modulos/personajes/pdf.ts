import { PDFCheckBox, PDFDocument, PDFDropdown, PDFTextField } from "pdf-lib";

// Vercel corta los pedidos de más de 4,5 MB; una hoja de personaje pesa bastante menos.
export const MAX_BYTES_PDF = 4 * 1024 * 1024;

/** Error que se le puede mostrar tal cual al jugador. */
export class ErrorImportacion extends Error {
  override name = "ErrorImportacion";
}

export interface CamposPdf {
  textos: Record<string, string>;
  marcados: Set<string>;
}

/**
 * Lee los campos de formulario de una hoja de personaje rellenable.
 * shortcut: pdf-lib lee de forma síncrona y no se puede cortar a mitad; el tope de tamaño acota cuánto tarda.
 */
export async function leerCamposPdf(bytes: Uint8Array): Promise<CamposPdf> {
  if (bytes.byteLength > MAX_BYTES_PDF) throw new ErrorImportacion("El PDF pesa más de 4 MB.");
  if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") {
    throw new ErrorImportacion("Ese archivo no es un PDF.");
  }
  const textos: Record<string, string> = {};
  const marcados = new Set<string>();
  let cantidad: number;
  try {
    // pdf-lib abre algunos PDF rotos y recién falla al leer el formulario: todo va dentro del try.
    const campos = (await PDFDocument.load(bytes, { updateMetadata: false })).getForm().getFields();
    cantidad = campos.length;
    for (const campo of campos) {
      if (campo instanceof PDFTextField) textos[campo.getName()] = (campo.getText() ?? "").trim();
      else if (campo instanceof PDFCheckBox && campo.isChecked()) marcados.add(campo.getName());
      else if (campo instanceof PDFDropdown) textos[campo.getName()] = valorDesplegable(campo);
    }
  } catch {
    throw new ErrorImportacion("No se pudo abrir el PDF: puede estar roto o protegido con contraseña.");
  }
  if (cantidad === 0) {
    throw new ErrorImportacion(
      "Este PDF no tiene campos de formulario. Descargá la hoja desde D&D Beyond como PDF rellenable.",
    );
  }
  return { textos, marcados };
}

/** Algunas hojas guardan en la lista desplegable el número de opción ("2") en vez del texto ("Alto Elfo"). */
function valorDesplegable(campo: PDFDropdown): string {
  const elegido = (campo.getSelected()[0] ?? "").trim();
  const opciones = campo.getOptions();
  return /^\d+$/.test(elegido) && !opciones.includes(elegido)
    ? (opciones[Number(elegido)] ?? elegido)
    : elegido;
}
