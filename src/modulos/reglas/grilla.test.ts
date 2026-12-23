import { describe, expect, it } from "vitest";
import { crearRng } from "./azar";
import {
  type Gente,
  alcanzables,
  aLaVista,
  camino,
  cobertura,
  enArea,
  distanciaPies,
  explorar,
  generarMapa,
  lineaDeVision,
  mapaLlano,
  type Mapa,
  nombreCasilla,
  pasoHacia,
  recorrido,
  TIPOS_MAPA,
  ubicacionesIniciales,
  validarMovimiento,
} from "./grilla";

const llano = mapaLlano();
// Una pared de C1 a C4 que deja pasar solo por C5.
const pared: Mapa = { tipo: "mazmorra", filas: ["..#..", "..#..", "..#..", "..#..", "....."] };

describe("grilla de combate", () => {
  it("el camino rodea la pared, pisa una casilla por paso y no incluye adonde llega", () => {
    const pasos = camino(pared, { x: 0, y: 0 }, { x: 4, y: 0 });
    expect(pasos[0]).toEqual({ x: 0, y: 0 });
    expect(pasos).toContainEqual({ x: 2, y: 4 });
    expect(pasos).toHaveLength(recorrido(pared, { x: 0, y: 0 })[4]! / 5);
    expect(pasos.some((c) => pared.filas[c.y]![c.x] === "#")).toBe(false);
    expect(camino(llano, { x: 1, y: 1 }, { x: 4, y: 1 })).toEqual([
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 3, y: 1 },
    ]);
    expect(camino({ tipo: "cueva", filas: [".#.", "###", "..."] }, { x: 0, y: 0 }, { x: 2, y: 0 })).toEqual(
      [],
    );
  });

  it("mide en casillas de 5 pies; la diagonal cuesta como una recta", () => {
    expect(distanciaPies({ x: 0, y: 0 }, { x: 1, y: 0 })).toBe(5);
    expect(distanciaPies({ x: 0, y: 0 }, { x: 3, y: 3 })).toBe(15);
    expect(distanciaPies({ x: 2, y: 1 }, { x: 8, y: 3 })).toBe(30);
    expect(nombreCasilla({ x: 2, y: 3 })).toBe("C4");
  });

  it("un movimiento vale si está en el mapa, libre y le alcanza", () => {
    const base = { desde: { x: 1, y: 1 }, restantes: 30, ocupadas: [{ x: 2, y: 2 }], mapa: llano };
    expect(validarMovimiento({ ...base, hasta: { x: 7, y: 1 } })).toBe(30);
    expect(() => validarMovimiento({ ...base, hasta: { x: 8, y: 1 } })).toThrow(
      "I2 queda a 35 pies y le quedan 30 de movimiento en este turno.",
    );
    expect(() => validarMovimiento({ ...base, hasta: { x: 2, y: 2 } })).toThrow("C3 está ocupada.");
    expect(() => validarMovimiento({ ...base, hasta: { x: -1, y: 0 } })).toThrow(/fuera del mapa/);
    expect(() => validarMovimiento({ ...base, hasta: { x: 1, y: 1 } })).toThrow(/Ya está/);
  });

  it("las paredes no se pisan y hay que rodearlas", () => {
    const base = { desde: { x: 0, y: 0 }, restantes: 30, ocupadas: [], mapa: pared };
    expect(() => validarMovimiento({ ...base, hasta: { x: 2, y: 1 } })).toThrow(
      "En C2 hay una pared: no se puede pisar.",
    );
    // D1 está a 15 pies en línea recta, pero el camino baja hasta C5 y vuelve: 40 pies.
    expect(validarMovimiento({ ...base, restantes: 40, hasta: { x: 3, y: 0 } })).toBe(40);
    expect(() => validarMovimiento({ ...base, restantes: 25, hasta: { x: 3, y: 0 } })).toThrow(
      /D1 queda a 40/,
    );
    const cerrado: Mapa = { tipo: "cueva", filas: [".#.", "##.", "..."].map((f) => f.replace(/\.$/, "#")) };
    expect(() => validarMovimiento({ ...base, mapa: cerrado, hasta: { x: 0, y: 2 } })).toThrow(
      /No hay camino/,
    );
    expect(recorrido(pared, { x: 0, y: 0 })[2]).toBe(Infinity);
  });

  it("las casillas alcanzables no incluyen la propia ni las ocupadas", () => {
    const r = alcanzables({ x: 0, y: 0 }, 5, [{ x: 1, y: 1 }], llano);
    expect(r.map(nombreCasilla)).toEqual(["B1", "A2"]);
  });

  it("un enemigo se acerca lo más que puede y se queda al lado si llega", () => {
    const objetivo = { x: 1, y: 3 };
    // Llega: termina pegado al objetivo, con el menor recorrido posible.
    expect(nombreCasilla(pasoHacia({ x: 6, y: 3 }, objetivo, 30, [objetivo], llano))).toBe("C4");
    // No llega: avanza todo lo que puede.
    expect(distanciaPies(pasoHacia({ x: 9, y: 3 }, objetivo, 30, [objetivo], llano), objetivo)).toBe(10);
    // Si el lugar de al lado está tomado, rodea.
    const lleno = [objetivo, { x: 2, y: 3 }];
    expect(distanciaPies(pasoHacia({ x: 6, y: 3 }, objetivo, 30, lleno, llano), objetivo)).toBe(5);
    // Con una pared en medio, va por el hueco.
    expect(nombreCasilla(pasoHacia({ x: 4, y: 0 }, { x: 0, y: 0 }, 15, [], pared))).toBe("D4");
  });

  it("las paredes tapan la vista y lo visto queda explorado", () => {
    expect(lineaDeVision(pared, { x: 0, y: 0 }, { x: 4, y: 0 })).toBe(false);
    expect(lineaDeVision(pared, { x: 0, y: 4 }, { x: 4, y: 4 })).toBe(true);
    expect(lineaDeVision(pared, { x: 0, y: 0 }, { x: 2, y: 0 })).toBe(true); // la pared misma se ve
    const vista = aLaVista(pared, [{ x: 0, y: 0 }]);
    expect(vista.slice(0, 5)).toBe("11100");
    expect(explorar("00011", "10000")).toBe("10011");
    expect(explorar(null, "01")).toBe("01");
  });

  it("arrancan separados: personajes a la izquierda, enemigos a la derecha, sin pisarse", () => {
    const { personajes, enemigos } = ubicacionesIniciales(6, 12, llano);
    expect(personajes.map(nombreCasilla)).toEqual(["B4", "B5", "B3", "B6", "B2", "B7"]);
    expect(enemigos.slice(0, 2).map(nombreCasilla)).toEqual(["J4", "J5"]);
    expect(distanciaPies(personajes[0]!, enemigos[0]!)).toBe(40);
    const todas = [...personajes, ...enemigos].map(nombreCasilla);
    expect(new Set(todas).size).toBe(18);
  });

  it.each(TIPOS_MAPA)("un mapa de %s tiene todo el piso conectado y entran 6 contra 10", (tipo) => {
    for (let semilla = 1; semilla <= 30; semilla++) {
      const m = generarMapa(tipo, crearRng(semilla));
      expect(new Set(m.filas.map((f) => f.length)).size).toBe(1);
      const pisos = m.filas.flatMap((f, y) => [...f].flatMap((c, x) => (c === "#" ? [] : [{ x, y }])));
      expect(pisos.length).toBeGreaterThanOrEqual((m.filas.length * m.filas[0]!.length) / 3);
      const pies = recorrido(m, pisos[0]!);
      expect(pisos.every(({ x, y }) => pies[y * m.filas[0]!.length + x]! < Infinity)).toBe(true);
      const { personajes, enemigos } = ubicacionesIniciales(6, 10, m);
      expect(personajes).toHaveLength(6);
      expect(enemigos).toHaveLength(10);
      expect([...personajes, ...enemigos].every((c) => m.filas[c.y]![c.x] !== "#")).toBe(true);
    }
    // Misma semilla, mismo mapa.
    expect(generarMapa(tipo, crearRng(7))).toEqual(generarMapa(tipo, crearRng(7)));
  });

  it("el terreno difícil cuesta el doble y el camino lo evita si rodear sale más barato", () => {
    // Una franja de maleza en la columna C, con un hueco de piso en C5.
    const maleza: Mapa = { tipo: "bosque", filas: ["..~..", "..~..", "..~..", "..~..", "....."] };
    const pies = recorrido(maleza, { x: 0, y: 0 });
    // Cruzar por C1 cuesta 10 por la maleza: A1 → C1 (15) y hasta E1 (20).
    expect(pies[2]).toBe(15);
    expect(pies[4]).toBe(25);
    expect(
      validarMovimiento({
        desde: { x: 0, y: 0 },
        hasta: { x: 2, y: 0 },
        restantes: 15,
        ocupadas: [],
        mapa: maleza,
      }),
    ).toBe(15);
    expect(() =>
      validarMovimiento({
        desde: { x: 1, y: 0 },
        hasta: { x: 2, y: 0 },
        restantes: 5,
        ocupadas: [],
        mapa: maleza,
      }),
    ).toThrow(/C1 queda a 10 pies/);
    expect(camino(maleza, { x: 1, y: 0 }, { x: 3, y: 0 }).map(nombreCasilla)).toEqual(["B1", "C1"]);
    // Los mapas generados traen terreno difícil, salvo el llano.
    const conMaleza = generarMapa("bosque", crearRng(3));
    expect(conMaleza.filas.join("")).toContain("~");
    expect(mapaLlano().filas.join("")).not.toContain("~");
  });

  it("cobertura: una pared en medio da media o tres cuartos; una criatura, media; al lado, ninguna", () => {
    const sala: Mapa = { tipo: "mazmorra", filas: [".....", ".....", "..#..", ".....", "....."] };
    expect(cobertura(sala, { x: 0, y: 0 }, { x: 1, y: 0 })).toBe(0);
    expect(cobertura(sala, { x: 0, y: 4 }, { x: 4, y: 4 })).toBe(0);
    // Detrás de la columna, de frente: la tapa casi entera.
    expect(cobertura(sala, { x: 0, y: 2 }, { x: 4, y: 2 })).toBe(5);
    // En diagonal a la columna, la tapa a medias.
    expect(cobertura(sala, { x: 0, y: 1 }, { x: 4, y: 2 })).toBe(2);
    expect(cobertura(sala, { x: 0, y: 0 }, { x: 4, y: 0 }, [{ x: 2, y: 0 }])).toBe(2);
  });

  it("no se pasa por la casilla de un enemigo; por la de un aliado cuesta el doble", () => {
    const pasillo = { tipo: "mazmorra" as const, filas: ["....", "####"] };
    const medio = { x: 1, y: 0 };
    const costo = (gente: Gente) => recorrido(pasillo, { x: 0, y: 0 }, gente)[2];
    expect(costo({ cerradas: [], lentas: [] })).toBe(10);
    expect(costo({ cerradas: [], lentas: [medio] })).toBe(15);
    expect(costo({ cerradas: [medio], lentas: [] })).toBe(Infinity);
    // Tapado del todo, igual se arrima lo que puede.
    expect(
      pasoHacia({ x: 0, y: 0 }, { x: 3, y: 0 }, 30, [{ x: 2, y: 0 }], pasillo, {
        cerradas: [{ x: 2, y: 0 }],
        lentas: [],
      }),
    ).toEqual(medio);
  });

  it("el cono se abre con la distancia, la línea es angosta y la esfera va alrededor del punto", () => {
    const o = { x: 5, y: 5 };
    const este = { x: 8, y: 5 };
    const da = (forma: "cono" | "linea" | "esfera", x: number, y: number) =>
      enArea(forma, 15, o, este, { x, y });
    expect([da("cono", 6, 5), da("cono", 7, 6), da("cono", 6, 6), da("cono", 9, 5)]).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect([da("cono", 4, 5), da("cono", 5, 5)]).toEqual([false, false]);
    expect([da("linea", 8, 5), da("linea", 7, 6)]).toEqual([true, false]);
    expect([da("esfera", 8, 8), da("esfera", 11, 5), da("esfera", 5, 5)]).toEqual([true, true, true]);
    expect(da("esfera", 4, 5)).toBe(false);
  });
});
