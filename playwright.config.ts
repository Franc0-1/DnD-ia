import { defineConfig } from "@playwright/test";

// e2e contra la app compilada y la base local de Supabase (npx supabase start), con el DM de ensayo.
const PUERTO = 3100;

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  // shortcut: usa el Edge instalado en vez de bajar Chromium, cuando corra en CI se pasa a chromium.
  use: { baseURL: `http://localhost:${PUERTO}`, channel: "msedge", trace: "retain-on-failure" },
  webServer: {
    command: `npx next build && npx next start -p ${PUERTO}`,
    url: `http://localhost:${PUERTO}`,
    env: { DM_ENSAYO: "1" },
    timeout: 300_000,
    reuseExistingServer: false,
  },
});
