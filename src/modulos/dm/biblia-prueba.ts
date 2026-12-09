// Biblia fija para los tests del DM.
import { tirarIngredientes } from "@/modulos/campania";
import { db } from "@/modulos/db";
import type { Biblia } from "./biblia";

export const bibliaDePrueba: Biblia = {
  titulo: "La sal y la niebla",
  premisa: "En Puerto Grisal desaparecen viajeros. Nadie quiere hablar del faro.",
  lugarInicial: { nombre: "Puerto Grisal", descripcion: "Pueblo de pescadores sobre acantilados." },
  villano: {
    nombre: "Maese Orvil",
    quiere: "Revivir a su hija",
    metodo: "Roba viajeros",
    secreto: "Es el farero",
  },
  actos: [
    { titulo: "La niebla", objetivo: "Descubrir quién se lleva a los viajeros", escenas: ["El muelle"] },
  ],
  pnj: [{ nombre: "Tala", rol: "Tabernera", quiere: "Que vuelva su hermano", secreto: "Vio al farero" }],
  encuentros: [{ nombre: "Emboscada", lugar: "Camino", monstruos: "3 zombis", dificultad: "media" }],
  secretos: ["El faro no tiene luz desde hace un mes"],
  giro: "La hija está viva",
};

/** Le da mundo a una campaña de prueba, para que el DM no tenga que generarlo. */
export async function guardarBibliaDePrueba(campaniaId: string) {
  const sql = db();
  await sql`insert into campania_secreto ${sql({
    campania_id: campaniaId,
    ingredientes: sql.json(tirarIngredientes(1)),
    biblia: sql.json(bibliaDePrueba),
  })}`;
}
