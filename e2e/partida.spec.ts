import { expect, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import postgres from "postgres";

// Una hoja rellenable con los nombres de campo de la oficial de D&D Beyond.
async function hojaPdf() {
  const campos = {
    CharacterName: "Ana",
    ClassLevel: "guerrero lvl 1",
    Background: "Soldado",
    STRscore: "15",
    DEXscore: "14",
    CONscore: "14",
    INTscore: "10",
    WISscore: "12",
    CHAscore: "8",
    HPMax: "12",
    CurrentHP: "12",
    AC: "16",
    Speed: "30",
  };
  const doc = await PDFDocument.create();
  const pagina = doc.addPage();
  const form = doc.getForm();
  Object.entries(campos).forEach(([nombre, valor], i) => {
    const campo = form.createTextField(nombre);
    campo.setText(valor);
    campo.addToPage(pagina, { x: 0, y: i * 20, width: 100, height: 15 });
  });
  return Buffer.from(await doc.save());
}

const salas: string[] = [];
test.afterAll(async () => {
  const sql = postgres(process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres");
  for (const codigo of salas) await sql`delete from campania where codigo_sala = ${codigo}`;
  await sql.end();
});

test("crear sala, unirse, importar el PDF y jugar un turno", async ({ browser }) => {
  const ana = await (await browser.newContext()).newPage();
  await ana.goto("/");
  const crear = ana.locator("form", { hasText: "Crear una sala" });
  await crear.getByLabel("Tu nombre").fill("Ana");
  await crear.getByLabel("Nombre de la campaña").fill("Prueba e2e");
  await crear.getByRole("button", { name: "Crear sala" }).click();
  await ana.waitForURL(/\/sala\/[A-Z0-9]{6}$/);
  const codigo = ana.url().split("/").at(-1)!;
  salas.push(codigo);

  const beto = await (await browser.newContext()).newPage();
  await beto.goto("/");
  const unirse = beto.locator("form", { hasText: "Unirse a una sala" });
  await unirse.getByLabel("Tu nombre").fill("Beto");
  await unirse.getByLabel("Código de la sala").fill(codigo);
  await unirse.getByRole("button", { name: "Unirse" }).click();
  await beto.waitForURL(`/sala/${codigo}`);
  // Ana ve llegar a Beto por la presencia, sin recargar.
  await expect(ana.getByText("Beto")).toBeVisible();

  await ana.getByRole("link", { name: "Importar tu personaje (PDF)" }).click();
  await ana
    .getByLabel(/Hoja de personaje/)
    .setInputFiles({ name: "ana.pdf", mimeType: "application/pdf", buffer: await hojaPdf() });
  await ana.getByRole("button", { name: "Importar" }).click();
  await expect(ana.getByRole("heading", { name: "Ana" })).toBeVisible();
  await ana.getByRole("button", { name: "Guardar en la sala" }).click();
  await ana.waitForURL(`/sala/${codigo}`);

  await beto.getByRole("link", { name: "Ir a la mesa de juego" }).click();
  await ana.getByRole("link", { name: "Ir a la mesa de juego" }).click();
  await ana.getByLabel("¿Qué hace tu personaje?").fill("Miro alrededor del muelle");
  await ana.getByRole("button", { name: "Mandar", exact: true }).click();

  // Los dos ven el pedido de Ana y la respuesta del DM, en vivo.
  for (const jugador of [ana, beto]) {
    await expect(jugador.getByText("Miro alrededor del muelle")).toBeVisible();
    await expect(jugador.getByText(/El DM de ensayo te escucha/)).toBeVisible({ timeout: 20_000 });
  }
});

test("volver a la cuenta desde otro navegador con el código", async ({ browser }) => {
  const compu = await (await browser.newContext()).newPage();
  await compu.goto("/");
  const crear = compu.locator("form", { hasText: "Crear una sala" });
  await crear.getByLabel("Tu nombre").fill("Caro");
  await crear.getByLabel("Nombre de la campaña").fill("Prueba cuenta");
  await crear.getByRole("button", { name: "Crear sala" }).click();
  await compu.waitForURL(/\/sala\/[A-Z0-9]{6}$/);
  const sala = compu.url().split("/").at(-1)!;
  salas.push(sala);
  await compu.getByRole("button", { name: "Crear mi código" }).click();
  const codigo = await compu.getByText(/^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/).innerText();

  // Desde el enlace de la sala, en otro navegador: con un código errado avisa; con el suyo entra como Caro.
  const celu = await (await browser.newContext({ viewport: { width: 375, height: 812 } })).newPage();
  await celu.goto(`/sala/${sala}`);
  await celu.getByText("¿Ya jugabas en otro celu o compu?").click();
  await celu.getByLabel(/Escribí el código/).fill("AAAA-BBBB-CCCC-DDDD");
  await celu.getByRole("button", { name: "Entrar con mi código" }).click();
  await expect(celu.getByText("Ese código no existe")).toBeVisible();
  await celu.getByLabel(/Escribí el código/).fill(codigo.toLowerCase());
  await celu.getByRole("button", { name: "Entrar con mi código" }).click();
  await expect(celu.getByText("Caro (vos)")).toBeVisible();
  // El canal en vivo también lo reconoce: aparece en la sala.
  await expect(celu.getByText("Jugadores (1 de 1 en la sala)")).toBeVisible();

  // Si entra otro, la sala se recarga y el código recién creado sigue a la vista.
  const dani = await (await browser.newContext()).newPage();
  await dani.goto(`/sala/${sala}`);
  await dani.getByLabel("Tu nombre").fill("Dani");
  await dani.getByRole("button", { name: "Unirse" }).click();
  await expect(compu.getByText("Dani")).toBeVisible();
  await expect(compu.getByText(codigo)).toBeVisible();

  await celu.goto("/");
  await expect(celu.getByText("Prueba cuenta")).toBeVisible();
  await celu.getByRole("button", { name: "Salir en este navegador" }).click();
  await celu.getByRole("button", { name: "Sí, salir" }).click();
  await expect(celu.getByText("Prueba cuenta")).toHaveCount(0);
  await compu.goto("/");
  await expect(compu.getByText("Prueba cuenta")).toBeVisible();
});

test("crear el personaje charlando con la IA", async ({ page }) => {
  await page.goto("/");
  const crear = page.locator("form", { hasText: "Crear una sala" });
  await crear.getByLabel("Tu nombre").fill("Caro");
  await crear.getByLabel("Nombre de la campaña").fill("Prueba e2e creación");
  await crear.getByRole("button", { name: "Crear sala" }).click();
  await page.waitForURL(/\/sala\/[A-Z0-9]{6}$/);
  const codigo = page.url().split("/").at(-1)!;
  salas.push(codigo);

  await page.getByRole("link", { name: "Crear tu personaje con la IA" }).click();
  await page.getByLabel("Tu respuesta").fill("Una arquera que creció en el bosque");
  await page.getByRole("button", { name: "Mandar" }).click();
  // El DM de ensayo propone siempre a Nera; los números los pone el motor de reglas.
  const ficha = page.getByRole("region", { name: "Ficha de Nera" });
  await expect(ficha).toContainText("Elfo · explorador nivel 1");
  await expect(ficha).toContainText("CA 16");
  // El equipo elegido de su clase, el de su trasfondo (forastero) y su oro.
  await expect(ficha).toContainText("Espada corta (2)");
  await expect(ficha).toContainText("Trampa de caza");
  await expect(ficha).toContainText("10 monedas de oro");
  await page.screenshot({ path: "test-results/creacion.png", fullPage: true });
  await page.getByRole("button", { name: "Jugar con Nera" }).click();
  await page.waitForURL(`/sala/${codigo}`);
  await expect(page.getByRole("link", { name: "Tu ficha: tirar dados" })).toBeVisible();
});
