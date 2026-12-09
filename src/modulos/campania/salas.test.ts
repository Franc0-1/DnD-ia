// Contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea, como en CI.
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/modulos/db";
import { crearSala, ErrorSala, guardarPerfil, unirseASala, verSala } from "./index";

describe.skipIf(!process.env.DATABASE_URL)("salas (base real)", () => {
  const ana = crypto.randomUUID();
  const beto = crypto.randomUUID();
  const ajeno = crypto.randomUUID();

  afterAll(async () => {
    await db()`delete from campania where duenio_id = ${ana}`;
    await db()`delete from perfil where id in (${ana}, ${beto}, ${ajeno})`;
    await db().end();
    delete (globalThis as { sqlDndIa?: unknown }).sqlDndIa;
  });

  it("crear, unirse dos veces y ver la sala; un ajeno no la ve", async () => {
    await guardarPerfil(ana, "Ana");
    await guardarPerfil(beto, "Beto");
    await guardarPerfil(ajeno, "Ajeno");
    const codigo = await crearSala({ perfilId: ana, nombre: "La cripta", modoMuerte: "suave" });
    await unirseASala(beto, codigo);
    await unirseASala(beto, codigo);

    const sala = await verSala(beto, codigo);
    expect(sala).toMatchObject({ nombre: "La cripta", codigo, modoMuerte: "suave" });
    expect(sala?.miembros).toEqual([
      { id: ana, nombre: "Ana", rol: "duenio", personaje: null },
      { id: beto, nombre: "Beto", rol: "jugador", personaje: null },
    ]);
    expect(await verSala(ajeno, codigo)).toBeNull();
  });

  it("un código que no existe da un error para mostrar", async () => {
    await expect(unirseASala(beto, "ZZZZZZ")).rejects.toThrow(ErrorSala);
  });
});
