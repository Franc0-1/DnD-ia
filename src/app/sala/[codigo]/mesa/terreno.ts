import type { MapaMundo } from "@/modulos/dm";
import { AGUA, MAP_ASSETS, MONTANIA, NIEBLA, type Punto } from "@/modulos/reglas";

/** Píxeles de una casilla en el lienzo: el triple de la baldosa, para que el camino y la niebla salgan suaves. */
export const LADO = MAP_ASSETS.lado * 3;

const TINTA = "#5b4636";

/** Un número de 0 a 1 que depende solo de la casilla: el mapa se dibuja igual en todas las pantallas. */
function azarDe(x: number, y: number, cual: number) {
  const n = Math.sin(x * 127.1 + y * 311.7 + cual * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

/** El camino sin escalones: cada punto es el promedio de sus vecinos, unidos con curvas. Las puntas no se mueven. */
function sendero(casillas: Punto[]): Path2D {
  const RADIO = 2;
  const puntos = casillas.map((_, i) => {
    const r = Math.min(RADIO, i, casillas.length - 1 - i);
    const cerca = casillas.slice(i - r, i + r + 1);
    const medio = (de: (p: Punto) => number) =>
      (cerca.reduce((s, p) => s + de(p), 0) / cerca.length + 0.5) * LADO;
    return { x: medio((p) => p.x), y: medio((p) => p.y) };
  });
  const camino = new Path2D();
  camino.moveTo(puntos[0]!.x, puntos[0]!.y);
  for (let i = 1; i < puntos.length - 1; i++) {
    const a = puntos[i]!;
    const b = puntos[i + 1]!;
    camino.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
  }
  camino.lineTo(puntos.at(-1)!.x, puntos.at(-1)!.y);
  return camino;
}

/** Una montaña con nieve, en el estilo de las baldosas. `x`, `y`: la casilla. */
function montania(g: CanvasRenderingContext2D, x: number, y: number) {
  const p = LADO / 16;
  const alto = 15 + Math.floor(azarDe(x, y, 5) * 6);
  const pie = (y + 1) * LADO - p;
  const medio = (x + 0.5) * LADO;
  // De a filas de un píxel de baldosa, como si fuera pixel art.
  for (let f = 0; f <= alto; f++) {
    const ancho = Math.floor((f / alto) * 9) + 1;
    const arriba = pie - (alto - f + 1) * p;
    g.fillStyle = "#3f2631";
    g.fillRect(medio - (ancho + 1) * p, arriba, (ancho + 1) * 2 * p, p);
    if (f === 0 || f === alto) continue;
    const nieve = f < alto * 0.36 + (f % 2);
    g.fillStyle = nieve ? "#eef2f7" : "#a9b4c8";
    g.fillRect(medio - ancho * p, arriba, ancho * p, p);
    g.fillStyle = nieve ? "#c3cddd" : "#7a86a0";
    g.fillRect(medio, arriba, ancho * p, p);
  }
}

/** Lo que nadie exploró: pergamino con coordenadas y bocetos a pluma (al azar: no dicen nada de lo que hay). */
function pergamino(g: CanvasRenderingContext2D, ancho: number, alto: number) {
  const w = ancho * LADO;
  const h = alto * LADO;
  g.fillStyle = "#dccba2";
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) {
    const [x, y] = [azarDe(i, 1, 1) * w, azarDe(i, 2, 1) * h];
    const r = LADO * (1 + azarDe(i, 3, 1) * 3);
    const mancha = g.createRadialGradient(x, y, 0, x, y, r);
    mancha.addColorStop(0, i % 2 ? "rgba(160,125,75,0.13)" : "rgba(255,246,220,0.16)");
    mancha.addColorStop(1, "rgba(160,125,75,0)");
    g.fillStyle = mancha;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  g.strokeStyle = TINTA;
  g.fillStyle = TINTA;
  g.lineWidth = 1.5;
  g.globalAlpha = 0.16;
  const CADA = 3;
  g.beginPath();
  for (let x = CADA; x < ancho; x += CADA) {
    g.moveTo(x * LADO, 0);
    g.lineTo(x * LADO, h);
  }
  for (let y = CADA; y < alto; y += CADA) {
    g.moveTo(0, y * LADO);
    g.lineTo(w, y * LADO);
  }
  g.stroke();
  g.globalAlpha = 0.45;
  g.font = `bold ${LADO * 0.42}px serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  for (let i = 0; i * CADA < ancho; i++)
    g.fillText(String.fromCharCode(65 + i), (i + 0.5) * CADA * LADO, LADO * 0.4);
  for (let i = 0; i * CADA < alto; i++) g.fillText(String(i + 1), LADO * 0.35, (i + 0.5) * CADA * LADO);
  g.globalAlpha = 0.32;
  g.lineWidth = 2.5;
  g.lineCap = "round";
  g.lineJoin = "round";
  for (let y = 1; y < alto - 1; y += 2)
    for (let x = 1; x < ancho - 1; x += 2) {
      if (azarDe(x, y, 2) > 0.3) continue;
      const u = LADO * 0.5;
      g.save();
      g.translate((x + azarDe(x, y, 3)) * LADO, (y + azarDe(x, y, 4)) * LADO);
      g.beginPath();
      const cual = azarDe(x, y, 6);
      if (cual < 0.4) {
        // Una sierra.
        g.moveTo(-u, u);
        g.lineTo(-u * 0.2, -u * 0.6);
        g.lineTo(u * 0.5, u);
        g.moveTo(u * 0.1, u * 0.1);
        g.lineTo(u * 0.6, -u * 0.3);
        g.lineTo(u * 1.4, u);
        g.moveTo(-u * 0.2, -u * 0.6);
        g.lineTo(-u * 0.05, u * 0.5);
      } else if (cual < 0.75) {
        // Dos pinos.
        for (const d of [-0.5, 0.6]) {
          g.moveTo(u * d, u);
          g.lineTo(u * d, -u * 0.7);
          for (const k of [-0.4, 0, 0.4]) {
            g.moveTo(u * (d - 0.35), u * (k + 0.3));
            g.lineTo(u * d, u * (k - 0.1));
            g.lineTo(u * (d + 0.35), u * (k + 0.3));
          }
        }
      } else {
        // Olas.
        for (const k of [-0.3, 0.3]) {
          g.moveTo(-u, u * k);
          g.quadraticCurveTo(-u * 0.5, u * (k - 0.5), 0, u * k);
          g.quadraticCurveTo(u * 0.5, u * (k - 0.5), u, u * k);
        }
      }
      g.stroke();
      g.restore();
    }
  g.globalAlpha = 1;
}

/** El mapa entero: el pergamino y, encima, lo que el grupo conoce, con el borde esfumado. */
export function dibujarMapa(
  lienzo: HTMLCanvasElement,
  hoja: HTMLImageElement,
  { ancho, alto, suelo, adorno, caminos, lugares }: MapaMundo,
) {
  const g = lienzo.getContext("2d");
  const capa = document.createElement("canvas");
  capa.width = lienzo.width;
  capa.height = lienzo.height;
  const c = capa.getContext("2d");
  if (!g || !c) return;
  c.imageSmoothingEnabled = false;
  const { lado, columnas } = MAP_ASSETS;
  const baldosa = (i: number, x: number, y: number) =>
    c.drawImage(
      hoja,
      (i % columnas) * lado,
      Math.floor(i / columnas) * lado,
      lado,
      lado,
      x * LADO,
      y * LADO,
      LADO,
      LADO,
    );
  const casillas = suelo.map((s, k) => ({ s, a: adorno[k]!, x: k % ancho, y: Math.floor(k / ancho) }));

  // La costa: cada casilla de agua es un círculo que se pasa un poco de sus bordes, y juntas quedan redondeadas.
  const agua = new Path2D();
  const arena = new Path2D();
  for (const { s, x, y } of casillas) {
    if (s === NIEBLA) continue;
    baldosa(s === AGUA ? MAP_ASSETS.pasto[0]! : s, x, y);
    if (s !== AGUA) continue;
    const r = LADO * (0.72 + azarDe(x, y, 10) * 0.16);
    for (const [forma, radio] of [
      [arena, r + LADO * 0.13],
      [agua, r],
    ] as const) {
      forma.moveTo((x + 0.5) * LADO + radio, (y + 0.5) * LADO);
      forma.arc((x + 0.5) * LADO, (y + 0.5) * LADO, radio, 0, Math.PI * 2);
    }
  }
  c.fillStyle = "#ecd9a0";
  c.fill(arena);
  c.fillStyle = "#3d8fd1";
  c.fill(agua);
  for (const { s, x, y } of casillas) {
    if (s !== AGUA) continue;
    c.fillStyle = "#7cc0ee";
    c.fillRect(
      (x + azarDe(x, y, 7) * 0.7) * LADO,
      (y + 0.1 + azarDe(x, y, 8) * 0.8) * LADO,
      LADO / 4,
      LADO / 16,
    );
  }

  c.lineCap = "round";
  c.lineJoin = "round";
  const senderos = caminos.map(sendero);
  const trazar = (color: string, grosor: number) => {
    c.strokeStyle = color;
    c.lineWidth = grosor * LADO;
    for (const s of senderos) c.stroke(s);
  };
  trazar("#9c7440", 0.5);
  trazar("#e6ad72", 0.36);
  // Donde el camino cruza agua, un puente: los bordes, el piso y las tablas.
  c.save();
  c.clip(agua);
  c.lineCap = "butt";
  trazar("#3f2631", 0.66);
  trazar("#c1754a", 0.5);
  c.setLineDash([LADO / 16, LADO / 6]);
  trazar("#7d4430", 0.5);
  c.restore();

  for (const l of lugares) {
    if (!l.nombre) continue;
    c.fillStyle = "#e6ad72";
    c.beginPath();
    c.ellipse((l.x + 0.5) * LADO, (l.y + 0.7) * LADO, LADO * 0.75, LADO * 0.5, 0, 0, Math.PI * 2);
    c.fill();
  }
  // De arriba abajo: lo de adelante tapa a lo de atrás.
  for (const { a, x, y } of casillas) {
    if (a === MONTANIA) montania(c, x, y);
    else if (a >= 0) baldosa(a, x, y);
  }

  // El borde: cada casilla sin explorar borra un círculo esfumado de tamaño distinto a su alrededor.
  c.globalCompositeOperation = "destination-out";
  for (const { s, x, y } of casillas) {
    if (s !== NIEBLA) continue;
    const [cx, cy] = [(x + 0.5) * LADO, (y + 0.5) * LADO];
    const r = LADO * (1.05 + azarDe(x, y, 9) * 0.5);
    const borron = c.createRadialGradient(cx, cy, LADO * 0.6, cx, cy, r);
    borron.addColorStop(0, "#000");
    borron.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = borron;
    c.fillRect(cx - r, cy - r, 2 * r, 2 * r);
  }

  pergamino(g, ancho, alto);
  g.drawImage(capa, 0, 0);
}
