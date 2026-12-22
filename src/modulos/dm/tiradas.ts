import "server-only";
import { sumarAgotamiento } from "./viaje";
import { ErrorSala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import {
  curar,
  dadosD20,
  darPvTemporales,
  entero,
  esMediano,
  ErrorReglas,
  estabilizar,
  estaEstable,
  espaciosDe,
  gastarDadoDeGolpe,
  modificador,
  rngDelSistema,
  tirar,
  tirarD20,
  tirarSalvacionMuerte,
  type Rng,
  dadosDe,
  enClase,
  gastarDado,
  gastarEspacio,
  guardarDados,
} from "@/modulos/reglas";
import { resolverConcurso } from "./acciones";
import {
  revisarFinDelCombate,
  tirarAtaque,
  tirarDanioPedido,
  tirarSuIniciativa,
  type ParteDanio,
} from "./combate";
import {
  daniarPersonaje,
  efectosDe,
  ErrorHerramienta,
  extrasDeTirada,
  guardarEfectos,
  guardarVida,
  personaje,
  signo,
  vidaDe,
  type Contexto,
  type Pedido,
} from "./herramienta";

const dado = (d20: number[]) => (d20.length === 1 ? `dado ${d20[0]}` : `dados ${d20.join(" y ")}`);

/** La cuenta del daño, a la vista: "1d8 → 7, +3, Ataque furtivo 2d6 → 4 y 2". */
export const cuentaDanio = (partes: ParteDanio[]) =>
  partes
    .flatMap(({ por, dados, fijo }) => {
      const caras = [...new Set(dados.map((d) => d.caras))];
      return [
        ...caras.map((k) => {
          const suyos = dados.filter((d) => d.caras === k).map((d) => d.valor);
          const lista = suyos.length > 1 ? `${suyos.slice(0, -1).join(", ")} y ${suyos.at(-1)}` : suyos[0];
          return `${por ? `${por} ` : ""}${suyos.length}d${k} → ${lista}`;
        }),
        ...(fijo ? [signo(fijo)] : []),
      ];
    })
    .join(", ");

/** Los agregados de daño que se usan una vez por turno. */
const UNA_VEZ_POR_TURNO = ["ataque_furtivo", "asesino_de_colosos", "golpe_divino"];

/**
 * El jugador toca "Tirar": el servidor tira la tirada que le pidió el DM, la deja en el registro (la ve toda la
 * mesa) y, si el DM tiene que narrar el resultado, la manda como mensaje del jugador para el próximo turno.
 * Un ataque que pega no avisa al DM: falta el daño, y el DM narra los dos juntos.
 * `aviso`: la tirada ya no valía (el objetivo cayó, terminó el combate) y se descartó.
 * `conInspiracion`: gasta la inspiración del personaje para tirar con ventaja (con desventaja, se anulan).
 * `elegidos`: los agregados que suma (ataque furtivo, castigo divino, inspiración bárdica…), de los que ofrece la tirada.
 */
export async function tirarPedida(
  perfilId: string,
  codigoSala: string,
  rng: Rng = rngDelSistema,
  conInspiracion = false,
  elegidos: string[] = [],
  /** Solo si la pendiente es de este tipo (al saltear a quien no contesta). */
  tipo: Pedido["tipo"] | null = null,
): Promise<{ campaniaId: string; avisarDm: boolean; aviso?: string }> {
  return db().begin(async (tx) => {
    const [t] =
      await tx`select t.id, t.datos, p.id as personaje_id, p.nombre, p.campania_id, p.inspiracion from tirada t
      join personaje p on p.id = t.personaje_id
      join campania c on c.id = p.campania_id
      where c.codigo_sala = ${codigoSala} and c.deleted_at is null and p.perfil_id = ${perfilId}
        and t.estado = 'pendiente' and (${tipo}::text is null or t.tipo = ${tipo})
      for update of t`;
    if (!t) throw new ErrorSala("No tenés ninguna tirada pendiente.");
    const c: Contexto = { tx, campaniaId: t.campania_id, rng };
    const pj = await personaje(c, t.nombre);
    let p = t.datos as Pedido;
    const afortunado = esMediano(pj.raza ?? "");

    // Lo que suma tiene que estar entre lo que ofrece la tirada; castigo divino, uno solo.
    const ofrecidos = extrasDeTirada(pj, p);
    const extras = [...new Set(elegidos)].map((id) => {
      const x = ofrecidos.find((o) => o.id === id);
      if (!x) throw new ErrorSala("Eso no se puede sumar a esta tirada.");
      return x;
    });
    const castigos = extras.filter((x) => x.id.startsWith("castigo_"));
    if (castigos.length > 1)
      throw new ErrorSala("El castigo divino se usa una vez por golpe: elegí un nivel.");
    // El espacio del castigo se gasta recién si el daño se tira (si la tirada ya no vale, no se pierde).
    const espacios = espaciosDe(pj as never, pj.espacios_conjuro);
    const espacio = castigos[0] && espacios[castigos[0].id.slice("castigo_".length)];
    if (castigos[0] && (!espacio || espacio.usados >= espacio.max))
      throw new ErrorSala(`No te quedan espacios de ese nivel para el castigo.`);

    await tx`update tirada set estado = 'hecha', updated_at = now() where id = ${t.id}`;
    if (conInspiracion) {
      if (!t.inspiracion) throw new ErrorSala("No tenés inspiración para gastar.");
      if (!("modo" in p))
        throw new ErrorSala("La inspiración sirve para pruebas y ataques, no para el daño.");
      if (p.modo === "ventaja") throw new ErrorSala("Esta tirada ya es con ventaja: guardá la inspiración.");
      p = { ...p, modo: p.modo === "desventaja" ? "normal" : "ventaja" };
      await tx`update personaje set inspiracion = false where id = ${t.personaje_id}`;
    }
    // El dado de inspiración bárdica se suma al bono de la tirada (se gasta si la tirada vale).
    let bardica = "";
    if (extras.some((x) => x.id === "inspiracion_bardica") && "bono" in p) {
      const n = tirar(`1d${efectosDe(pj).inspiracion_bardica}`, rng).total;
      p = { ...p, bono: p.bono + n };
      bardica = ` · inspiración bárdica +${n}`;
    }

    let detalle: string;
    let exito: boolean | null = null;
    /** El d20 con el que se quedó (para animarlo en la mesa); null en el daño. */
    let dado20: number | null = null;
    /** Todos los dados que salieron, para dibujarlos (los del daño van en `golpe`). */
    let dados: { caras: number; valor: number; descartado?: boolean }[] = [];
    /** El golpe con su cuenta, para mostrar los dados del daño en la mesa. */
    let golpe: Record<string, unknown> | null = null;
    let avisarDm = true;
    try {
      if (p.tipo === "prueba") {
        const d = tirarD20(p.bono, p.modo, rng, afortunado);
        exito = d.total >= p.cd;
        dado20 = d.natural;
        dados = dadosD20(d.d20, d.natural);
        detalle = `${p.nombre}: ${d.total} contra ${p.cd} (${dado(d.d20)}, ${signo(p.bono)}) · ${exito ? "éxito" : "fallo"}`;
        if (exito && p.estabiliza) {
          const [caido] = await tx`select * from personaje where id = ${p.estabiliza} for update`;
          const v = caido && vidaDe(caido);
          if (v && v.estado === "inconsciente" && !estaEstable(v)) {
            await guardarVida(c, caido.id, estabilizar(v));
            detalle += ` · ${caido.nombre} queda estable`;
          }
        }
        if (!exito && p.agota) {
          const a = await sumarAgotamiento(c, pj, p.agota);
          detalle += ` · queda con agotamiento ${a.agotamiento}`;
        }
      } else if (p.tipo === "ataque") {
        const r = await tirarAtaque(c, pj, p);
        exito = r.impacta;
        dado20 = r.tirada.natural;
        dados = dadosD20(r.tirada.d20, r.tirada.natural);
        avisarDm = !r.impacta;
        const cierre = r.critico
          ? "¡crítico! Falta tirar el daño"
          : r.impacta
            ? "le pega. Falta tirar el daño"
            : "falla";
        detalle = `ataque a ${p.objetivo}${p.con ? ` con ${p.con}` : ""}: ${r.tirada.total} contra CA ${r.ca} (${dado(r.tirada.d20)}, ${signo(p.bono)}) · ${cierre}`;
      } else if (p.tipo === "dado_golpe") {
        // Lo cura a él: el DM lo ve en sus PV del próximo turno, no hace falta despertarlo.
        avisarDm = false;
        const suyos = dadosDe(pj as never);
        // Con multiclase, el dado es de la clase que lo tenga libre; si no queda ninguno así, gastarDadoDeGolpe avisa.
        const libre = suyos.find((d) => d.caras === p.caras && d.usados < d.total) ?? suyos[0]!;
        const r = gastarDadoDeGolpe(vidaDe(pj), libre, p.bono, rng);
        const cancion = p.cancion && r.vida.estado !== "muerto" ? entero(rng, 1, p.cancion) : 0;
        dados = [
          { caras: libre.caras, valor: r.dado },
          ...(cancion ? [{ caras: p.cancion!, valor: cancion }] : []),
        ];
        const vida = cancion ? curar(r.vida, cancion) : r.vida;
        await guardarVida(c, pj.id, vida);
        const quedan = guardarDados(pj as never, gastarDado(suyos, p.caras));
        await tx`update personaje set dados_golpe_usados = ${quedan.dados_golpe_usados},
          otras_clases = ${tx.json(quedan.otras_clases as never)} where id = ${pj.id}`;
        detalle = `dado de golpe (d${p.caras}${signo(p.bono)}): recupera ${r.curado + cancion} PV${cancion ? ` (${cancion} por la canción de descanso)` : ""}, queda con ${vida.pv} de ${vida.pvMax}`;
      } else if (p.tipo === "dado") {
        const t = tirar(p.dados, rng);
        const total = Math.max(0, t.total);
        dados = t.dados;
        if (p.cura) {
          // Cura (el segundo aliento): no hace falta despertar al DM, lo ve en los PV.
          avisarDm = false;
          const [o] =
            await tx`select * from personaje where id = ${p.cura} and estado <> 'muerto' for update`;
          if (!o) throw new ErrorHerramienta("ese personaje ya no está");
          const v = curar(vidaDe(o), total);
          await guardarVida(c, o.id, v);
          detalle = `${p.motivo} (${p.dados}): ${o.nombre} recupera ${v.pv - o.pv_actual} PV, queda con ${v.pv} de ${v.pvMax}`;
        } else detalle = `${p.motivo} (${p.dados}): ${total}`;
      } else if (p.tipo === "concentracion") {
        const d = tirarD20(p.bono, p.modo, rng, afortunado);
        exito = d.total >= p.cd;
        dado20 = d.natural;
        dados = dadosD20(d.d20, d.natural);
        // Si la mantiene, el DM no tiene nada que narrar; si la pierde, el conjuro se corta.
        avisarDm = !exito;
        if (!exito) {
          await tx`update personaje set concentracion = null where id = ${t.personaje_id}`;
          // Las otras que esperaban por el mismo conjuro ya no hacen falta.
          await tx`update tirada set estado = 'cancelada', updated_at = now()
            where personaje_id = ${t.personaje_id} and tipo = 'concentracion' and estado in ('pendiente', 'espera')`;
        }
        detalle = `concentración en ${p.conjuro}: ${d.total} contra ${p.cd} (${dado(d.d20)}, ${signo(p.bono)}) · ${exito ? "la mantiene" : `la pierde: se termina ${p.conjuro}`}`;
      } else if (p.tipo === "concurso") {
        const d = tirarD20(p.bono, p.modo, rng, afortunado);
        const r = await resolverConcurso(c, pj, p, d.total);
        exito = r.exito;
        dado20 = d.natural;
        dados = dadosD20(d.d20, d.natural);
        detalle = `${p.nombre}: ${d.total} (${dado(d.d20)}, ${signo(p.bono)}) contra ${p.contraTexto} · ${r.texto}`;
      } else if (p.tipo === "iniciativa") {
        const d = tirarD20(p.bono, p.modo, rng, afortunado);
        dado20 = d.natural;
        dados = dadosD20(d.d20, d.natural);
        const r = await tirarSuIniciativa(c, pj.id, d.total);
        // El DM sigue recién cuando tiraron todos.
        avisarDm = r !== null;
        detalle = `iniciativa: ${d.total} (${dado(d.d20)}, ${signo(p.bono)})${r ? ` · Orden: ${r.orden.join(", ")} · Empieza ${r.primero}` : ""}`;
      } else if (p.tipo === "muerte") {
        const r = tirarSalvacionMuerte(vidaDe(pj), rng, pj.modo_muerte, { ...p, afortunado });
        if (r.natural === null) throw new ErrorHerramienta("ya no te hace falta la salvación de muerte.");
        await guardarVida(c, pj.id, r.vida);
        const v = r.vida;
        exito = r.natural === 20 || (r.natural !== 1 && r.total >= 10);
        dado20 = r.natural;
        dados = dadosD20(r.d20, r.natural);
        const queda =
          v.estado === "consciente"
            ? "¡vuelve en sí con 1 PV y juega su turno!"
            : v.estado === "muerto"
              ? "tercer fallo: muere"
              : estaEstable(v)
                ? `${exito ? "tercer éxito" : "tercer fallo, pero no muere"}: queda estable, inconsciente`
                : `lleva ${v.exitos} de 3 éxitos y ${v.fallos} de 3 fallos`;
        detalle = `salvación de muerte: ${r.total} (${dado(r.d20)}) · ${exito ? "éxito" : r.natural === 1 ? "fallo doble" : "fallo"} · ${queda}`;
      } else if (p.tipo === "salvacion") {
        const d = tirarD20(p.bono, p.modo, rng, afortunado);
        exito = d.total >= p.cd;
        dado20 = d.natural;
        dados = dadosD20(d.d20, d.natural);
        const tirado = Math.max(0, tirar(p.danio, rng).total);
        const r = await daniarPersonaje(c, pj, exito ? Math.floor(tirado / 2) : tirado, p.tipoDanio);
        const { vida: v, danio } = r;
        const queda = v.estado === "consciente" ? `le quedan ${v.pv} de ${v.pvMax} PV` : `queda ${v.estado}`;
        const fin = await revisarFinDelCombate(c);
        detalle = `${p.nombre} contra ${p.contra}: ${d.total} contra ${p.cd} (${dado(d.d20)}, ${signo(p.bono)}) · ${exito ? "la pasa: la mitad del daño" : "fallo"} · ${danio} de daño ${p.tipoDanio}, ${queda}${r.volvio ? ` · pierde la forma de ${r.volvio}` : ""}${fin ? " · cayeron todos los personajes" : ""}`;
      } else {
        const r = await tirarDanioPedido(
          c,
          p,
          extras.map((x) => ({ por: x.texto.replace(/ \(.*| con un espacio.*/, ""), dados: x.dados })),
        );
        if (espacio) {
          gastarEspacio(espacio);
          await tx`update personaje set espacios_conjuro = ${tx.json(espacios)} where id = ${pj.id}`;
        }
        // Lo que es una vez por turno queda marcado en este turno.
        const unaVez = extras.filter((x) => UNA_VEZ_POR_TURNO.includes(x.id));
        if (unaVez.length && r.turno) {
          const ef = efectosDe(pj);
          ef.una_vez = { ...ef.una_vez, ...Object.fromEntries(unaVez.map((x) => [x.id, r.turno!])) };
          await guardarEfectos(c, pj.id, ef);
        }
        // Bendición del oscuro (brujo infernal): al tumbar a un enemigo gana PV temporales.
        let bendicion = 0;
        if (r.estado === "caído" && enClase(pj as never, "brujo").srd) {
          bendicion = Math.max(1, modificador(pj.car) + enClase(pj as never, "brujo").nivel);
          await guardarVida(c, pj.id, darPvTemporales(vidaDe(pj), bendicion));
        }
        const fin = !r.fin
          ? ""
          : r.fin.resultado === "victoria"
            ? ` · ¡Ganaron el combate! ${r.fin.xp_por_personaje} XP cada uno`
            : " · cayeron todos los personajes";
        const queda = r.estado === "caído" ? "cae" : `queda ${r.estado}`;
        golpe = {
          objetivo: p.objetivo,
          con: p.con ?? null,
          total: r.danio,
          tipo: p.tipoDanio,
          critico: p.critico,
          partes: r.partes,
          defensa: r.defensa,
          queda,
        };
        detalle = `daño a ${p.objetivo}${p.con ? ` con ${p.con}` : ""}: ${r.danio} ${p.tipoDanio} (${p.critico ? "¡crítico, doble de dados! " : ""}${cuentaDanio(r.partes)})${r.defensa ? ` · ${r.defensa}` : ""} · ${queda}${r.fase ? ` · ¡${r.fase}!` : ""}${bendicion ? ` · gana ${bendicion} PV temporales` : ""}${fin}`;
      }
    } catch (e) {
      if (!(e instanceof ErrorHerramienta || e instanceof ErrorReglas)) throw e;
      await tx`update tirada set estado = 'cancelada', updated_at = now() where id = ${t.id}`;
      return { campaniaId: t.campania_id, avisarDm: false, aviso: `Esa tirada ya no vale: ${e.message}` };
    }

    if (bardica) {
      const ef = efectosDe(pj);
      delete ef.inspiracion_bardica;
      await guardarEfectos(c, pj.id, ef);
    }
    detalle += bardica;
    if (conInspiracion) detalle += " · con inspiración";
    // Pedida en un turno privado: el resultado solo lo ven el jugador y el DM.
    const para = (t.datos as { para?: string }).para ?? null;
    await tx`insert into evento (campania_id, tipo, actor, datos) values (${t.campania_id}, 'tiro', ${t.personaje_id},
      ${tx.json({ texto: `${t.nombre} tiró ${detalle}`, exito, dado: dado20, dados, golpe, pedido: p, ...(para && { para }) } as never)})`;
    if (avisarDm)
      await tx`insert into mensaje (campania_id, autor_tipo, personaje_id, destinatario_id, contenido)
        values (${t.campania_id}, 'jugador', ${t.personaje_id}, ${para}, ${`Tiré ${detalle}`})`;
    return { campaniaId: t.campania_id, avisarDm };
  });
}
