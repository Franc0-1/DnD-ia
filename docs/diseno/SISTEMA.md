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

## La mesa

Sigue la maqueta B y ocupa justo el alto de la pantalla. La página no tiene scroll: cada columna tiene el suyo. La barra de arriba es de cuero oscuro y queda fija: Menú principal, Sala, Mesa y Mi ficha (la pantalla actual, marcada con una raya dorada), el nombre de la campaña y, a la derecha, tu personaje con su retrato.

En la compu, desde 1280 px, hay tres columnas:

- **La página del libro.** Arriba, en tarjetas, la iniciativa (cada uno con su retrato y su barra de PV) y el título de la escena con la misión, sobre un pueblo dibujado a pluma. La narración va en su propia página de papel; lo que el DM marca en **negrita** se ve en negrita (y no se lee el asterisco). En el medio, lo que narra el DM (los últimos 20 mensajes; lo anterior, en la crónica), en Newsreader de 21 px con interlineado 1,6. Abajo, lo último que dijeron tres jugadores, en tarjetas, como en la maqueta.
- **El costado.** Tiene el mapa (marco de pergamino, tonos gastados, rosa de los vientos y un botón para verlo grande), el grupo con sus retratos y el botón «Proponer votación». En combate con grilla, la grilla reemplaza al mapa y la columna se ensancha. Al pie hay botones que abren ventanas: Voz del DM, Personajes, Facciones y Tiradas.
- **Tu panel.** Es el celular de la maqueta. Arriba van los PV, la CA y la iniciativa. Abajo, siempre a la vista, «¿Qué hace tu personaje?» con Hablar. Lo del medio (tiradas pedidas, secretos, ideas, habilidades, ataques e inventario) tiene su propio scroll.

En el celu y la tablet (menos de 1280 px) se ve una cosa por vez, con una barra de cuero abajo: Historia, Mapa, Ficha, Grupo y Dados (ícono y nombre, la activa en dorado). Hablar va al pie de la Historia, como un chat, con los dados sueltos debajo; en la compu va al pie de tu panel. Arriba, en vez de los enlaces, una flecha para volver y «Mesa: nombre de la campaña».

Los dados (`Dado` en `dado.tsx`, del d4 al d20, cada uno con su forma) se tiran sobre la mesa: entran girando de costado, rebotan dos veces con su sombra, los números frenan y caen derechos en 1,2 s. Al caer: el máximo en dorado con el número oscuro (y un destello en el 20 natural), el 1 natural tiembla en rojo, y un aro verde o rojo si salió o no. El total se muestra recién cuando el dado cae. Con «reducir movimiento», quietos. La tirada que te toca aparece sola al pie, con el dado grande como botón; los dados libres se arman en una bandeja.

## Reglas

- Botones y zonas táctiles de 44 × 44 px como mínimo; el botón **Hablar**, de 72 px de alto y a todo el ancho.
- Íconos SVG (Lucide), nunca emojis. Los decorativos con `aria-hidden`, y los botones de solo ícono con `aria-label`.
- Los retratos son la foto que subió cada jugador o, si no hay, el muñeco de pixel art de su clase (Tiny Dungeon), en un medallón; los enemigos, una calavera.
- El color nunca es la única señal: los enemigos llevan además una calavera, y el turno actual un texto.
- Se respeta "reducir movimiento" (en `globals.css`).
- Mensajes secretos del DM: borde punteado en `lacre` y la etiqueta "Solo para vos".

## Pendiente

- Un modo oscuro, si hace falta jugar de noche, como variante de estos mismos tokens.
- Las imágenes de escena reales (la maqueta usa un dibujo provisorio).
