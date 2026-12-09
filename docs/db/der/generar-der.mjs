// Genera el DER en notación Chen (archivos .dot de Graphviz) desde un único modelo conceptual.
// Uso: node docs/db/der/generar-der.mjs  → escribe der-*.dot en esta carpeta.
// Notación: rectángulo = entidad, doble rectángulo = entidad débil, rombo = relación,
// doble rombo = relación identificadora, óvalo = atributo, subrayado = clave,
// doble óvalo = multivaluado, óvalo punteado = derivado, línea doble = participación total.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const k = (n) => ({ n, key: true });
const multi = (n) => ({ n, multi: true });
const der = (n) => ({ n, derived: true });
const comp = (n, ...parts) => ({ n, parts });

const entidades = {
  perfil: { label: "Perfil", attrs: [k("id"), "nombre"] },
  campania: {
    label: "Campaña",
    attrs: [
      k("id"),
      "nombre",
      "codigo_sala",
      "semilla",
      "modo_muerte",
      "estado",
      "modelo_dm",
      "ingredientes",
      "biblia_mundo",
    ],
  },
  personaje: {
    label: "Personaje",
    attrs: [
      k("id"),
      "nombre",
      "raza",
      "clase",
      "subclase",
      "nivel",
      "xp",
      "trasfondo",
      "alineamiento",
      comp("caracteristicas", "fue", "des", "con", "int", "sab", "car"),
      comp("puntos_de_golpe", "pv_max", "pv_actual", "pv_temp"),
      comp("salvaciones_muerte", "exitos", "fallos"),
      "dados_golpe_usados",
      "ca",
      "velocidad",
      multi("competencias"),
      multi("idiomas"),
      multi("rasgos"),
      comp("monedas", "cobre", "plata", "electro", "oro", "platino"),
      "espacios_conjuro",
      "historia",
      "inspiracion",
      "estado",
      "origen",
      der("modificadores"),
      der("bono_competencia"),
      der("percepcion_pasiva"),
    ],
  },
  objeto: { label: "Objeto", attrs: [k("id"), "slug", "nombre", "tipo", "rareza", "precio", "datos"] },
  conjuro: { label: "Conjuro", attrs: [k("id"), "slug", "nombre", "nivel", "escuela", "datos"] },
  monstruo: { label: "Monstruo", attrs: [k("id"), "slug", "nombre", "valor_desafio", "tipo", "datos"] },
  sesion: { label: "Sesión", weak: true, attrs: [k("numero"), "iniciada_en", "terminada_en", "resumen"] },
  escena: { label: "Escena", weak: true, attrs: [k("orden"), "titulo", "resumen"] },
  turno: { label: "Turno", attrs: [k("id"), "estado", "mensajes_ia", "rondas", "error", "latido"] },
  mensaje: { label: "Mensaje", attrs: [k("id"), "autor_tipo", "contenido", "fecha"] },
  evento: { label: "Evento", attrs: [k("id"), "tipo", "actor", "tool_use_id", "datos", "fecha"] },
  hecho: { label: "Hecho", attrs: [k("id"), "texto", "importancia"] },
  combate: { label: "Combate", attrs: [k("id"), "estado", "ronda", "turno", multi("orden")] },
  participante: {
    label: "Participante",
    attrs: [
      k("id"),
      "nombre",
      "iniciativa",
      comp("pv", "actual", "maximo", "temp"),
      "ca",
      comp("posicion", "x", "y"),
      multi("condiciones"),
      "es_jefe",
      "fase",
    ],
  },
  mapa: { label: "Mapa", attrs: [k("id"), "semilla", "ancho", "alto", "celdas", "niebla"] },
  ubicacion: { label: "Ubicación", attrs: [k("id"), "nombre", "bioma", "descripcion", "visitada", "imagen"] },
  faccion: { label: "Facción", attrs: [k("id"), "nombre", "descripcion", "objetivo", "reputacion"] },
  pnj: {
    label: "PNJ",
    attrs: [k("id"), "nombre", "descripcion", "actitud", comp("voz", "voz_id", "tono", "velocidad"), "vivo"],
  },
  mision: { label: "Misión", attrs: [k("id"), "titulo", "descripcion", "tipo", "estado"] },
  votacion: { label: "Votación", attrs: [k("id"), "pregunta", multi("opciones"), "estado", "cierra_en"] },
};

// ends: [entidad, cardinalidad, total?]
const relaciones = [
  {
    id: "participa",
    label: "participa en",
    ends: [
      ["perfil", "N"],
      ["campania", "M"],
    ],
    attrs: ["rol", "fecha_union"],
  },
  {
    id: "dirige",
    label: "es dueño de",
    ends: [
      ["perfil", "1"],
      ["campania", "N", true],
    ],
  },
  {
    id: "controla",
    label: "controla",
    ends: [
      ["perfil", "1"],
      ["personaje", "N", true],
    ],
  },
  {
    id: "tiene_pj",
    label: "tiene",
    ends: [
      ["campania", "1"],
      ["personaje", "N", true],
    ],
  },
  {
    id: "posee",
    label: "posee",
    ends: [
      ["personaje", "N"],
      ["objeto", "M"],
    ],
    attrs: ["cantidad", "equipado"],
  },
  {
    id: "conoce",
    label: "conoce",
    ends: [
      ["personaje", "N"],
      ["conjuro", "M"],
    ],
    attrs: ["preparado"],
  },
  {
    id: "genera",
    label: "genera",
    ends: [
      ["campania", "1"],
      ["objeto", "N"],
    ],
  },
  {
    id: "se_juega",
    label: "se juega en",
    identifying: true,
    ends: [
      ["campania", "1"],
      ["sesion", "N", true],
    ],
  },
  {
    id: "se_divide",
    label: "se divide en",
    identifying: true,
    ends: [
      ["sesion", "1"],
      ["escena", "N", true],
    ],
  },
  {
    id: "ocurre_en",
    label: "ocurre en",
    ends: [
      ["escena", "N"],
      ["ubicacion", "1"],
    ],
  },
  {
    id: "ejecuta",
    label: "ejecuta",
    ends: [
      ["campania", "1"],
      ["turno", "N", true],
    ],
  },
  {
    id: "procesa",
    label: "procesa",
    ends: [
      ["turno", "1"],
      ["mensaje", "N"],
    ],
  },
  {
    id: "registra_msg",
    label: "registra",
    ends: [
      ["campania", "1"],
      ["mensaje", "N", true],
    ],
  },
  {
    id: "incluye_msg",
    label: "incluye",
    ends: [
      ["escena", "1"],
      ["mensaje", "N"],
    ],
  },
  {
    id: "escribe",
    label: "escribe",
    ends: [
      ["personaje", "1"],
      ["mensaje", "N"],
    ],
  },
  {
    id: "recibe",
    label: "recibe en secreto",
    ends: [
      ["personaje", "1"],
      ["mensaje", "N"],
    ],
  },
  {
    id: "registra_ev",
    label: "registra",
    ends: [
      ["campania", "1"],
      ["evento", "N", true],
    ],
  },
  {
    id: "recuerda",
    label: "recuerda",
    ends: [
      ["campania", "1"],
      ["hecho", "N", true],
    ],
  },
  {
    id: "libra",
    label: "libra",
    ends: [
      ["campania", "1"],
      ["combate", "N", true],
    ],
  },
  {
    id: "desata",
    label: "desata",
    ends: [
      ["escena", "1"],
      ["combate", "N"],
    ],
  },
  {
    id: "se_libra_en",
    label: "se libra en",
    ends: [
      ["combate", "N"],
      ["mapa", "1"],
    ],
  },
  {
    id: "incluye_part",
    label: "incluye",
    ends: [
      ["combate", "1"],
      ["participante", "N", true],
    ],
  },
  {
    id: "es_pj",
    label: "es",
    ends: [
      ["participante", "N"],
      ["personaje", "1"],
    ],
  },
  {
    id: "es_mon",
    label: "es",
    ends: [
      ["participante", "N"],
      ["monstruo", "1"],
    ],
  },
  {
    id: "es_pnj",
    label: "es",
    ends: [
      ["participante", "N"],
      ["pnj", "1"],
    ],
  },
  {
    id: "tiene_mapa",
    label: "tiene",
    ends: [
      ["campania", "1"],
      ["mapa", "N", true],
    ],
  },
  {
    id: "representa",
    label: "representa",
    ends: [
      ["mapa", "N"],
      ["ubicacion", "1"],
    ],
  },
  {
    id: "contiene_ub",
    label: "contiene",
    ends: [
      ["ubicacion", "1 (padre)"],
      ["ubicacion", "N (hija)"],
    ],
  },
  {
    id: "tiene_ub",
    label: "tiene",
    ends: [
      ["campania", "1"],
      ["ubicacion", "N", true],
    ],
  },
  {
    id: "tiene_fac",
    label: "tiene",
    ends: [
      ["campania", "1"],
      ["faccion", "N", true],
    ],
  },
  {
    id: "tiene_pnj",
    label: "tiene",
    ends: [
      ["campania", "1"],
      ["pnj", "N", true],
    ],
  },
  {
    id: "milita",
    label: "milita en",
    ends: [
      ["pnj", "N"],
      ["faccion", "1"],
    ],
  },
  {
    id: "vive",
    label: "vive en",
    ends: [
      ["pnj", "N"],
      ["ubicacion", "1"],
    ],
  },
  {
    id: "vende",
    label: "vende",
    ends: [
      ["pnj", "N"],
      ["objeto", "M"],
    ],
    attrs: ["precio", "stock"],
  },
  {
    id: "tiene_mis",
    label: "tiene",
    ends: [
      ["campania", "1"],
      ["mision", "N", true],
    ],
  },
  {
    id: "personal",
    label: "tiene como personal",
    ends: [
      ["personaje", "1"],
      ["mision", "N"],
    ],
  },
  {
    id: "abre",
    label: "abre",
    ends: [
      ["campania", "1"],
      ["votacion", "N", true],
    ],
  },
  {
    id: "vota",
    label: "vota en",
    ends: [
      ["personaje", "N"],
      ["votacion", "M"],
    ],
    attrs: ["opcion"],
  },
];

const vistas = {
  general: { titulo: "DER general (solo claves)", entidades: Object.keys(entidades), soloClaves: true },
  nucleo: {
    titulo: "Núcleo: usuarios, campañas y personajes",
    entidades: ["perfil", "campania", "personaje", "objeto", "conjuro"],
  },
  partida: {
    titulo: "Partida: sesiones, memoria y combate",
    entidades: [
      "sesion",
      "escena",
      "turno",
      "mensaje",
      "evento",
      "hecho",
      "combate",
      "participante",
      "mapa",
      "monstruo",
    ],
    contexto: ["campania", "personaje", "ubicacion", "pnj"],
  },
  mundo: {
    titulo: "Mundo vivo",
    entidades: ["ubicacion", "faccion", "pnj", "mision", "votacion"],
    contexto: ["campania", "personaje", "objeto"],
  },
};

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const norm = (a) => (typeof a === "string" ? { n: a } : a);

function attrNodes(owner, attrs, out) {
  for (const raw of attrs) {
    const a = norm(raw);
    const id = `${owner}__${a.n}`;
    const style = ["filled", a.derived ? "dashed" : null].filter(Boolean).join(",");
    const label = a.key ? `<<u>${esc(a.n)}</u>>` : `"${esc(a.n)}"`;
    out.push(
      `  "${id}" [shape=ellipse, label=${label}, style="${style}", fillcolor="#ffffff"${a.multi ? ", peripheries=2" : ""}];`,
    );
    out.push(`  "${owner}" -- "${id}" [len=0.9];`);
    if (a.parts) attrNodes(id, a.parts, out);
  }
}

function vistaDot(nombre, v) {
  // contexto = entidades de otros módulos que se muestran en gris, sin atributos
  const full = new Set(v.entidades);
  const ghosts = new Set(v.contexto ?? []);
  const rels = relaciones.filter(
    (r) => r.ends.some(([e]) => full.has(e)) && r.ends.every(([e]) => full.has(e) || ghosts.has(e)),
  );
  const out = [
    `graph "${nombre}" {`,
    `  layout=neato; mode=major; overlap=prism; overlap_scaling=-4; sep="+8"; splines=true; outputorder=edgesfirst;`,
    `  label="${esc(v.titulo)}"; labelloc=t; fontsize=20; fontname="Helvetica";`,
    `  node [fontname="Helvetica", fontsize=11]; edge [fontname="Helvetica", fontsize=11];`,
  ];
  for (const e of [...full, ...ghosts]) {
    const def = entidades[e];
    const ghost = ghosts.has(e);
    out.push(
      `  "${e}" [shape=box, label="${esc(def.label)}", style=filled, fillcolor="${ghost ? "#e5e7eb" : "#cfe2ff"}", fontsize=13${def.weak ? ", peripheries=2" : ""}];`,
    );
    if (!ghost) attrNodes(e, v.soloClaves ? def.attrs.filter((a) => norm(a).key) : def.attrs, out);
  }
  for (const r of rels) {
    out.push(
      `  "${r.id}" [shape=diamond, label="${esc(r.label)}", style=filled, fillcolor="#fff3bf"${r.identifying ? ", peripheries=2" : ""}];`,
    );
    for (const [e, card, total] of r.ends) {
      out.push(
        `  "${r.id}" -- "${e}" [label="${card}", len=1.8${total ? ', color="black:invis:black"' : ""}];`,
      );
    }
    if (!v.soloClaves && r.attrs) attrNodes(r.id, r.attrs, out);
  }
  out.push("}");
  return out.join("\n");
}

const dir = dirname(fileURLToPath(import.meta.url));
for (const [nombre, v] of Object.entries(vistas)) {
  writeFileSync(join(dir, `der-${nombre}.dot`), vistaDot(nombre, v) + "\n");
  console.log(`der-${nombre}.dot`);
}
