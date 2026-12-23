"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Hoja, Multiclase } from "@/modulos/personajes";
import {
  ATRIBUTOS,
  DOTE_SRD,
  modificador,
  NOMBRE_ATRIBUTO,
  NOMBRE_CLASE,
  OTRAS_DOTES,
  pvPorNivel,
  type Atributo,
  type Clase,
} from "@/modulos/reglas";
import { subirNivelAccion } from "./acciones";
import { comoOpciones, Elegir, opcion } from "./elegir";
const campo = "min-h-11 rounded-lg border border-linea bg-papel-2 px-2";
const legend = "mb-1 font-bold";

type Mejora = "dos_a_uno" | "uno_a_dos" | "dote";

/**
 * Cuando le alcanza la XP, el jugador sube de nivel paso a paso: en qué clase, PV, subclase, atributos o dote, y conjuros.
 * Todo explicado para quien no sabe las reglas; el servidor valida y aplica.
 */
export function SubirNivel({
  hoja: h,
  multiclase,
  sala,
}: {
  hoja: Hoja;
  /** Las otras clases en las que puede subir. null si no puede subir. */
  multiclase: Multiclase | null;
  sala: string;
}) {
  const router = useRouter();
  const [clase, setClase] = useState<Clase | "">(""); // vacía: la primera
  const [pv, setPv] = useState<"promedio" | "tirar">("promedio");
  const [tipo, setTipo] = useState<Mejora>("dos_a_uno");
  const [primero, setPrimero] = useState<Atributo | "">("");
  const [segundo, setSegundo] = useState<Atributo | "">("");
  const [dote, setDote] = useState<"srd" | "propia">("srd");
  const [otraDote, setOtraDote] = useState("");
  const [subclase, setSubclase] = useState(""); // vacía: la recomendada
  const [trucos, setTrucos] = useState<string[]>([]);
  const [conjuros, setConjuros] = useState<string[]>([]);
  const [arcano, setArcano] = useState<string[]>([]);
  const [deja, setDeja] = useState("");
  const [aprende, setAprende] = useState("");
  const [elecciones, setElecciones] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const [subiendo, startTransition] = useTransition();

  const s = multiclase?.opciones.find((o) => o.clase === clase) ?? h.subida;
  if (!s && !hecho) return null;
  const valor = (a: Atributo) => h.ficha.atributos[a];
  const elegibles = (suma: number) => ATRIBUTOS.filter((a) => valor(a) + suma <= 20);
  const puedeApresador = valor(DOTE_SRD.requisito.atributo) >= DOTE_SRD.requisito.minimo;
  const laSubclase = s?.subclases?.find((x) => x.nombre === subclase) ?? s?.subclases?.[0];
  const pendientes = s ? [...s.elecciones, ...(laSubclase?.elecciones ?? [])] : [];

  /** Lo elegido era para otra clase u otro nivel. */
  function limpiar() {
    setPrimero("");
    setSegundo("");
    setSubclase("");
    setTrucos([]);
    setConjuros([]);
    setArcano([]);
    setDeja("");
    setAprende("");
    setElecciones({});
  }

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
    if (deja && !aprende)
      return setError(`Elegí qué conjuro aprendés en lugar de ${deja}, o dejalo como estaba.`);
    const falta = pendientes.find((p) => (elecciones[p.id] ?? []).length !== p.cuantos);
    if (falta) return setError(`${falta.titulo}: elegí ${falta.cuantos}.`);
    startTransition(async () => {
      const r = await subirNivelAccion(sala, {
        clase: s.clase,
        pv,
        mejora,
        subclase: laSubclase?.nombre,
        trucos,
        conjuros,
        arcano: arcano[0],
        ...(deja && { cambio: { deja, aprende } }),
        elecciones: Object.fromEntries(pendientes.map((p) => [p.id, elecciones[p.id] ?? []])),
      }).catch(() => ({
        ok: false as const,
        error: "No hay conexión: no subiste de nivel. Probá de nuevo en un rato.",
      }));
      setError(r.ok ? null : r.error);
      if (!r.ok) return;
      setHecho(r.texto);
      setClase("");
      limpiar();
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

          {multiclase && h.subida && (
            <div className="flex flex-col gap-2">
              <label htmlFor="subir-clase" className="font-bold">
                ¿En qué clase?
              </label>
              <p id="subir-clase-ayuda" className="text-sm text-tinta-suave">
                Lo común es seguir en la tuya. También podés sumar otra (multiclase): empezás en su nivel 1 y
                tardás más en llegar a lo mejor de la que ya tenés.
              </p>
              <select
                id="subir-clase"
                aria-describedby="subir-clase-ayuda"
                value={s.clase}
                disabled={subiendo}
                onChange={(e) => {
                  setClase(e.target.value as Clase);
                  setError(null);
                  limpiar();
                }}
                className={`${campo} self-start`}
              >
                {[h.subida, ...multiclase.opciones].map((o) => (
                  <option key={o.clase} value={o.clase}>
                    {o.nueva
                      ? `Sumar ${NOMBRE_CLASE[o.clase]}`
                      : `Seguir en ${NOMBRE_CLASE[o.clase]}: pasa a nivel ${o.nivelDeClase}`}
                  </option>
                ))}
              </select>
              {multiclase.faltan.length > 0 && (
                <details className="text-sm text-tinta-suave">
                  <summary className="min-h-11 cursor-pointer content-center">
                    Las clases que todavía no podés sumar
                  </summary>
                  <ul className="list-disc pl-5">
                    {multiclase.faltan.map((f) => (
                      <li key={f.clase}>
                        <span className="capitalize">{NOMBRE_CLASE[f.clase]}</span>: te falta{" "}
                        {f.falta.join(", ")}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}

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
                {s.magia.preparados !== null &&
                  s.magia.preparados > (h.prepara.find((p) => p.clase === s.clase)?.cuantos ?? 0) && (
                    <li>
                      Podés tener {s.magia.preparados} conjuros de {NOMBRE_CLASE[s.clase]} preparados, hasta
                      nivel {s.magia.nivelMaximo}: elegilos en «Conjuros preparados»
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

          {s.subclases && (
            <fieldset className="flex flex-col gap-2">
              <legend className={legend}>Tu subclase</legend>
              <p className="text-sm text-tinta-suave">
                Es el camino que sigue tu {NOMBRE_CLASE[s.clase]} desde ahora: le da rasgos propios en algunos
                niveles.
              </p>
              {s.subclases.map((x, i) => (
                <label key={x.nombre} className={opcion}>
                  <input
                    type="radio"
                    name="subclase"
                    checked={x === laSubclase}
                    onChange={() => setSubclase(x.nombre)}
                  />
                  <span>
                    <b>{x.nombre}</b>
                    {i === 0 && " (la recomendada)"}: {x.rasgos.join(" · ")}
                  </span>
                </label>
              ))}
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
                    Otra del Manual del Jugador
                  </label>
                  {(dote === "propia" || !puedeApresador) && (
                    <select
                      aria-label="Tu dote"
                      value={otraDote}
                      onChange={(e) => {
                        setDote("propia");
                        setOtraDote(e.target.value);
                      }}
                      className={campo}
                    >
                      <option value="">Elegí una dote</option>
                      {Object.keys(OTRAS_DOTES).map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  )}
                  {(dote === "propia" || !puedeApresador) && OTRAS_DOTES[otraDote] && (
                    <p className="text-sm text-tinta-suave">
                      Qué hace: {OTRAS_DOTES[otraDote].texto}. Si hay algo para elegir, te lo pide la ficha
                      después de subir.
                    </p>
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
              opciones={comoOpciones(s.opciones.trucos)}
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
              opciones={comoOpciones(s.opciones.arcano)}
              cuantos={1}
              elegidos={arcano}
              cambiar={setArcano}
            />
          )}

          {s.cambio && (
            <fieldset className="flex flex-col gap-2">
              <legend className={legend}>Cambiar un conjuro (si querés)</legend>
              <p className="text-sm text-tinta-suave">
                Al subir de nivel podés olvidarte de uno que sabés y aprender otro en su lugar.
              </p>
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Conjuro que dejás"
                  value={deja}
                  onChange={(e) => {
                    setDeja(e.target.value);
                    if (!e.target.value) setAprende("");
                  }}
                  className={campo}
                >
                  <option value="">No cambio ninguno</option>
                  {s.cambio.deja.map((c) => (
                    <option key={c.nombre} value={c.nombre}>
                      Dejo {c.nombre} (nivel {c.nivel})
                    </option>
                  ))}
                </select>
                {deja && (
                  <select
                    aria-label={`Conjuro que aprendés en lugar de ${deja}`}
                    value={aprende}
                    onChange={(e) => setAprende(e.target.value)}
                    className={`${campo} max-w-full`}
                  >
                    <option value="">Aprendo…</option>
                    {s.cambio.aprende
                      .filter((c) => !conjuros.includes(c.nombre))
                      .map((c) => (
                        <option key={c.nombre} value={c.nombre}>
                          {c.nombre} (nivel {c.nivel})
                        </option>
                      ))}
                  </select>
                )}
              </div>
              {aprende && s.cambio.aprende.find((c) => c.nombre === aprende)?.queHace && (
                <p className="text-sm text-tinta-suave">
                  Qué hace: {s.cambio.aprende.find((c) => c.nombre === aprende)!.queHace}
                </p>
              )}
            </fieldset>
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
