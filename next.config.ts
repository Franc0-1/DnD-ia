import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // Para probar con dos jugadores en un navegador: localhost y 127.0.0.1 tienen cookies (sesiones) separadas.
  allowedDevOrigins: ["127.0.0.1"],
  experimental: {
    // Hojas de personaje en PDF de hasta 4 MB (más el sobre del formulario). Vercel corta en 4,5 MB.
    serverActions: { bodySizeLimit: "4.2mb" },
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
