import type { Metadata } from "next";
import { FormularioImportar } from "./formulario";

export const metadata: Metadata = { title: "Importar personaje · dnd-ia" };

export default function PaginaImportar() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-12">
      <header className="flex flex-col gap-2">
        <h1 className="font-titulo text-4xl font-bold text-lacre">Importar personaje</h1>
        <p className="font-narracion text-lg leading-relaxed">
          Subí tu hoja de D&amp;D Beyond en PDF rellenable. La leemos, recalculamos los números con las reglas
          y te marcamos lo que no cuadra.
        </p>
      </header>
      <FormularioImportar />
    </main>
  );
}
