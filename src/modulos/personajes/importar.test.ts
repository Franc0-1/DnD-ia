import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { ErrorImportacion, importarPdf, MAX_BYTES_PDF } from "./index";

/** Arma una hoja rellenable con los nombres de campo de la oficial. */
async function hoja(textos: Record<string, string>, marcados: string[] = [], raza?: [string[], string]) {
  const doc = await PDFDocument.create();
  const pagina = doc.addPage();
  const form = doc.getForm();
  let y = 0;
  const lugar = () => ({ x: 0, y: (y += 2) % 800, width: 10, height: 2 });
  for (const [nombre, valor] of Object.entries(textos)) {
    const campo = form.createTextField(nombre);
    campo.setText(valor);
    campo.addToPage(pagina, lugar());
  }
  for (const nombre of marcados) {
    const casilla = form.createCheckBox(nombre);
    casilla.check();
    casilla.addToPage(pagina, lugar());
  }
  if (raza) {
    const lista = form.createDropdown("Race");
    lista.addOptions(raza[0]);
    lista.enableEditing();
    lista.select(raza[1]);
    lista.addToPage(pagina, lugar());
  }
  return doc.save();
}

// Los números de la hoja de Franco (sin su historia).
const franco = {
  CharacterName: "Franco",
  ClassLevel: "guerrero lvl 1",
  Background: "Noble",
  ExperiencePoints: "0",
  STRscore: "15",
  DEXscore: "15",
  CONscore: "14",
  INTscore: "9",
  WISscore: "10",
  CHAscore: "12",
  STRbonus: "2",
  DEXbonus: "2",
  CONbonus: "2",
  INTbonus: "-1",
  WISbonus: "0",
  CHAbonus: "1",
  ProfBonus: "2",
  STRsave: "4",
  DEXsave: "2",
  CONsave: "4",
  INTsave: "-1",
  WISsave: "0",
  CHAsave: "1",
  Athletics: "4",
  History: "1",
  Perception: "2",
  Persuasion: "3",
  Survival: "2",
  Stealth: "2",
  PWP: "12",
  Init: "+2",
  Speed: "30",
  HPMax: "12",
  CurrentHP: "12",
  TempHP: "0",
  AC: "CA",
  ACworn: "16",
  ArmorWorn: "Armadura de cuero tachonado",
  Attack1: "Espada Larga",
  AtkBonus1: "+5",
  Damage1: "1d8+3 corte",
  Attack2: "Arco Largo",
  AtkBonus2: "+5",
  Damage2: "1d8+3 perfo.",
  Attack3: "Ataque desarmado",
  AtkBonus3: "+3",
  Damage3: "1 contundente",
  Copper: "12",
  Equipment: ["Espadas Duales.", "Daga.", "", "Una cuerda"].join("\n"),
  AttacksSpellsMisc: "Cantico elfo: Luz",
  Spells1014: "Luz",
  "Spells 1015": "",
};
const competenciasFranco = [
  "STRsavePROF",
  "CONsavePROF",
  "athPROF",
  "histPROF",
  "perPROF",
  "persPROF",
  "survPROF",
];
const razas: [string[], string] = [["Enano de las Colinas", "Enano de las Montañas", "Alto Elfo"], "2"];

describe("importar la hoja de Franco", async () => {
  const { borrador, avisos } = await importarPdf(await hoja(franco, competenciasFranco, razas));
  const campos = avisos.map((a) => a.campo);

  it("arma el borrador con los números recalculados", () => {
    expect(borrador).toMatchObject({
      nombre: "Franco",
      raza: "Alto Elfo",
      clase: "guerrero",
      nivel: 1,
      atributos: { fue: 15, des: 15, con: 14, intel: 9, sab: 10, car: 12 },
      pvMax: 12,
      pvActual: 12,
      ca: 14,
      velocidad: 30,
      monedas: { cobre: 12, plata: 0, electro: 0, oro: 0, platino: 0 },
    });
    expect(borrador.competencias).toEqual([
      "salvacion:fue",
      "salvacion:con",
      "habilidad:atletismo",
      "habilidad:historia",
      "habilidad:percepcion",
      "habilidad:persuasion",
      "habilidad:supervivencia",
    ]);
    expect(borrador).toMatchObject({
      equipo: ["Espadas Duales.", "Daga.", "Una cuerda"],
      ataques: [
        "Espada Larga: +5, 1d8+3 corte",
        "Arco Largo: +5, 1d8+3 perfo.",
        "Ataque desarmado: +3, 1 contundente",
        "Cantico elfo: Luz",
      ],
      conjuros: ["Luz"],
    });
  });

  it("marca la CA y los ataques que no cuadran", () => {
    expect(avisos.find((a) => a.campo === "Clase de armadura")).toMatchObject({
      enHoja: "16",
      calculado: "14",
    });
    expect(campos).toEqual(
      expect.arrayContaining([
        "Ataque: Espada Larga",
        "Daño: Espada Larga",
        "Ataque: Arco Largo",
        "Daño: Arco Largo",
        "Ataque: Ataque desarmado",
      ]),
    );
  });

  it("no marca lo que está bien: modificadores, salvaciones, habilidades, PV", () => {
    expect(campos.filter((c) => !c.startsWith("Ataque:") && !c.startsWith("Daño:"))).toEqual([
      "Clase de armadura",
    ]);
  });
});

describe("casos borde", () => {
  it("detecta una habilidad mal sumada y reconoce la pericia", async () => {
    const { borrador, avisos } = await importarPdf(
      await hoja({ ...franco, Athletics: "6", Survival: "5" }, competenciasFranco),
    );
    expect(borrador.competencias).toContain("pericia:atletismo");
    expect(avisos.find((a) => a.campo === "Habilidad supervivencia")).toMatchObject({
      enHoja: "+5",
      calculado: "+2",
    });
  });

  it("si faltan datos imprescindibles, lo dice con claridad", async () => {
    await expect(
      importarPdf(await hoja({ ...franco, STRscore: "", ClassLevel: "guerrero" })),
    ).rejects.toThrow(/le falta o tiene mal: clase y nivel.*Fuerza/);
  });

  it("PV fuera de lo posible para la clase: avisa y usa el promedio", async () => {
    const { borrador, avisos } = await importarPdf(
      await hoja({ ...franco, HPMax: "30" }, competenciasFranco),
    );
    expect(borrador.pvMax).toBe(12);
    expect(avisos.find((a) => a.campo === "PV máximos")).toMatchObject({ enHoja: "30", calculado: "12" });
  });

  it("raza vacía o ilegible: queda vacía y avisa", async () => {
    const { borrador, avisos } = await importarPdf(await hoja(franco, competenciasFranco));
    expect(borrador.raza).toBe("");
    expect(avisos.map((a) => a.campo)).toContain("Raza");
  });

  it("rechaza archivos que no son PDF, PDF sin campos y PDF enormes", async () => {
    await expect(importarPdf(new TextEncoder().encode("hola"))).rejects.toThrow(/no es un PDF/);
    const vacio = await PDFDocument.create();
    vacio.addPage();
    await expect(importarPdf(await vacio.save())).rejects.toThrow(/no tiene campos de formulario/);
    await expect(importarPdf(new Uint8Array(MAX_BYTES_PDF + 1))).rejects.toThrow(ErrorImportacion);
    const roto = new TextEncoder().encode("%PDF-1.7 esto no es un pdf de verdad");
    await expect(importarPdf(roto)).rejects.toThrow(/roto o protegido/);
  });
});
