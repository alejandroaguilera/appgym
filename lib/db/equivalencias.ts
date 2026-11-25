import { getDB } from "./indexeddb";
import { newOutboxRecord } from "./outbox";

export type MotivoEquivalencia = "SIN_EQUIPO" | "OCUPADO" | "MOLESTIA" | "PREFERENCIA";
export type OrigenEquivalencia = "CHAT_IA" | "SUSTITUCION_MANUAL";

export interface NuevaEquivalencia {
  exerciseOrigenId: string;
  // null = lo que propuso la IA no está en el catálogo.
  exerciseSustitutoId: string | null;
  motivo: MotivoEquivalencia;
  origen: OrigenEquivalencia;
  preguntaUsuario?: string | null;
  respuestaIa?: string | null;
  propuestaFueraCatalogo?: string | null;
  sessionLogId?: string | null;
}

// La decisión de sustituir se toma en el gym, muchas veces sin señal. Por eso
// no es un fetch directo: entra al mismo outbox que las series, con un id
// generado aquí para que el alta sea idempotente si el evento se reintenta.
export async function guardarEquivalencia(datos: NuevaEquivalencia): Promise<string> {
  const id = crypto.randomUUID();
  const db = await getDB();
  await db.add("outbox", newOutboxRecord("POST", "/api/equivalencias", { id, ...datos }));
  return id;
}
