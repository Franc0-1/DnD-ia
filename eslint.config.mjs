import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Fronteras entre módulos (ver docs/ARQUITECTURA.md): cada módulo se usa solo por su index.ts.
const soloPorIndex = {
  group: ["@/modulos/*/*", "**/modulos/*/*"],
  message: "Importá el módulo por su index (ej. '@/modulos/reglas'), no sus archivos internos.",
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/modulos/**"],
    rules: { "no-restricted-imports": ["error", { patterns: [soloPorIndex] }] },
  },
  {
    // Dentro de un módulo se usan imports relativos; hacia otros módulos, solo su index.
    files: ["src/modulos/**/*.{ts,tsx}"],
    rules: { "no-restricted-imports": ["error", { patterns: [soloPorIndex, { group: ["../../*"], message: "Para otro módulo usá '@/modulos/<nombre>'." }] }] },
  },
  {
    // El motor de reglas es puro: nada de IO, base de datos, IA ni framework.
    files: ["src/modulos/reglas/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            soloPorIndex,
            { group: ["@/modulos/*", "!@/modulos/reglas"], message: "reglas no depende de otros módulos." },
            { group: ["next", "next/*", "react", "node:*", "fs", "@anthropic-ai/*", "@supabase/*", "drizzle-orm*", "postgres"], message: "reglas debe ser puro (sin IO)." },
          ],
        },
      ],
      "no-restricted-globals": ["error", { name: "fetch", message: "reglas debe ser puro (sin IO)." }],
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "docs/db/der/**"]),
]);

export default eslintConfig;
