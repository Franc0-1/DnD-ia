import { describe, expect, it } from "vitest";
import { codigoSala, generarCodigo, nuevaSala } from "./index";

describe("código de sala", () => {
  it("son 6 caracteres sin 0, O, 1 ni I", () => {
    for (let i = 0; i < 200; i++) expect(generarCodigo()).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  });

  it("acepta el código como lo escriba el jugador", () => {
    expect(codigoSala.parse(" abc-234 ")).toBe("ABC234");
    expect(codigoSala.safeParse("ABC23").success).toBe(false);
    expect(codigoSala.safeParse("ABC2345").success).toBe(false);
  });

  it("valida la sala nueva", () => {
    expect(
      nuevaSala.safeParse({ nombreJugador: " ", nombreCampania: "La cripta", modoMuerte: "suave" }).success,
    ).toBe(false);
    expect(
      nuevaSala.safeParse({ nombreJugador: "Ana", nombreCampania: "La cripta", modoMuerte: "monstruo" })
        .success,
    ).toBe(false);
    expect(
      nuevaSala.parse({ nombreJugador: " Ana ", nombreCampania: "La cripta", modoMuerte: "reglas" })
        .nombreJugador,
    ).toBe("Ana");
  });
});
