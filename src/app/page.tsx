import Link from "next/link";
import { FormularioCrear, FormularioUnirse } from "./formularios-sala";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center gap-8 px-6 py-16">
      <header className="flex flex-col gap-3">
        <h1 className="font-titulo text-5xl font-bold text-lacre">dnd-ia</h1>
        <p className="font-narracion text-xl leading-relaxed">
          Una mesa de D&amp;D para jugar con amigos, aunque nadie sepa las reglas. La IA hace de DM: narra, te
          escucha y tira los dados.
        </p>
      </header>
      <div className="grid gap-6 md:grid-cols-2">
        <FormularioCrear />
        <FormularioUnirse />
      </div>
      <p className="text-tinta-suave">
        ¿Ya tenés personaje en D&amp;D Beyond?{" "}
        <Link href="/importar" className="font-bold text-lacre underline">
          Importá tu hoja en PDF
        </Link>
        .
      </p>
    </main>
  );
}
