import { createBrowserClient } from "@supabase/ssr";
import type { RealtimeChannel, RealtimeChannelOptions } from "@supabase/supabase-js";

/**
 * Abre el canal privado de la sala (la policy de realtime.messages solo deja entrar a miembros) con la
 * sesión ya cargada: si se suscribe antes, con una sesión recién creada entra sin token y Realtime lo
 * rechaza. `armar` agrega los eventos y suscribe. Devuelve cómo cerrarlo.
 */
export function abrirCanalSala(
  campaniaId: string,
  config: Omit<NonNullable<RealtimeChannelOptions["config"]>, "private">,
  armar: (canal: RealtimeChannel) => void,
) {
  const supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
  let canal: RealtimeChannel | null = null;
  let cerrado = false;
  void supabase.auth.getSession().then(async ({ data }) => {
    await supabase.realtime.setAuth(data.session?.access_token ?? null);
    if (cerrado) return;
    canal = supabase.channel(`sala:${campaniaId}`, { config: { ...config, private: true } });
    armar(canal);
  });
  return () => {
    cerrado = true;
    if (canal) void supabase.removeChannel(canal);
  };
}
