import { z } from "zod";
import { idJugador } from "@/modulos/db";
import { leerFoto } from "@/modulos/personajes";

/** La foto de un personaje, para los de su sala. Cada foto nueva tiene otro id: esta se puede guardar siempre. */
export async function GET(_req: Request, ctx: RouteContext<"/retrato/[id]">) {
  const perfil = await idJugador();
  if (!perfil) return new Response(null, { status: 401 });
  const id = z.uuid().safeParse((await ctx.params).id);
  const foto = id.success ? await leerFoto(perfil, id.data) : null;
  if (!foto) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(foto), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
