# Sistema de diseño: Pergamino

Elegido el 2026-12-09 entre tres alternativas ([alternativas-panel.html](alternativas-panel.html)). La mesa se lee como un libro de aventuras: la narración es la protagonista y el mapa acompaña. Es claro para que se vea bien en un televisor de día cuando juegan todos juntos.

Los tokens viven en [src/app/globals.css](../../src/app/globals.css) (`@theme` de Tailwind 4). En los componentes se usan por nombre (`bg-papel`, `text-lacre`, `font-narracion`), nunca con hex sueltos.

## Colores

Contraste medido (WCAG) sobre `pergamino` / `papel`:

| Token         | Valor         | Uso                                | Contraste   |
| ------------- | ------------- | ---------------------------------- | ----------- |
| `pergamino`   | `#efe4cc`     | Fondo                              | —           |
| `papel`       | `#f8f1df`     | Tarjetas                           | —           |
| `papel-2`     | `#f3e9d2`     | Botones secundarios, filas         | —           |
| `tinta`       | `#2b1d12`     | Texto                              | 12,9 / 14,5 |
| `tinta-suave` | `#6b5845`     | Texto secundario                   | 5,4 / 6,0   |
| `lacre`       | `#8b1e1e`     | Acento, botón Hablar, turno actual | 7,2 / 8,1   |
| `sobre-lacre` | `#fff7ed`     | Texto sobre `lacre`                | 8,6         |
| `cuero`       | `#5b4636`     | Fichas de jugadores                | 7,0 / 7,9   |
| `oro`         | `#8a5a0f`     | Detalles                           | 4,7 / 5,3   |
| `vida`        | `#2f6a2b`     | Barra de PV                        | 5,2 / 5,8   |
| `enemigo`     | `#b42318`     | Fichas y bordes de enemigos        | 5,2 / 5,8   |
| `linea`       | tinta al 18 % | Bordes                             | —           |

El dorado y el verde originales de la maqueta (`#b7791f`, `#3f7d3a`) no llegaban a 4,5 y se oscurecieron.

## Tipografía

| Token            | Fuente                | Uso                                                  |
| ---------------- | --------------------- | ---------------------------------------------------- |
| `font-titulo`    | Crimson Pro           | Títulos, nombres de personajes, capítulos            |
| `font-narracion` | Newsreader            | Lo que narra el DM (pensada para leer textos largos) |
| `font-sans`      | Atkinson Hyperlegible | Todo lo demás: botones, fichas, números              |

Se cargan con `next/font/google` en el layout. Texto base de 16 px como mínimo; la narración, de 20 px para arriba en la pantalla de la mesa.

## Reglas

- Botones y zonas táctiles de 44 × 44 px como mínimo; el botón **Hablar**, de 72 px de alto y a todo el ancho.
- Íconos SVG (Lucide), nunca emojis. Los decorativos con `aria-hidden`, y los botones de solo ícono con `aria-label`.
- El color nunca es la única señal: los enemigos llevan además un ícono de espadas, y el turno actual un texto.
- Se respeta "reducir movimiento" (en `globals.css`).
- Mensajes secretos del DM: borde punteado en `lacre` y la etiqueta "Solo para vos".

## Pendiente

- Un modo oscuro, si hace falta jugar de noche, como variante de estos mismos tokens.
- Las imágenes de escena reales (la maqueta usa un dibujo provisorio).
