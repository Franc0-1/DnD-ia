"use client";

import { useActionState, useId } from "react";
import { crearSalaAccion, unirseAccion, type EstadoFormulario } from "./acciones-sala";

const tarjeta = "flex flex-col gap-3 rounded-xl border border-linea bg-papel p-5";
const campo = "min-h-11 rounded-lg border border-linea bg-papel-2 px-3 text-base";
const boton =
  "min-h-12 cursor-pointer rounded-xl bg-lacre px-5 font-bold text-sobre-lacre transition-opacity disabled:cursor-wait disabled:opacity-60";

function Error({ estado }: { estado: EstadoFormulario }) {
  return (
    <p role="alert" className="text-lacre empty:hidden">
      {estado?.error}
    </p>
  );
}

function Campo({ etiqueta, ...props }: { etiqueta: string } & React.ComponentProps<"input">) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-bold">
        {etiqueta}
      </label>
      <input id={id} className={campo} {...props} />
    </div>
  );
}

export function FormularioCrear() {
  const [estado, accion, cargando] = useActionState(crearSalaAccion, null);
  const idModo = useId();
  return (
    <form action={accion} className={tarjeta}>
      <h2 className="font-titulo text-2xl font-bold">Crear una sala</h2>
      <Campo etiqueta="Tu nombre" name="nombreJugador" required maxLength={40} autoComplete="nickname" />
      <Campo etiqueta="Nombre de la campaña" name="nombreCampania" required maxLength={60} />
      <div className="flex flex-col gap-1">
        <label htmlFor={idModo} className="font-bold">
          Si un personaje llega a 0 PV
        </label>
        <select id={idModo} name="modoMuerte" defaultValue="suave" className={campo}>
          <option value="suave">Queda inconsciente, pero nunca muere</option>
          <option value="reglas">Puede morir, como en el libro</option>
        </select>
      </div>
      <Error estado={estado} />
      <button type="submit" disabled={cargando} className={boton}>
        {cargando ? "Creando…" : "Crear sala"}
      </button>
    </form>
  );
}

/** Con `codigo`, el código ya viene puesto (cuando se abre el enlace de una sala). */
export function FormularioUnirse({ codigo }: { codigo?: string }) {
  const [estado, accion, cargando] = useActionState(unirseAccion, null);
  return (
    <form action={accion} className={tarjeta}>
      <h2 className="font-titulo text-2xl font-bold">Unirse a una sala</h2>
      <Campo etiqueta="Tu nombre" name="nombreJugador" required maxLength={40} autoComplete="nickname" />
      {codigo ? (
        <input type="hidden" name="codigo" value={codigo} />
      ) : (
        <Campo
          etiqueta="Código de la sala"
          name="codigo"
          required
          placeholder="Ej.: K7M2QX"
          autoCapitalize="characters"
          autoComplete="off"
          className={`${campo} font-bold tracking-[0.3em] uppercase`}
        />
      )}
      <Error estado={estado} />
      <button type="submit" disabled={cargando} className={boton}>
        {cargando ? "Entrando…" : "Unirse"}
      </button>
    </form>
  );
}
