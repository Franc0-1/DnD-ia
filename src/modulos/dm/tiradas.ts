import "server-only";
import { ErrorSala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { rngDelSistema, tirarD20, type Rng } from "@/modulos/reglas";
import { tirarAtaque, tirarDanioPedido } from "./combate";
import { ErrorHerramienta, signo, type Contexto, type Pedido } from "./herramienta";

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
      if (p.tipo === "danio")
        throw new ErrorSala("La inspiración sirve para pruebas y ataques, no para el daño.");
      if (p.modo === "ventaja") throw new ErrorSala("Esta tirada ya es con ventaja: guardá la inspiración.");
      p = { ...p, modo: p.modo === "desventaja" ? "normal" : "ventaja" };
      await tx`update personaje set inspiracion = false where id = ${t.personaje_id}`;
    }

    let detalle: string;
    let exito: boolean | null = null;
    let avisarDm = true;
    try {
      if (p.tipo === "prueba") {
        const d = tirarD20(p.bono, p.modo, rng);
        exito = d.total >= p.cd;
        detalle = `${p.nombre}: ${d.total} contra ${p.cd} (${dado(d.d20)}, ${signo(p.bono)}) · ${exito ? "éxito" : "fallo"}`;
      } else if (p.tipo === "ataque") {
        const r = await tirarAtaque(c, t.personaje_id, p);
        exito = r.impacta;
        avisarDm = !r.impacta;
        const cierre = r.critico
          ? "¡crítico! Falta tirar el daño"
          : r.impacta
            ? "pega. Falta tirar el daño"
            : "falla";
        detalle = `ataque a ${p.objetivo}: ${r.tirada.total} contra CA ${r.ca} (${dado(r.tirada.d20)}, ${signo(p.bono)}) · ${cierre}`;
      } else {
        const r = await tirarDanioPedido(c, p);
        const fin = !r.fin
          ? ""
          : r.fin.resultado === "victoria"
            ? ` · ¡Ganaron el combate! ${r.fin.xp_por_personaje} XP cada uno`
            : " · cayeron todos los personajes";
        detalle = `daño a ${p.objetivo}: ${r.danio} ${p.tipoDanio} (${p.danio}${p.critico ? ", crítico" : ""}) · ${r.estado === "caído" ? "cae" : `queda ${r.estado}`}${fin}`;
      }
    } catch (e) {
      if (!(e instanceof ErrorHerramienta)) throw e;
      await tx`update tirada set estado = 'cancelada', updated_at = now() where id = ${t.id}`;
      return { campaniaId: t.campania_id, avisarDm: false, aviso: `Esa tirada ya no vale: ${e.message}` };
    }

    if (conInspiracion) detalle += " · con inspiración";
    // Pedida en un turno privado: el resultado solo lo ven el jugador y el DM.
    const para = (t.datos as { para?: string }).para ?? null;
    await tx`insert into evento (campania_id, tipo, actor, datos) values (${t.campania_id}, 'tiro', ${t.personaje_id},
      ${tx.json({ texto: `${t.nombre} tiró ${detalle}`, exito, pedido: p, ...(para && { para }) } as never)})`;
    if (avisarDm)
      await tx`insert into mensaje (campania_id, autor_tipo, personaje_id, destinatario_id, contenido)
        values (${t.campania_id}, 'jugador', ${t.personaje_id}, ${para}, ${`Tiré ${detalle}`})`;
    return { campaniaId: t.campania_id, avisarDm };
  });
}
