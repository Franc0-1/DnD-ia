// La voz del DM contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearSala, guardarPerfil, unirseASala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { audioDeMensaje, type Sintetizar } from "./voz";

describe.skipIf(!process.env.DATABASE_URL)("voz del DM (base real)", () => {
  const ana = crypto.randomUUID();
  const ajeno = crypto.randomUUID();
  const beto = crypto.randomUUID();
  let codigo = "";
  let campania = "";
  const contador = () => {
    const pedidos: string[] = [];
    const sintetizar: Sintetizar = async (ssml) => {
      pedidos.push(ssml);
      await new Promise((r) => setTimeout(r, 150));
      return new Uint8Array([1, 2, 3]);
    };
    return { pedidos, sintetizar };
  };
  const mensaje = async (autor: string, contenido: string, destinatario: string | null = null) =>
    (
      await db()`insert into mensaje (campania_id, autor_tipo, contenido, destinatario_id)
        values (${campania}, ${autor}, ${contenido}, ${destinatario}) returning id`
    )[0]!.id as string;

  beforeAll(async () => {
    await guardarPerfil(ana, "Ana");
    await guardarPerfil(ajeno, "Ajeno");
    await guardarPerfil(beto, "Beto");
    codigo = await crearSala({ perfilId: ana, nombre: "Voz", modoMuerte: "suave" });
    campania = (await db()`select id from campania where codigo_sala = ${codigo}`)[0]!.id;
  });

  afterAll(async () => {
    await db()`delete from campania where codigo_sala = ${codigo}`;
    await db()`delete from perfil where id in (${ana}, ${ajeno}, ${beto})`;
  });

  it("arma el audio una sola vez aunque lo pidan varias pantallas a la vez", async () => {
    const id = await mensaje("dm", "La puerta cruje.\nBrenna: «Pasen.»");
    const azure = contador();
    const audios = await Promise.all([1, 2, 3].map(() => audioDeMensaje(ana, id, azure.sintetizar)));
    expect(audios.map((a) => [...a!])).toEqual([
      [1, 2, 3],
      [1, 2, 3],
      [1, 2, 3],
    ]);
    expect(azure.pedidos).toHaveLength(1);
    expect(azure.pedidos[0]).toContain("es-AR-TomasNeural");
    await audioDeMensaje(ana, id, azure.sintetizar);
    expect(azure.pedidos).toHaveLength(1); // la segunda vez sale de la base
  });

  it("no se lo da a quien no es de la sala, ni lo que no es del DM, ni un secreto de otro", async () => {
    const azure = contador();
    const delDm = await mensaje("dm", "Llueve.");
    const deJugador = await mensaje("jugador", "Miro el muelle.");
    // Beto es de la sala y tiene personaje: lo secreto para él no es para Ana.
    await unirseASala(beto, codigo);
    const [suyo] = await db()`insert into personaje (campania_id, perfil_id, nombre, raza, clase,
        fue, des, con, intel, sab, car, pv_max, pv_actual, ca, origen)
      values (${campania}, ${beto}, 'Beto', 'humano', 'guerrero', 10, 10, 10, 10, 10, 10, 10, 10, 10, 'manual')
      returning id`;
    const secreto = await mensaje("dm", "Solo para Beto.", suyo!.id);
    expect(await audioDeMensaje(ajeno, delDm, azure.sintetizar)).toBeNull();
    expect(await audioDeMensaje(ana, deJugador, azure.sintetizar)).toBeNull();
    expect(await audioDeMensaje(ana, "no-es-un-id", azure.sintetizar)).toBeNull();
    expect(await audioDeMensaje(ana, secreto, azure.sintetizar)).toBeNull();
    expect(await audioDeMensaje(beto, secreto, azure.sintetizar)).not.toBeNull();
    expect(azure.pedidos).toHaveLength(1); // solo el de Beto
  });

  it("si Azure falla, devuelve null y deja que se vuelva a intentar", async () => {
    const id = await mensaje("dm", "Truena.");
    const falla: Sintetizar = async () => {
      throw new Error("sin servicio");
    };
    expect(await audioDeMensaje(ana, id, falla)).toBeNull();
    const azure = contador();
    expect(await audioDeMensaje(ana, id, azure.sintetizar)).not.toBeNull();
    expect(azure.pedidos).toHaveLength(1);
  });
});
