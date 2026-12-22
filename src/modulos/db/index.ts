// Acceso a datos del servidor: conexión directa a Postgres (transacciones reales) y cliente de Supabase con la sesión.
import "server-only";
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import postgres from "postgres";

type Sql = ReturnType<typeof postgres>;
// En desarrollo Next recarga los módulos: se guarda la conexión en globalThis para no abrir una por recarga.
const global = globalThis as { sqlDndIa?: Sql };

/** Postgres directo. Saltea RLS: cada función que lo use tiene que chequear permisos. */
export function db(): Sql {
  if (global.sqlDndIa) return global.sqlDndIa;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DATABASE_URL (ver .env.example).");
  // prepare: false porque el pooler de Supabase en modo transacción no admite sentencias preparadas.
  // max_pipeline: 1 porque Supavisor anterior a 2.10 pierde las respuestas de las consultas encadenadas y la mesa
  // se cuelga. query_timeout (segundos): si igual se pierde una, falla rápido en vez de esperar para siempre.
  // idle_timeout: en Vercel la instancia queda congelada entre pedidos; se sueltan las conexiones ociosas para
  // no acaparar las del pooler. connect_timeout: si el pooler está saturado, falla rápido en vez de colgar el pedido.
  global.sqlDndIa = postgres(url, {
    prepare: false,
    max: 5,
    max_pipeline: 1,
    query_timeout: 20,
    idle_timeout: 20,
    connect_timeout: 10,
  });
  return global.sqlDndIa;
}

/** Cliente de Supabase con la sesión del jugador (cookies). Solo para auth del lado del servidor. */
export async function supabaseServidor() {
  const almacen = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => almacen.getAll(),
        setAll(lista) {
          // En un Server Component no se pueden escribir cookies; el proxy ya refresca la sesión.
          try {
            for (const { name, value, options } of lista) almacen.set(name, value, options);
          } catch {}
        },
      },
    },
  );
}

/** Quién es el navegador (`usuario`, la sesión de Supabase) y qué cuenta usa (`perfil`): la suya u otra con su código. */
export interface Identidad {
  usuario: string;
  perfil: string;
}

async function conPerfil(usuario: string): Promise<Identidad> {
  const [a] = await db()`select perfil_id from acceso where usuario_id = ${usuario}`;
  return { usuario, perfil: (a?.perfil_id as string | undefined) ?? usuario };
}

export async function identidad(): Promise<Identidad | null> {
  // getUser() mira el reloj (vencimiento del token): con Cache Components eso no puede ir al prerender.
  await io();
  const { data } = await (await supabaseServidor()).auth.getUser();
  return data.user ? conPerfil(data.user.id) : null;
}

/** Id del jugador con sesión, o null. */
export async function idJugador(): Promise<string | null> {
  return (await identidad())?.perfil ?? null;
}

/** El jugador; si no tiene sesión, entra como anónimo. Solo en Server Actions (escribe cookies). */
export async function entrarComoJugador(): Promise<Identidad> {
  const supabase = await supabaseServidor();
  const { data } = await supabase.auth.getUser();
  if (data.user) return conPerfil(data.user.id);
  // shortcut: el tope de entradas anónimas por IP es el de Supabase (30/hora); sumar captcha si se publica abierto.
  const nuevo = await supabase.auth.signInAnonymously();
  if (nuevo.error || !nuevo.data.user) throw new Error(`No se pudo entrar: ${nuevo.error?.message}`);
  return { usuario: nuevo.data.user.id, perfil: nuevo.data.user.id };
}
