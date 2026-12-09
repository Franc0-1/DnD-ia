import { afterAll, describe, expect, it } from "vitest";
import { crearSala, guardarPerfil, tirarIngredientes } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { crearLlmFalso, ErrorLlm } from "@/modulos/ia";
import { bibliaDePrueba as biblia } from "./biblia-prueba";
import { generarBiblia, prepararMundo } from "./index";

describe("biblia del mundo", () => {
  it("le pasa los ingredientes a la IA y devuelve la biblia validada", async () => {
    const { llm, peticiones } = crearLlmFalso([{ objeto: biblia }]);
    const ingredientes = tirarIngredientes(7);
    expect((await generarBiblia(llm, ingredientes)).objeto).toEqual(biblia);
    const prompt = (peticiones[0] as { prompt: string }).prompt;
    expect(prompt).toContain(ingredientes.villano);
    expect(prompt).toContain(ingredientes.giro);
  });

  it("una biblia incompleta falla con ErrorLlm", async () => {
    const { llm } = crearLlmFalso([{ objeto: { ...biblia, actos: [] } }]);
    await expect(generarBiblia(llm, tirarIngredientes(7))).rejects.toThrow(ErrorLlm);
  });
});

// Contra la base local de Supabase (npx supabase start). Sin DATABASE_URL se saltea, como en CI.
describe.skipIf(!process.env.DATABASE_URL)("preparar mundo (base real)", () => {
  const duenio = crypto.randomUUID();

  afterAll(async () => {
    await db()`delete from campania where duenio_id = ${duenio}`;
    await db()`delete from perfil where id = ${duenio}`;
    await db().end();
    delete (globalThis as { sqlDndIa?: unknown }).sqlDndIa;
  });

  it("genera una vez, guarda ingredientes y biblia, y después no vuelve a llamar a la IA", async () => {
    await guardarPerfil(duenio, "Dueño");
    const codigo = await crearSala({ perfilId: duenio, nombre: "La niebla", modoMuerte: "suave" });
    // Una sola respuesta guionada: si la segunda llamada usara la IA, el falso tiraría error.
    const { llm, quedan } = crearLlmFalso([{ objeto: biblia }]);

    expect(await prepararMundo(llm, codigo)).toEqual(biblia);
    expect(await prepararMundo(llm, codigo)).toEqual(biblia);
    expect(quedan()).toBe(0);

    const [fila] = await db()<{ semilla: string; ingredientes: unknown }[]>`
      select c.semilla, s.ingredientes from campania c join campania_secreto s on s.campania_id = c.id
      where c.codigo_sala = ${codigo}`;
    expect(fila!.ingredientes).toEqual(tirarIngredientes(Number(fila!.semilla)));
  });

  it("una sala que no existe da error", async () => {
    await expect(prepararMundo(crearLlmFalso([]).llm, "ZZZZZZ")).rejects.toThrow(/No existe/);
  });
});
