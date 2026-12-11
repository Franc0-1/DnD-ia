import "server-only";
import { ErrorSala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import {
  aplicarDanio,
  ErrorReglas,
  gastarDadoDeGolpe,
  rngDelSistema,
  tirar,
  tirarD20,
  type ModoMuerte,
  type Rng,
} from "@/modulos/reglas";
import { revisarFinDelCombate, tirarAtaque, tirarDanioPedido } from "./combate";
import {
  ErrorHerramienta,
  guardarVida,
  personaje,
  signo,
  vidaDe,
  type Contexto,
  type Pedido,
} from "./herramienta";

const dado = (d20: number[]) => (d20.length === 1 ? `dado ${d20[0]}` : `dados ${d20.join(" y ")}`);

/**
 * El jugador toca "Tirar": el servidor tira la tirada que le pidió el DM, la deja en el registro (la ve toda la
 * mesa) y, si el DM tiene que narrar el resultado, la manda como mensaje del jugador para el próximo turno.
 * Un ataque que pega no avisa al DM: falta el daño, y el DM narra los dos juntos.
 * `aviso`: la tirada ya no valía (el objetivo cayó, terminó el combate) y se descartó.
 * `conInspiracion`: gasta la inspiración del personaje para tirar con ventaja (con desventaja, se anulan).
 */
export async function tirarPedida(
  perfilId: string,
  codigoSala: string,
  rng: Rng = rngDelSistema,
  conInspiracion = false,
): Promise<{ campaniaId: string; avisarDm: boolean; aviso?: string }> {
  return db().begin(async (tx) => {
    const [t] =
      await tx`select t.id, t.datos, p.id as personaje_id, p.nombre, p.campania_id, p.inspiracion from tirada t
      join personaje p on p.id = t.personaje_id
      join campania c on c.id = p.campania_id
      where c.codigo_sala = ${codigoSala} and c.deleted_at is null and p.perfil_id = ${perfilId}
        and t.estado = 'pendiente'
      for update of t`;
    if (!t) throw new ErrorSala("No tenés ninguna tirada pendiente.");
    await tx`update tirada set estado = 'hecha', updated_at = now() where id = ${t.id}`;
    const c: Contexto = { tx, campaniaId: t.campania_id, rng };
    let p = t.datos as Pedido;
    if (conInspiracion) {
      if (!t.inspiracion) throw new ErrorSala("No tenés inspiración para gastar.");
      if (p.tipo === "danio" || p.tipo === "dado_golpe")
        throw new ErrorSala("La inspiración sirve para pruebas y ataques, no para el daño.");
      if (p.modo === "ventaja") throw new ErrorSala("Esta tirada ya es con ventaja: guardá la inspiración.");
      p = { ...p, modo: p.modo === "desventaja" ? "normal" : "ventaja" };
      await tx`update personaje set inspiracion = false where id = ${t.personaje_id}`;
    }

    let detalle: string;
    let exito: boolean | null = null;
    /** El d20 con el que se quedó (para animarlo en la mesa); null en el daño. */
    let dado20: number | null = null;
    let avisarDm = true;
    try {
      if (p.tipo === "prueba") {
        const d = tirarD20(p.bono, p.modo, rng);
        exito = d.total >= p.cd;
        dado20 = d.natural;
        detalle = `${p.nombre}: ${d.total} contra ${p.cd} (${dado(d.d20)}, ${signo(p.bono)}) · ${exito ? "éxito" : "fallo"}`;
      } else if (p.tipo === "ataque") {
        const r = await tirarAtaque(c, t.personaje_id, p);
        exito = r.impacta;
        dado20 = r.tirada.natural;
        avisarDm = !r.impacta;
        const cierre = r.critico
          ? "¡crítico! Falta tirar el daño"
          : r.impacta
            ? "pega. Falta tirar el daño"
            : "falla";
        detalle = `ataque a ${p.objetivo}: ${r.tirada.total} contra CA ${r.ca} (${dado(r.tirada.d20)}, ${signo(p.bono)}) · ${cierre}`;
      } else if (p.tipo === "dado_golpe") {
        // Lo cura a él: el DM lo ve en sus PV del próximo turno, no hace falta despertarlo.
        avisarDm = false;
        const pj = await personaje(c, t.nombre);
        const dados = { caras: p.caras, total: pj.nivel, usados: pj.dados_golpe_usados };
        const r = gastarDadoDeGolpe(vidaDe(pj), dados, p.bono, rng);
        await guardarVida(c, pj.id, r.vida);
        await tx`update personaje set dados_golpe_usados = ${r.dados.usados} where id = ${pj.id}`;
        detalle = `dado de golpe (d${p.caras}${signo(p.bono)}): recupera ${r.curado} PV, queda con ${r.vida.pv} de ${r.vida.pvMax}`;
      } else if (p.tipo === "salvacion") {
        const d = tirarD20(p.bono, p.modo, rng);
        exito = d.total >= p.cd;
        dado20 = d.natural;
        const tirado = Math.max(0, tirar(p.danio, rng).total);
        const danio = exito ? Math.floor(tirado / 2) : tirado;
        const pj = await personaje(c, t.nombre);
        const v = aplicarDanio(vidaDe(pj), danio, { modo: pj.modo_muerte as ModoMuerte });
        await guardarVida(c, pj.id, v);
        const queda = v.estado === "consciente" ? `le quedan ${v.pv} de ${v.pvMax} PV` : `queda ${v.estado}`;
        const fin = await revisarFinDelCombate(c);
        detalle = `${p.nombre} contra ${p.contra}: ${d.total} contra ${p.cd} (${dado(d.d20)}, ${signo(p.bono)}) · ${exito ? "la pasa: la mitad del daño" : "fallo"} · ${danio} de daño ${p.tipoDanio}, ${queda}${fin ? " · cayeron todos los personajes" : ""}`;
      } else {
        const r = await tirarDanioPedido(c, p);
        const fin = !r.fin
          ? ""
          : r.fin.resultado === "victoria"
            ? ` · ¡Ganaron el combate! ${r.fin.xp_por_personaje} XP cada uno`
            : " · cayeron todos los personajes";
        detalle = `daño a ${p.objetivo}: ${r.danio} ${p.tipoDanio} (${p.danio}${p.critico ? ", crítico" : ""}) · ${r.estado === "caído" ? "cae" : `queda ${r.estado}`}${r.fase ? ` · ¡${r.fase}!` : ""}${fin}`;
      }
    } catch (e) {
      if (!(e instanceof ErrorHerramienta || e instanceof ErrorReglas)) throw e;
      await tx`update tirada set estado = 'cancelada', updated_at = now() where id = ${t.id}`;
      return { campaniaId: t.campania_id, avisarDm: false, aviso: `Esa tirada ya no vale: ${e.message}` };
    }

    if (conInspiracion) detalle += " · con inspiración";
    // Pedida en un turno privado: el resultado solo lo ven el jugador y el DM.
    const para = (t.datos as { para?: string }).para ?? null;
    await tx`insert into evento (campania_id, tipo, actor, datos) values (${t.campania_id}, 'tiro', ${t.personaje_id},
      ${tx.json({ texto: `${t.nombre} tiró ${detalle}`, exito, dado: dado20, pedido: p, ...(para && { para }) } as never)})`;
    if (avisarDm)
      await tx`insert into mensaje (campania_id, autor_tipo, personaje_id, destinatario_id, contenido)
        values (${t.campania_id}, 'jugador', ${t.personaje_id}, ${para}, ${`Tiré ${detalle}`})`;
    return { campaniaId: t.campania_id, avisarDm };
  });
}
