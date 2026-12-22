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
      equipo: ["Espadas Duales.", "Daga.", "Una cuerda", "Armadura de cuero tachonado"],
      puesto: { armadura: "Armadura de cuero tachonado", escudo: null },
      ataques: [
        "Espada Larga: +4, 1d8+2 cortante",
        "Arco Largo: +4, 1d8+2 perforante",
        "Ataque desarmado: +4, 1+2 contundente",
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
  it("detecta una habilidad mal sumada y reconoce la pericia de las clases que la tienen", async () => {
    const con = async (ClassLevel: string) =>
      importarPdf(await hoja({ ...franco, ClassLevel, Athletics: "6", Survival: "5" }, competenciasFranco));
    expect((await con("pícaro 1")).borrador.competencias).toContain("pericia:atletismo");
    const { borrador, avisos } = await con("guerrero 1");
    expect(borrador.competencias).not.toContain("pericia:atletismo");
    expect(avisos.find((a) => a.campo === "Habilidad atletismo")).toMatchObject({ calculado: "+4" });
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

  it("multiclase: la primera es con la que empezó y los PV salen del dado de cada una", async () => {
    const multi = { ...franco, HPMax: "38", CurrentHP: "38", "Spells 1": "Escudo" };
    const r = await importarPdf(
      await hoja({ ...multi, ClassLevel: "Guerrero 3 / Mago 2", ProfBonus: "3" }, competenciasFranco),
    );
    expect(r.borrador).toMatchObject({
      clase: "guerrero",
      nivel: 5,
      otrasClases: [{ clase: "mago", nivel: 2, subclase: null }],
      pvMax: 38, // 12 + 2 niveles de d10 y 2 de d6, con +2 de Constitución
      conjuros: ["Luz (truco, mago)", "Escudo (mago)"],
    });
    expect(r.avisos.map((a) => a.campo)).not.toContain("Puntos de golpe");
    // El máximo es 12 + 24 + 16 = 52.
    const alto = await importarPdf(
      await hoja({ ...multi, HPMax: "53", ClassLevel: "Guerrero 3 / Mago 2" }, competenciasFranco),
    );
    expect(alto.borrador.pvMax).toBe(40);
    for (const ClassLevel of ["Guerrero 3 / Mago", "Guerrero 3 / Guerrero 2", "Guerrero 3 / Artífice 2"])
      await expect(importarPdf(await hoja({ ...franco, ClassLevel }))).rejects.toThrow(ErrorImportacion);
  });

  it("no deja traer poderes, armas, conjuros ni objetos inventados, y dice por qué", async () => {
    const { borrador, avisos } = await importarPdf(
      await hoja(
        {
          ...franco,
          Attack2: "Rayo de la muerte",
          AtkBonus2: "+20",
          Damage2: "10d10",
          Attack3: "Daga +3",
          AtkBonus3: "+9",
          Damage3: "1d4+7",
          AttacksSpellsMisc: "Patada sísmica 8d8\nJuro proteger al rey",
          FeaturesTraits: "Inmortal: no puedo morir\nVisión en la oscuridad",
          Equipment: "Cuerda\nEspada larga +3\nAnillo que otorga deseos\nPistola\nSímbolo sagrado",
          "Spells 1": "Bola de fuego",
          "Spells 2": "Rayo de chocolate",
          ArmorWorn: "Armadura de los dioses",
          ACworn: "30",
          Gold: "900000",
          Speed: "200",
        },
        [...competenciasFranco, "DEXsavePROF"],
        razas,
      ),
    );
    expect(borrador).toMatchObject({
      ataques: ["Espada Larga: +4, 1d8+2 cortante", "Daga: +4, 1d4+2 perforante", "Juro proteger al rey"],
      rasgos: ["Visión en la oscuridad"],
      equipo: ["Cuerda", "Símbolo sagrado"],
      conjuros: ["Luz"], // el truco de alto elfo
      ca: 12,
      velocidad: 30,
      monedas: { oro: 250, cobre: 0 },
    });
    expect(borrador.competencias.filter((c) => c.startsWith("salvacion:"))).toEqual([
      "salvacion:fue",
      "salvacion:con",
    ]);
    expect(avisos.map((a) => a.campo)).toEqual(
      expect.arrayContaining([
        "Ataque: Rayo de la muerte",
        "Rasgo: Inmortal: no puedo morir",
        "Equipo: Pistola",
        "Conjuro: Bola de fuego",
        "Conjuro: Rayo de chocolate",
        "Armadura",
        "Monedas",
        "Velocidad",
      ]),
    );
  });

  it("los números imposibles que eligió el jugador se corrigen en el PDF, no se adivinan", async () => {
    const con = async (cambios: Record<string, string>, marcados = competenciasFranco) =>
      importarPdf(await hoja({ ...franco, ...cambios }, marcados));
    await expect(con({ STRscore: "30" })).rejects.toThrow(/pasar de 20: revisá Fuerza/);
    const todo20 = { STRscore: "20", DEXscore: "20", CONscore: "20", INTscore: "20", WISscore: "20" };
    await expect(con(todo20)).rejects.toThrow(/suman 112/);
    await expect(con({ ClassLevel: "Dios 1" })).rejects.toThrow(/clase del manual/);
    const muchas = ["acroPROF", "arcanaPROF", "decepPROF", "stealthPROF"];
    await expect(con({}, [...competenciasFranco, ...muchas])).rejects.toThrow(/9 habilidades/);
    const trucos = ["Luz", "Mano de mago", "Mensaje", "Amigos", "Remendar", "Toque gélido", "Resistencia"];
    const mago = {
      ClassLevel: "Mago 1",
      HPMax: "8",
      ...Object.fromEntries(trucos.map((x, i) => [`Spells ${i}`, x])),
    };
    await expect(
      con({ ...mago, "Spells 7": "Prestidigitación", "Spells 8": "Saeta de fuego" }),
    ).rejects.toThrow(/8 trucos/);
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
