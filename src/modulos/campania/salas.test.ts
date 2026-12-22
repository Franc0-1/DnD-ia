// Contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea, como en CI.
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/modulos/db";
import {
  crearCodigoDeCuenta,
  crearSala,
  entrarALaCuenta,
  ErrorSala,
  gestionarCampania,
  guardarPerfil,
  misCampanias,
  salirDeLaCuenta,
  unirseASala,
  verSala,
} from "./index";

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

  it("con su código, el jugador entra a su cuenta desde otro navegador y puede volver a la de antes", async () => {
    const celu = crypto.randomUUID();
    const cuenta = async () =>
      (await db()`select perfil_id from acceso where usuario_id = ${celu}`)[0]?.perfil_id;
    const viejo = await crearCodigoDeCuenta(ana);
    const codigo = await crearCodigoDeCuenta(ana);
    expect(codigo).toMatch(/^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/);
    // El código no queda guardado, y el anterior ya no sirve.
    const [r] = await db()`select huella from recuperacion where perfil_id = ${ana}`;
    expect(r!.huella).not.toContain(codigo.slice(0, 4));
    await expect(entrarALaCuenta(celu, viejo)).rejects.toThrow(ErrorSala);
    expect(await cuenta()).toBeUndefined();
    // Escrito como salga.
    await entrarALaCuenta(celu, ` ${codigo.toLowerCase().replaceAll("-", " ")} `);
    expect(await cuenta()).toBe(ana);
    // Los avisos en vivo y la lectura desde el navegador van por los permisos de la base: valen para la cuenta.
    const ve = (usuario: string) =>
      db().begin(async (tx) => {
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: usuario })}, true)`;
        await tx`set local role authenticated`;
        return (await tx`select es_miembro(id) as es from campania`).length;
      });
    expect(await ve(ana)).toBeGreaterThan(0);
    expect(await ve(celu)).toBe(await ve(ana));
    expect(await ve(ajeno)).toBe(0);
    await salirDeLaCuenta(celu);
    expect(await cuenta()).toBeUndefined();
    // Con el código propio no se crea un acceso; sin perfil no hay código.
    await entrarALaCuenta(ana, codigo);
    expect(await db()`select 1 from acceso where usuario_id = ${ana}`).toHaveLength(0);
    await expect(crearCodigoDeCuenta(celu)).rejects.toThrow(/Primero/);
  });

  it("cada jugador ve sus campañas guardadas, la última jugada primero", async () => {
    const otra = await crearSala({ perfilId: ana, nombre: "El faro", modoMuerte: "reglas" });
    const deAna = await misCampanias(ana);
    expect(deAna.map((c) => [c.nombre, c.duenio, c.jugadores])).toEqual([
      ["El faro", true, 1],
      ["La cripta", true, 2],
    ]);
    expect((await misCampanias(beto)).map((c) => [c.nombre, c.duenio, c.personaje])).toEqual([
      ["La cripta", false, null],
    ]);
    expect(await misCampanias(ajeno)).toEqual([]);
    expect(deAna[0]!.codigo).toBe(otra);

    // Solo la dueña archiva o borra; archivada sigue en la lista, borrada desaparece para todos.
    await expect(gestionarCampania(beto, otra, "borrar")).rejects.toThrow(/Solo quien creó/);
    await gestionarCampania(ana, otra, "archivar");
    expect((await misCampanias(ana)).find((c) => c.codigo === otra)?.archivada).toBe(true);
    await gestionarCampania(ana, otra, "reactivar");
    expect((await misCampanias(ana)).find((c) => c.codigo === otra)?.archivada).toBe(false);
    await gestionarCampania(ana, otra, "borrar");
    expect((await misCampanias(ana)).map((c) => c.nombre)).toEqual(["La cripta"]);
    await expect(gestionarCampania(ana, otra, "reactivar")).rejects.toThrow(ErrorSala);
  });

  it("un código que no existe da un error para mostrar", async () => {
    await expect(unirseASala(beto, "ZZZZZZ")).rejects.toThrow(ErrorSala);
  });
});
