# dnd-ia — D&D 5e con DM de IA

Juego web para jugar D&D 5e con amigos que no saben jugar. Una IA hace de DM, cada jugador tiene su panel, y todo el mundo se genera al azar.

## Principio central

**La IA narra, el código aplica las reglas.** El DM nunca toca números: llama herramientas (`tirar_dados`, `aplicar_daño`, `dar_objeto`, `pedir_tirada`, `iniciar_combate`, ...) y el código las ejecuta y actualiza los paneles. Así las reglas son consistentes y las tiradas confiables.

## Decisiones

| Tema | Decisión |
|---|---|
| Jugadores | 6+, cada uno en su casa o todos juntos, desde PC o celular |
| Idioma | Español |
| Lenguaje | TypeScript |
| App | Next.js |
| Base de datos y tiempo real | Supabase (plan gratis) |
| DM | `claude-haiku-5-5` (el más barato). Modelo en una variable de entorno |
| Generación del mundo | Una llamada por campaña; puede usar un modelo mejor (centavos) |
| Reglas y contenido | SRD 5.1 (CC-BY-4.0): monstruos, conjuros, clases, objetos |
| Voz → texto | Web Speech API del navegador (gratis, Chrome/Edge) |
| Texto → voz | `speechSynthesis` del navegador (gratis; Edge trae voces naturales en español) |
| Imágenes | Gratis primero (p. ej. Pollinations); si no alcanza, un modelo barato a centavos por imagen. Solo lugares nuevos y jefes |
| Hosting | Local en la PC + Cloudflare Tunnel, u online en Vercel. Mismo código |
| Muerte | Modo suave (configurable por campaña): a 0 PV quedás inconsciente, sin muerte permanente |

## Aleatoriedad

El código tira en tablas (género, tono, villano, giro, facciones, biomas, semilla del mapa) y la IA construye la historia con esos ingredientes. La semilla se guarda para poder repetir un mundo.

## Memoria del DM

1. **Biblia del mundo**: JSON generado al crear la campaña (regiones, facciones, villano, secretos, PNJ, actos y encuentros). Cacheada.
2. **Estado estructurado** en la base: personajes, inventario, misiones, PNJ conocidos, reputación, hechos importantes.
3. **Diario**: resumen por escena/sesión + los últimos ~50 mensajes completos.

Mantener el contexto por debajo de 100K tokens (Haiku cobra más arriba de eso).

## Grupo grande (6+)

- Fuera de combate: se juntan los mensajes de una ventana de ~3 s y el DM responde una vez.
- En combate: iniciativa estricta, solo habla con el DM el jugador del turno.
- El DM lleva cuenta de quién no actuó hace rato para repartir protagonismo.
- El armador de encuentros escala con la cantidad de jugadores (cálculo oficial de dificultad).

## Personajes

- **Crear con IA**: charla guiada; la IA elige y explica, el código calcula los números.
- **Importar PDF de D&D Beyond**: el PDF trae campos de formulario (`CharacterName`, `STRscore`, `HPMax`, `Attack1`, `Backstory`, ...). Se leen con código, sin IA. El código recalcula y avisa inconsistencias (CA, bonos de ataque, raza). Lo que no es SRD queda como texto que el DM interpreta.

## Voz

Botón **Hablar** en el panel: mantener apretado (walkie-talkie) o tocar para empezar y terminar. Se ve la transcripción. La voz del DM suena en el panel de cada uno (con auriculares si están en Discord); en modo "todos juntos" suena en una sola pantalla.

## Fases

1. **Primera versión jugable**: sala con código, crear personaje con IA, importar PDF, hojas de personaje, DM con herramientas, memoria, combate por iniciativa, sugerencias de acción.
2. **Mundo vivo**: misiones personales (desde la historia del personaje), reputación con facciones, tienda y mercaderes, botín mágico aleatorio, inspiración por buen rol, mensajes secretos, votaciones, "Anteriormente en...", crónica de la campaña, varias campañas guardadas.
3. **Mapa**: grilla generada con nuestros dados con semilla (mazmorra, cueva, bosque, llano), vestida según el lugar, fichas, movimiento validado, niebla de guerra, jefes con fases, puzzles y trampas, dados animados en SVG (el servidor tira, la animación muestra), subida de nivel guiada.
4. **Voz**: botón Hablar, voz del DM, voces distintas por PNJ, "Anteriormente en..." narrado.
5. **Ambiente**: música y sonidos libres de derechos por estado (exploración/combate/jefe), imágenes de escenas.

## Fuera de alcance (por ahora)

Bot de Discord, IA que maneja al jugador ausente, premios de fin de sesión, límites de contenido, modo espectador, IA local (Ollama), contenido fuera del SRD (más allá de texto en la ficha).

## Pendiente de verificar

- Costo real por sesión con Haiku.
- Calidad narrativa de Haiku en español.
- Voces en español disponibles en Edge.
- Decodificación de tildes al leer el PDF.
- Formato de PDF de los demás jugadores.

## Lo que necesita el dueño del proyecto

- Cuenta de Supabase (gratis) y crear un proyecto.
- Credenciales de la API de Claude: `ant auth login`, o una `ANTHROPIC_API_KEY`.
