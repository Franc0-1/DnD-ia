"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Hoja, Multiclase, ResultadoTirada, Tirable } from "@/modulos/personajes";
import {
  ATRIBUTOS,
  HABILIDADES,
  NOMBRE_ATRIBUTO,
  NOMBRE_HABILIDAD,
  PARA_QUE_SIRVE,
  textoCarga,
  textoMonedas,
  textoProyecto,
  clasesDe,
  textoClases,
  type Atributo,
  type Habilidad,
} from "@/modulos/reglas";
import { D20 } from "../dado";
import { ListaAtaques, ListaConjuros } from "../mesa/explicados";
import { tirarAccion, tomarPocionAccion } from "./acciones";
import { PrepararConjuros } from "./preparar";
import { LoPuesto } from "./puesto";
import { SubirNivel } from "./subir";

const SIGLA: Record<Atributo, string> = {
  fue: "FUE",
  des: "DES",
  con: "CON",
  intel: "INT",
  sab: "SAB",
  car: "CAR",
};
const signo = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
const tarjeta = "rounded-xl border border-linea bg-papel p-4";
const botonTirar =
  "flex min-h-12 cursor-pointer items-center justify-between gap-2 rounded-lg border border-linea bg-papel-2 px-3 text-left transition-colors hover:border-cuero disabled:cursor-wait";

type Tirada = ResultadoTirada & { id: number; que: Tirable };

export function HojaPersonaje({
  hoja: h,
  multiclase,
  sala,
}: {
  hoja: Hoja;
  multiclase: Multiclase | null;
  sala: string;
}) {
  const router = useRouter();
  const [tiradas, setTiradas] = useState<Tirada[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [usarInspiracion, setUsarInspiracion] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [tirando, startTransition] = useTransition();

  function tomar(pocion: Hoja["pociones"][number]) {
    startTransition(async () => {
      const r = await tomarPocionAccion(sala, pocion.id).catch(() => ({
        ok: false as const,
        error: "No hay conexión: no tomaste la poción. Probá de nuevo en un rato.",
      }));
      setError(r.ok ? null : r.error);
      setAviso(r.ok ? `Tomaste ${pocion.nombre}: recuperaste ${r.curado} PV.` : null);
      router.refresh();
    });
  }

  function tirar(que: Tirable) {
    const conInspiracion = usarInspiracion && h.inspiracion;
    startTransition(async () => {
      const r = await tirarAccion(sala, que, conInspiracion).catch(() => ({
        ok: false as const,
        error: "No hay conexión: la tirada no se hizo. Probá de nuevo en un rato.",
      }));
      if (!r.ok) return setError(r.error);
      setError(null);
      setTiradas((previas) => [{ ...r.resultado, que, id: Date.now() }, ...previas].slice(0, 6));
      if (conInspiracion) {
        setUsarInspiracion(false);
        router.refresh(); // ya no la tiene: la hoja vuelve a cargar sin ella
      }
    });
  }

  const habilidades = Object.keys(HABILIDADES) as Habilidad[];
  const competente = (hab: Habilidad) => h.ficha.habilidadesCompetentes.includes(hab);
  const porcentajePv = Math.round((100 * h.pvActual) / h.pvMax);

  return (
    <div className="@container flex flex-col gap-5">
      <header className={`${tarjeta} flex flex-col gap-3`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="font-titulo text-4xl font-bold">{h.nombre}</h1>
          <p className="text-tinta-suave capitalize">
            {textoClases(h)} · {h.raza || "raza sin completar"}
          </p>
        </div>
        <p className="text-sm text-tinta-suave">
          {h.xp} XP{h.xpSiguiente !== null && ` · el nivel ${h.nivel + 1} llega con ${h.xpSiguiente}`}
        </p>
        <div>
          <p>
            <b>
              {h.pvActual} / {h.pvMax}
            </b>{" "}
            puntos de golpe{h.pvTemp > 0 && ` (+${h.pvTemp} temporales)`}
          </p>
          <div
            className="mt-1 h-3 overflow-hidden rounded-full bg-vida-fondo"
            role="meter"
            aria-label="Puntos de golpe"
            aria-valuemin={0}
            aria-valuemax={h.pvMax}
            aria-valuenow={h.pvActual}
          >
            <div className="h-full rounded-full bg-vida" style={{ width: `${porcentajePv}%` }} />
          </div>
        </div>
        <dl className="grid grid-cols-3 gap-2 text-center">
          {[
            ["Armadura (CA)", h.ca],
            ["Iniciativa", signo(h.calculo.iniciativa)],
            ["Velocidad", `${h.velocidad} pies`],
          ].map(([nombre, valor]) => (
            <div key={nombre} className="rounded-lg bg-papel-2 p-2">
              <dt className="text-sm text-tinta-suave">{nombre}</dt>
              <dd className="text-xl font-bold">{valor}</dd>
            </div>
          ))}
        </dl>
      </header>

      <SubirNivel hoja={h} multiclase={multiclase} sala={sala} />
      {h.prepara.map((p) => (
        <PrepararConjuros key={p.clase} prepara={p} varias={h.otras_clases.length > 0} sala={sala} />
      ))}

      {h.raros.length > 0 && (
        <details className="rounded-xl border border-linea bg-papel-2 p-3">
          <summary className="min-h-11 cursor-pointer content-center font-bold">
            Hay {h.raros.length === 1 ? "una cosa" : `${h.raros.length} cosas`} de tu personaje para revisar
          </summary>
          <p className="text-sm text-tinta-suave">Quien creó la sala decide si se queda.</p>
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {h.raros.map((x) => (
              <li key={x.que} className="[overflow-wrap:anywhere]">
                <strong>{x.que}</strong>: {x.motivo}
              </li>
            ))}
          </ul>
        </details>
      )}
      <LoPuesto hoja={h} sala={sala} />

      {h.pociones.length > 0 && (
        <section aria-label="Pociones" className={`${tarjeta} flex flex-col gap-2`}>
          <h2 className="font-titulo text-xl font-bold">Pociones</h2>
          {h.pociones.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {p.nombre}
                {p.cantidad > 1 && ` (x${p.cantidad})`}{" "}
                <span className="text-sm text-tinta-suave">· cura {p.cura}</span>
              </span>
              <button
                type="button"
                onClick={() => tomar(p)}
                disabled={tirando || h.pvActual >= h.pvMax}
                className="min-h-11 cursor-pointer rounded-lg border-2 border-oro bg-lacre px-4 font-bold text-sobre-lacre disabled:cursor-default disabled:opacity-50"
              >
                {h.pvActual >= h.pvMax ? "Estás entero" : "Tomar"}
              </button>
            </div>
          ))}
          {aviso && (
            <p role="status" className="text-vida">
              {aviso}
            </p>
          )}
        </section>
      )}

      {h.inspiracion && (
        <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border-2 border-oro bg-papel px-4 py-2">
          <input
            type="checkbox"
            checked={usarInspiracion}
            onChange={(e) => setUsarInspiracion(e.target.checked)}
            className="size-5 accent-lacre"
          />
          <span>
            <strong className="text-oro">✦ Tenés inspiración.</strong> Marcá acá para gastarla en la próxima
            tirada: tirás dos dados y te quedás con el mejor.
          </span>
        </label>
      )}

      <section aria-live="polite" aria-busy={tirando} className="flex flex-col gap-2">
        {error && (
          <p role="alert" className="rounded-xl border border-lacre bg-papel p-4 text-lacre">
            {error}
          </p>
        )}
        {tiradas[0] ? (
          <Resultado key={tiradas[0].id} t={tiradas[0]} />
        ) : (
          <p className={`${tarjeta} text-tinta-suave`}>
            Tocá una habilidad para tirar el dado: lo ve toda la mesa. Si el DM te la pidió («tirá
            Percepción»), le llega y sigue la historia; si no, la lee la próxima vez que narre.
          </p>
        )}
        {tiradas.length > 1 && (
          <ul className="flex flex-wrap gap-2 text-sm text-tinta-suave" aria-label="Tiradas anteriores">
            {tiradas.slice(1).map((t) => (
              <li key={t.id} className="rounded-full bg-papel-2 px-3 py-1">
                {t.nombre}: <b className="text-tinta">{t.tirada.total}</b>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-titulo text-2xl font-bold">Habilidades</h2>
        <div className="grid grid-cols-1 gap-2 @md:grid-cols-2">
          {habilidades.map((hab) => (
            <button
              key={hab}
              type="button"
              disabled={tirando}
              onClick={() => tirar({ tipo: "habilidad", habilidad: hab })}
              title={`Sirve para ${PARA_QUE_SIRVE[hab]}`}
              className={botonTirar}
            >
              <span className="flex items-center gap-2">
                <span
                  aria-hidden
                  className={`size-2.5 shrink-0 rounded-full ${competente(hab) ? "bg-lacre" : "border border-tinta-suave"}`}
                />
                <span>
                  {NOMBRE_HABILIDAD[hab]}{" "}
                  <span className="text-sm text-tinta-suave">{SIGLA[HABILIDADES[hab]]}</span>
                  {competente(hab) && <span className="sr-only"> (sos competente)</span>}
                </span>
              </span>
              <b className="text-lg">{signo(h.calculo.habilidades[hab])}</b>
            </button>
          ))}
        </div>
        <p className="text-sm text-tinta-suave">
          <span aria-hidden className="mr-1 inline-block size-2.5 rounded-full bg-lacre" /> = sos competente:
          sumás tu bono de competencia ({signo(h.calculo.bonoCompetencia)}).
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-titulo text-2xl font-bold">Atributos y salvaciones</h2>
        <div className="grid grid-cols-2 gap-2 @md:grid-cols-3">
          {ATRIBUTOS.map((a) => (
            <div key={a} className={`${tarjeta} flex flex-col gap-2 p-3`}>
              <p className="flex items-baseline justify-between">
                <span className="font-bold">{NOMBRE_ATRIBUTO[a]}</span>
                <span className="text-sm text-tinta-suave">{h.ficha.atributos[a]}</span>
              </p>
              <button
                type="button"
                disabled={tirando}
                onClick={() => tirar({ tipo: "atributo", atributo: a })}
                className={botonTirar}
              >
                <span className="text-sm">Prueba</span>
                <b>{signo(h.calculo.modificadores[a])}</b>
              </button>
              <button
                type="button"
                disabled={tirando}
                onClick={() => tirar({ tipo: "salvacion", atributo: a })}
                className={botonTirar}
              >
                <span className="text-sm">Salvación</span>
                <b>{signo(h.calculo.salvaciones[a])}</b>
              </button>
            </div>
          ))}
        </div>
      </section>

      {h.ataques.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-titulo text-2xl font-bold">Ataques</h2>
          <ListaAtaques ataques={h.ataques} />
        </section>
      )}
      {h.conjuros.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-titulo text-2xl font-bold">Conjuros</h2>
          <ListaConjuros conjuros={h.conjurosExplicados} />
        </section>
      )}

      {(
        [
          [
            "Rasgos",
            [...clasesDe(h).flatMap((c) => (c.subclase ? [`Subclase: ${c.subclase}`] : [])), ...h.rasgos],
          ],
          ["En tu tiempo libre", h.proyectos.map(textoProyecto)],
          [
            "Lo que llevás",
            [
              `Monedas: ${textoMonedas(h.monedas)}`,
              `Peso: ${textoCarga(h.carga).replace(/^carga /, "")}${
                h.carga.sinPeso.length ? ` · sin contar ${h.carga.sinPeso.join(", ")}` : ""
              }`,
              ...h.lleva,
            ],
          ],
        ] as const
      ).map(
        ([titulo, lista]) =>
          lista.length > 0 && (
            <section key={titulo} className="flex flex-col gap-2">
              <h2 className="font-titulo text-2xl font-bold">{titulo}</h2>
              <ul className={`${tarjeta} flex flex-col gap-1 p-4`}>
                {lista.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            </section>
          ),
      )}

      <details className={tarjeta}>
        <summary className="min-h-11 cursor-pointer content-center font-bold">
          ¿Qué significan estos números?
        </summary>
        <dl className="mt-2 flex flex-col gap-2">
          {[
            [
              "Tirada",
              "Tirás un dado de 20 caras y le sumás tu bono. Cuanto más alto, mejor. El DM decide cuánto hace falta.",
            ],
            ["Puntos de golpe (PV)", "Tu vida. Si llegan a 0 caés inconsciente."],
            [
              "Clase de armadura (CA)",
              "Qué tan difícil es pegarte. Un enemigo tiene que sacar eso o más para darte.",
            ],
            ["Iniciativa", "Se tira al empezar un combate para ver en qué orden actúa cada uno."],
            ["Habilidad", "Algo que sabés hacer, como trepar o mentir. Usa uno de tus atributos."],
            ["Salvación", "Una tirada para resistir algo malo: un veneno, una trampa, un hechizo."],
            [
              "Competencia",
              `Lo que tu personaje entrenó. Suma ${signo(h.calculo.bonoCompetencia)} a esas tiradas.`,
            ],
          ].map(([termino, explicacion]) => (
            <div key={termino}>
              <dt className="font-bold">{termino}</dt>
              <dd className="text-tinta-suave">{explicacion}</dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
}

function Resultado({ t }: { t: Tirada }) {
  const { natural, total, natural20, natural1 } = t.tirada;
  return (
    <div className={`${tarjeta} flex flex-col gap-2 border-cuero`}>
      <p className="text-tinta-suave">{t.nombre}</p>
      <p className="flex items-center gap-3">
        <D20 valor={natural} />
        <span className="font-titulo text-6xl font-bold text-lacre motion-safe:animate-revelar">{total}</span>
        <span className="text-lg">
          {t.tirada.d20.length > 1 ? (
            <>
              con inspiración: dados {t.tirada.d20.join(" y ")}, te quedás con <b>{natural}</b>{" "}
              {signo(t.bono)}
            </>
          ) : (
            <>
              sacaste <b>{natural}</b> en el dado {signo(t.bono)}
            </>
          )}
        </span>
      </p>
      {natural20 && <p className="font-bold text-vida">¡20 natural! El mejor resultado posible.</p>}
      {natural1 && <p className="font-bold text-lacre">1 natural: salió lo peor posible.</p>}
      <p className="text-sm text-tinta-suave">
        Tu bono {signo(t.bono)} sale de: {t.desglose}.
        {t.que.tipo === "habilidad" &&
          ` ${NOMBRE_HABILIDAD[t.que.habilidad]} sirve para ${PARA_QUE_SIRVE[t.que.habilidad]}.`}
      </p>
    </div>
  );
}
