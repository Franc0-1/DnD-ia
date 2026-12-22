import { db } from "@/modulos/db";
import { ErrorImportacion } from "./pdf";

/** El navegador la manda de 512 × 512: con esto sobra. La base tampoco acepta más. */
export const MAX_BYTES_FOTO = 300_000;

/** Un JPEG de verdad: así empieza (FF D8 FF) y así termina (FF D9), diga lo que diga el navegador. */
export const esJpeg = (b: Uint8Array) =>
  b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff && b.at(-2) === 0xff && b.at(-1) === 0xd9;

/** Cambia la foto del personaje de este jugador en esa sala; null la saca y vuelve el dibujo de su clase. */
export async function cambiarFoto(perfilId: string, codigoSala: string, foto: Uint8Array | null) {
  if (foto && foto.length > MAX_BYTES_FOTO) throw new ErrorImportacion("Esa foto pesa demasiado.");
  if (foto && !esJpeg(foto)) throw new ErrorImportacion("Ese archivo no es una foto.");
  await db().begin(async (tx) => {
    const [p] = await tx`select p.id, p.campania_id, p.nombre from personaje p
      join campania c on c.id = p.campania_id
      where c.codigo_sala = ${codigoSala} and c.deleted_at is null
        and p.perfil_id = ${perfilId} and p.estado <> 'muerto' for update of p`;
    if (!p) throw new ErrorImportacion("Todavía no tenés personaje en esta sala.");
    await tx`delete from retrato where personaje_id = ${p.id}`;
    const [nueva] = foto
      ? await tx`insert into retrato (personaje_id, imagen) values (${p.id}, ${Buffer.from(foto)}) returning id`
      : [];
    await tx`update personaje set foto = ${nueva?.id ?? null} where id = ${p.id}`;
    // El evento avisa a las otras pantallas, que recargan y la ven.
    await tx`insert into evento (campania_id, tipo, actor, datos) values (${p.campania_id}, 'foto', ${p.id}, '{}')`;
  });
}

/** La imagen, si quien la pide es de la misma sala. */
export async function leerFoto(perfilId: string, id: string): Promise<Uint8Array | null> {
  const [f] = await db()`select r.imagen from retrato r
    join personaje p on p.id = r.personaje_id
    join miembro m on m.campania_id = p.campania_id and m.perfil_id = ${perfilId}
    where r.id = ${id}`;
  return f?.imagen ?? null;
}

/** La historia del personaje, escrita por su jugador. */
export async function guardarHistoria(perfilId: string, codigoSala: string, historia: string) {
  const r = await db()`update personaje p set historia = ${historia || null} from campania c
    where c.id = p.campania_id and c.codigo_sala = ${codigoSala} and c.deleted_at is null
      and p.perfil_id = ${perfilId} and p.estado <> 'muerto'`;
  if (r.count === 0) throw new ErrorImportacion("Todavía no tenés personaje en esta sala.");
}
