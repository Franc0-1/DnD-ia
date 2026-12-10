import { audioDeMensaje, hayAzure } from "@/modulos/dm";
import { idJugador } from "@/modulos/db";

/** El audio (mp3) de una narración del DM con la voz de Azure. 204 (sin contenido) si no hay Azure: la pantalla usa la del navegador. */
export async function GET(_req: Request, ctx: RouteContext<"/voz/[mensaje]">) {
  if (!hayAzure()) return new Response(null, { status: 204 });
  const perfil = await idJugador();
  if (!perfil) return new Response(null, { status: 401 });
  const audio = await audioDeMensaje(perfil, (await ctx.params).mensaje);
  if (!audio) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(audio), {
    headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=86400" },
  });
}
