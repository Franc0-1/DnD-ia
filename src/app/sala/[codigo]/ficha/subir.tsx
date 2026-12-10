"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Hoja } from "@/modulos/personajes";
import {
  ATRIBUTOS,
  DOTE_SRD,
  modificador,
  NOMBRE_ATRIBUTO,
  pvPorNivel,
  type Atributo,
} from "@/modulos/reglas";
import { subirNivelAccion } from "./acciones";
import { comoOpciones, Elegir, opcion } from "./elegir";
const campo = "min-h-11 rounded-lg border border-linea bg-papel-2 px-2";
const legend = "mb-1 font-bold";

type Mejora = "dos_a_uno" | "uno_a_dos" | "dote";

/**
 * Cuando le alcanza la XP, el jugador sube de nivel paso a paso: PV, subclase, atributos o dote, y conjuros.
 * Todo explicado para quien no sabe las reglas; el servidor valida y aplica.
 */
export function SubirNivel({ hoja: h, sala }: { hoja: Hoja; sala: string }) {
  const router = useRouter();
  const [pv, setPv] = useState<"promedio" | "tirar">("promedio");
  const [tipo, setTipo] = useState<Mejora>("dos_a_uno");
  const [primero, setPrimero] = useState<Atributo | "">("");
  const [segundo, setSegundo] = useState<Atributo | "">("");
  const [dote, setDote] = useState<"srd" | "propia">("srd");
  const [otraDote, setOtraDote] = useState("");
  const [subclase, setSubclase] = useState<"srd" | "propia">("srd");
  const [otraSubclase, setOtraSubclase] = useState("");
  const [trucos, setTrucos] = useState<string[]>([]);
  const [conjuros, setConjuros] = useState<string[]>([]);
  const [arcano, setArcano] = useState<string[]>([]);
  const [elecciones, setElecciones] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const [subiendo, startTransition] = useTransition();

  const s = h.subida;
  if (!s && !hecho) return null;
  const valor = (a: Atributo) => h.ficha.atributos[a];
  const elegibles = (suma: number) => ATRIBUTOS.filter((a) => valor(a) + suma <= 20);
  const puedeApresador = valor(DOTE_SRD.requisito.atributo) >= DOTE_SRD.requisito.minimo;
  // Las de la subclase del SRD solo si la elige ahora.
  const pendientes = s
    ? [...s.elecciones, ...(s.subclaseSrd && subclase === "srd" ? s.subclaseSrd.elecciones : [])]
    : [];

  function subir() {
    if (!s) return;
    const mejora = !s.mejora
      ? undefined
      : tipo === "dos_a_uno"
        ? primero && { tipo, atributo: primero }
        : tipo === "uno_a_dos"
          ? primero && segundo && { tipo, atributos: [primero, segundo] }
          : { tipo, dote: dote === "srd" ? DOTE_SRD.nombre : otraDote };
    if (s.mejora && !mejora) return setError("Elegí qué atributos mejorás.");
    if (
      trucos.length !== s.magia.trucos ||
      conjuros.length !== s.magia.conjuros ||
      arcano.length !== (s.magia.arcano ? 1 : 0)
    )
      return setError("Te faltan conjuros por elegir.");
    const falta = pendientes.find((p) => (elecciones[p.id] ?? []).length !== p.cuantos);
    if (falta) return setError(`${falta.titulo}: elegí ${falta.cuantos}.`);
    startTransition(async () => {
      const r = await subirNivelAccion(sala, {
        pv,
        mejora,
        subclase: s.subclaseSrd ? (subclase === "srd" ? s.subclaseSrd.nombre : otraSubclase) : undefined,
        trucos,
        conjuros,
        arcano: arcano[0],
        elecciones: Object.fromEntries(pendientes.map((p) => [p.id, elecciones[p.id] ?? []])),
      }).catch(() => ({
        ok: false as const,
        error: "No hay conexión: no subiste de nivel. Probá de nuevo en un rato.",
      }));
      setError(r.ok ? null : r.error);
      if (!r.ok) return;
      setHecho(r.texto);
      setPrimero("");
      setSegundo("");
      setTrucos([]);
      setConjuros([]);
      setArcano([]);
      setElecciones({});
      router.refresh();
    });
  }

  const modCon = modificador(valor("con"));
  const rasgos = s ? [...s.rasgos, ...s.rasgosDeSubclase] : [];
  return (
    <section
      aria-labelledby="subir-titulo"
      className="flex flex-col gap-4 rounded-xl border-2 border-oro bg-papel p-4"
    >
      {hecho && (
        <p role="status" className="font-bold text-vida">
          ¡Listo! {hecho}.
        </p>
      )}
      {s && (
        <>
          <div>
            <h2 id="subir-titulo" className="font-titulo text-2xl font-bold">
              ¡Podés subir a nivel {s.nivel}!
            </h2>
            <p className="text-tinta-suave">
              Juntaste la experiencia que hace falta. Elegí cómo crece {h.nombre} y tocá el botón.
              {s.pendientes > 1 && ` Te alcanza para ${s.pendientes} niveles: se suben de a uno.`}
            </p>
          </div>

          {(rasgos.length > 0 ||
            s.competencia > h.calculo.bonoCompetencia ||
            s.magia.preparados !== null) && (
            <div>
              <h3 className={legend}>Lo que ganás</h3>
              <ul className="list-disc pl-5">
                {rasgos.map((r) => (
                  <li key={r}>{r}</li>
                ))}
                {s.competencia > h.calculo.bonoCompetencia && (
                  <li>Bono de competencia +{s.competencia}: todo en lo que sos competente sale mejor</li>
                )}
                {s.magia.preparados !== null && s.magia.preparados > (h.prepara?.cuantos ?? 0) && (
                  <li>
                    Podés tener {s.magia.preparados} conjuros preparados, hasta nivel {s.magia.nivelMaximo}:
                    elegilos en «Conjuros preparados»
                  </li>
                )}
              </ul>
            </div>
          )}

          <fieldset className="flex flex-col gap-2">
            <legend className={legend}>Puntos de golpe</legend>
            <label className={opcion}>
              <input type="radio" name="pv" checked={pv === "promedio"} onChange={() => setPv("promedio")} />
              <span>
                <b>+{pvPorNivel(s.caras, modCon)} PV seguros</b> (el promedio, lo recomendado)
              </span>
            </label>
            <label className={opcion}>
              <input type="radio" name="pv" checked={pv === "tirar"} onChange={() => setPv("tirar")} />
              <span>
                <b>Tirar el d{s.caras}</b>: entre +{pvPorNivel(s.caras, modCon, 1)} y +
                {pvPorNivel(s.caras, modCon, s.caras)} PV, a la suerte
              </span>
            </label>
          </fieldset>

          {s.subclaseSrd && (
            <fieldset className="flex flex-col gap-2">
              <legend className={legend}>Tu subclase</legend>
              <p className="text-sm text-tinta-suave">
                Es el camino que sigue tu {h.clase} desde ahora: le da rasgos propios en algunos niveles.
              </p>
              <label className={opcion}>
                <input
                  type="radio"
                  name="subclase"
                  checked={subclase === "srd"}
                  onChange={() => setSubclase("srd")}
                />
                <span>
                  <b>{s.subclaseSrd.nombre}</b> (la recomendada): {s.subclaseSrd.rasgos.join(" · ")}
                </span>
              </label>
              <label className={opcion}>
                <input
                  type="radio"
                  name="subclase"
                  checked={subclase === "propia"}
                  onChange={() => setSubclase("propia")}
                />
                Otra, que acordé con el DM
              </label>
              {subclase === "propia" && (
                <input
                  aria-label="Nombre de tu subclase"
                  value={otraSubclase}
                  maxLength={60}
                  onChange={(e) => setOtraSubclase(e.target.value)}
                  placeholder="Por ejemplo: Maestro de batalla"
                  className={campo}
                />
              )}
            </fieldset>
          )}

          {s.mejora && (
            <fieldset className="flex flex-col gap-2">
              <legend className={legend}>Mejorá tus atributos (o tomá una dote)</legend>
              <p className="text-sm text-tinta-suave">
                En este nivel tu personaje se vuelve mejor en algo: sumá +2 a un atributo o +1 a dos distintos
                (ninguno pasa de 20). Si subís Constitución, también ganás más PV. O, en lugar de eso, una
                dote: un talento especial.
              </p>
              {(
                [
                  ["dos_a_uno", "+2 a un atributo"],
                  ["uno_a_dos", "+1 a dos atributos"],
                  ["dote", "Una dote en lugar de mejorar atributos"],
                ] as const
              ).map(([valorTipo, texto]) => (
                <label key={valorTipo} className={opcion}>
                  <input
                    type="radio"
                    name="mejora"
                    checked={tipo === valorTipo}
                    onChange={() => setTipo(valorTipo)}
                  />
                  {texto}
                </label>
              ))}
              {tipo === "dote" ? (
                <div className="flex flex-col gap-2 pl-4">
                  <label className={opcion}>
                    <input
                      type="radio"
                      name="dote"
                      checked={dote === "srd"}
                      disabled={!puedeApresador}
                      onChange={() => setDote("srd")}
                    />
                    <span>
                      {DOTE_SRD.texto}
                      {!puedeApresador && ` (pide ${NOMBRE_ATRIBUTO[DOTE_SRD.requisito.atributo]} 13)`}
                    </span>
                  </label>
                  <label className={opcion}>
                    <input
                      type="radio"
                      name="dote"
                      checked={dote === "propia"}
                      onChange={() => setDote("propia")}
                    />
                    Otra, que acordé con el DM
                  </label>
                  {(dote === "propia" || !puedeApresador) && (
                    <input
                      aria-label="Nombre de la dote"
                      value={otraDote}
                      maxLength={60}
                      onChange={(e) => {
                        setDote("propia");
                        setOtraDote(e.target.value);
                      }}
                      placeholder="Por ejemplo: Alerta"
                      className={campo}
                    />
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <select
                    aria-label={tipo === "dos_a_uno" ? "Atributo que sube 2" : "Primer atributo que sube 1"}
                    value={primero}
                    onChange={(e) => setPrimero(e.target.value as Atributo)}
                    className={campo}
                  >
                    <option value="">Elegí un atributo</option>
                    {elegibles(tipo === "dos_a_uno" ? 2 : 1).map((a) => (
                      <option key={a} value={a}>
                        {NOMBRE_ATRIBUTO[a]} ({valor(a)})
                      </option>
                    ))}
                  </select>
                  {tipo === "uno_a_dos" && (
                    <select
                      aria-label="Segundo atributo que sube 1"
                      value={segundo}
                      onChange={(e) => setSegundo(e.target.value as Atributo)}
                      className={campo}
                    >
                      <option value="">Elegí otro</option>
                      {elegibles(1)
                        .filter((a) => a !== primero)
                        .map((a) => (
                          <option key={a} value={a}>
                            {NOMBRE_ATRIBUTO[a]} ({valor(a)})
                          </option>
                        ))}
                    </select>
                  )}
                </div>
              )}
            </fieldset>
          )}

          {pendientes.map((p) => (
            <Elegir
              key={p.id}
              titulo={`${p.titulo}: elegí ${p.cuantos}`}
              ayuda={p.ayuda}
              opciones={p.opciones.map((o) => ({ valor: o.valor, nombre: o.nombre, detalle: o.texto }))}
              cuantos={p.cuantos}
              elegidos={elecciones[p.id] ?? []}
              cambiar={(v) => setElecciones((previas) => ({ ...previas, [p.id]: v }))}
            />
          ))}

          {s.magia.trucos > 0 && (
            <Elegir
              titulo={`Trucos nuevos: elegí ${s.magia.trucos}`}
              ayuda="Los trucos son conjuros chicos que usás todas las veces que quieras."
              opciones={comoOpciones(s.opciones.trucos.map((nombre) => ({ nombre, nivel: 0 })))}
              cuantos={s.magia.trucos}
              elegidos={trucos}
              cambiar={setTrucos}
            />
          )}
          {s.magia.conjuros > 0 && (
            <Elegir
              titulo={`Conjuros nuevos: elegí ${s.magia.conjuros}`}
              ayuda={`Podés elegir hasta nivel ${s.magia.nivelMaximo}${s.magia.deCualquierClase ? ", de la lista de cualquier clase (Secretos mágicos)" : ""}. Si no sabés qué hace uno, preguntale al DM.`}
              opciones={comoOpciones(s.opciones.conjuros)}
              cuantos={s.magia.conjuros}
              elegidos={conjuros}
              cambiar={setConjuros}
            />
          )}
          {s.magia.arcano && (
            <Elegir
              titulo={`Arcano místico: un conjuro de nivel ${s.magia.arcano}`}
              ayuda="Lo lanzás una vez por descanso largo, sin gastar espacios."
              opciones={comoOpciones(s.opciones.arcano.map((nombre) => ({ nombre, nivel: s.magia.arcano! })))}
              cuantos={1}
              elegidos={arcano}
              cambiar={setArcano}
            />
          )}

          {error && (
            <p role="alert" className="text-lacre">
              {error}
            </p>
          )}
          <button
            type="button"
            onClick={subir}
            disabled={subiendo}
            className="min-h-12 cursor-pointer self-start rounded-lg border-2 border-oro bg-lacre px-5 font-bold text-sobre-lacre disabled:cursor-wait disabled:opacity-60"
          >
            {subiendo ? "Subiendo…" : `Subir a nivel ${s.nivel}`}
          </button>
          <p className="text-sm text-tinta-suave">Lo que diga «con el DM» lo acuerdan en la mesa.</p>
        </>
      )}
    </section>
  );
}
