"use client";

import { useActionState, useState, useTransition } from "react";
import { crearCodigoAccion, entrarConCodigoAccion, salirDeLaCuentaAccion } from "./acciones-cuenta";

const boton =
  "min-h-11 cursor-pointer rounded-xl border px-4 font-bold disabled:cursor-wait disabled:opacity-60";
const suave = `${boton} border-linea bg-papel-2`;

/** El código para entrar a la misma cuenta desde otro navegador. Se muestra una sola vez, al crearlo. */
export function CodigoDeCuenta({
  tiene,
  prestada = false,
  soloSiFalta = false,
}: {
  tiene: boolean;
  prestada?: boolean;
  /** Se esconde si ya tiene código; el recién creado sigue a la vista aunque la sala se recargue. */
  soloSiFalta?: boolean;
}) {
  const [codigo, setCodigo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [confirmar, setConfirmar] = useState<"nuevo" | "salir" | null>(null);
  const [enCurso, startTransition] = useTransition();

  function crear() {
    startTransition(async () => {
      const r = await crearCodigoAccion().catch(() => ({
        error: "No hay conexión: probá de nuevo en un rato.",
      }));
      setConfirmar(null);
      setCopiado(false);
      if ("codigo" in r) {
        setCodigo(r.codigo);
        setError(null);
      } else setError(r.error);
    });
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(codigo!);
      setCopiado(true);
    } catch {
      setError("No se pudo copiar: anotalo a mano.");
    }
  }

  if (soloSiFalta && tiene && !codigo) return null;
  return (
    <section
      aria-labelledby="tu-cuenta"
      className="flex flex-col gap-3 rounded-xl border border-linea bg-papel p-5"
    >
      <h2 id="tu-cuenta" className="font-titulo text-2xl font-bold">
        Tu cuenta
      </h2>
      {codigo ? (
        <>
          <p>Este es tu código. Guardalo ahora: no se vuelve a mostrar.</p>
          <p
            role="status"
            className="rounded-lg border border-dorado bg-papel-2 p-3 text-center font-titulo text-xl font-bold tracking-wider [overflow-wrap:anywhere]"
          >
            {codigo}
          </p>
          <button type="button" onClick={copiar} className={`${boton} self-start border-cuero text-cuero`}>
            {copiado ? "¡Código copiado!" : "Copiar código"}
          </button>
          <p className="text-sm text-tinta-suave">
            Mandátelo por mensaje o anotalo. No se lo pases a nadie: quien lo tenga entra como vos.
          </p>
        </>
      ) : tiene ? (
        <>
          <p className="text-tinta-suave">
            Ya tenés un código para entrar desde otro celu o compu. Si lo perdiste, creá uno nuevo.
          </p>
          {confirmar === "nuevo" ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="w-full">El código anterior deja de servir.</p>
              <button
                type="button"
                disabled={enCurso}
                onClick={crear}
                className={`${boton} border-lacre bg-lacre text-sobre-lacre`}
              >
                Sí, crear otro
              </button>
              <button type="button" onClick={() => setConfirmar(null)} className={suave}>
                No
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmar("nuevo")} className={`${suave} self-start`}>
              Crear otro código
            </button>
          )}
        </>
      ) : (
        <>
          <p className="text-tinta-suave">
            Hoy solo este navegador sabe quién sos. Creá un código para no perder tu personaje si cambiás de
            celu, y para jugar también desde la compu.
          </p>
          <button
            type="button"
            disabled={enCurso}
            onClick={crear}
            className={`${boton} self-start border-lacre bg-lacre text-sobre-lacre`}
          >
            {enCurso ? "Creando…" : "Crear mi código"}
          </button>
        </>
      )}
      {prestada && (
        <div className="flex flex-wrap items-center gap-2 border-t border-linea pt-3">
          {confirmar === "salir" ? (
            <>
              <p className="w-full">Para volver a esta cuenta desde acá vas a necesitar el código.</p>
              <button
                type="button"
                disabled={enCurso}
                onClick={() => startTransition(() => salirDeLaCuentaAccion())}
                className={`${boton} border-lacre bg-lacre text-sobre-lacre`}
              >
                Sí, salir
              </button>
              <button type="button" onClick={() => setConfirmar(null)} className={suave}>
                No
              </button>
            </>
          ) : (
            <>
              <p className="flex-1 basis-56 text-sm text-tinta-suave">
                Entraste a esta cuenta con un código.
              </p>
              <button type="button" onClick={() => setConfirmar("salir")} className={suave}>
                Salir en este navegador
              </button>
            </>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-lacre">
          {error}
        </p>
      )}
    </section>
  );
}

/** Para quien ya jugaba en otro navegador. `sala`: a dónde ir después de entrar. */
export function EntrarConCodigo({ sala }: { sala?: string }) {
  const [estado, accion, cargando] = useActionState(entrarConCodigoAccion, null);
  return (
    <details className="rounded-xl border border-linea bg-papel px-5 py-2">
      <summary className="min-h-11 cursor-pointer content-center font-bold">
        ¿Ya jugabas en otro celu o compu?
      </summary>
      <form action={accion} className="flex flex-col gap-3 pb-3">
        {sala && <input type="hidden" name="sala" value={sala} />}
        <label htmlFor="codigo-cuenta">Escribí el código de tu cuenta y seguís con tu personaje.</label>
        <input
          id="codigo-cuenta"
          name="codigoCuenta"
          required
          placeholder="ABCD-EFGH-JKLM-NPQR"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          className="min-h-11 rounded-lg border border-linea bg-papel-2 px-3 text-base font-bold tracking-wider uppercase"
        />
        <p role="alert" className="text-lacre empty:hidden">
          {estado?.error}
        </p>
        <button type="submit" disabled={cargando} className={`${boton} self-start border-cuero text-cuero`}>
          {cargando ? "Entrando…" : "Entrar con mi código"}
        </button>
      </form>
    </details>
  );
}
