// Client-side shapes mirroring the Prisma models that live in IndexedDB.
// Dates are stored as native Date objects (IndexedDB structured-clone supports them);
// they're serialized to ISO strings only when sent over the wire in lib/sync.

export type EstadoSessionLog = "EN_PROGRESO" | "COMPLETADA" | "ABANDONADA";
export type TipoSet = "TRABAJO" | "CALENTAMIENTO" | "DROPSET" | "FALLO";

export interface SessionLogRecord {
  id: string; // client UUID v4
  atletaId: string;
  scheduledSessionId: string | null;
  sessionTemplateId: string | null;
  iniciadaEn: Date;
  finalizadaEn: Date | null;
  estado: EstadoSessionLog;
  duracionActivaSeg: number | null;
  energia1a5: number | null;
  // Opcional: las sesiones guardadas en IndexedDB antes del Bloque 4 no lo
  // traen, y los eventos viejos del outbox tampoco.
  recuperacionPct?: number | null;
  suenoHorasPrevias: number | null;
  pesoCorporalKg: number | null;
  notas: string | null;
}

export interface SetLogRecord {
  id: string; // client UUID v4
  sessionLogId: string;
  exerciseId: string;
  numeroSerie: number;
  pesoKg: number;
  reps: number;
  rir: number | null;
  tipo: TipoSet;
  completadaEn: Date;
  descansoRealSeg: number | null;
  notas: string | null;
  molestiaFlag: boolean;
  molestiaZona: string | null;
  molestiaNivel1a10: number | null;
  // Técnicas de intensidad tras la última serie (§11). Opcionales por la
  // misma razón que recuperacionPct.
  repsExtra?: number | null;
  segundosExtra?: number | null;
  version: number;
  deleted?: boolean; // tombstone for local undo-after-sync
}

export interface PauseRecord {
  seq?: number; // autoIncrement
  sessionLogId: string;
  pausedAt: number; // epoch ms
  resumedAt: number | null;
}

export type RestTimerStatus = "running" | "paused" | "dismissed";

export interface RestTimerRecord {
  sessionLogId: string; // keyPath — one active rest timer per session
  exerciseId: string;
  templateExerciseId: string | null;
  startedAt: number; // epoch ms, absolute
  durationSec: number;
  // Tope del descanso cuando se prescribió en rango (§8.1). durationSec es el
  // mínimo, que es cuando suena el aviso.
  maxSec?: number | null;
  status: RestTimerStatus;
}

// Lo mínimo de un ejercicio del catálogo para poder sustituir por él dentro
// del ejecutor sin red: es lo que viaja en `sustitutos` y lo que devuelven
// /api/exercises y el chat de equivalencias.
export interface EjercicioOpcion {
  id: string;
  nombre: string;
  incrementoMinimoKg: number;
  grupoMuscularPrimario: string;
  unilateral?: boolean;
  videoUrl?: string | null;
}

export interface ExerciseContext {
  templateExerciseId: string | null; // null when added ad-hoc mid-session
  exerciseId: string;
  nombre: string;
  // Opcional: contextos guardados en IndexedDB antes de este campo no lo
  // tienen, y no hay migración de esquema local — nunca asumir presente.
  grupoMuscularPrimario?: string;
  notas: string | null;
  seriesObjetivo: number;
  repsMin: number;
  repsMax: number | null;
  unidadReps: "REPS" | "SEGUNDOS";
  rirObjetivo: number | null;
  descansoSeg: number;
  incrementoMinimoKg: number;
  condicion: string | null;
  esOpcional: boolean;
  // De dónde salió la línea: "coach" si vino de una prescripción semanal,
  // "plantilla" si es el plan base del bloque. Opcional por la misma razón que
  // grupoMuscularPrimario: los contextos ya guardados en IndexedDB no lo traen.
  origen?: "coach" | "plantilla";
  // ── Bloque 4 (Min-Max). Todo opcional: un contexto guardado en IndexedDB
  // antes de esta versión no trae ninguno de estos campos. ──
  videoUrl?: string | null;
  // Se registra el peso y las reps de UN lado; el volumen cuenta doble.
  unilateral?: boolean;
  rirPorSerie?: number[];
  repsPorSerie?: { min: number; max: number }[];
  descansoMaxSeg?: number | null;
  calentamientosMin?: number | null;
  calentamientosMax?: number | null;
  // Calentamientos que el atleta decidió no hacer (sólo vive en el cliente).
  calentamientosSaltados?: number;
  // Sustitutos prescritos por el coach, ya sin los no disponibles.
  sustitutos?: EjercicioOpcion[];
  tecnicaUltimaSerie?: "PARCIALES_ESTIRAMIENTO" | "DROP_SET" | "MYO_REPS" | "PAUSA_ESTATICA" | null;
  agrupacion?: string | null;
  // Si este renglón es una sustitución hecha en el ejecutor: el ejercicio que
  // estaba prescrito. Es el "origen" de la equivalencia que se registra.
  sustituidoDe?: { id: string; nombre: string } | null;
  objetivoHoy: { pesoSugerido: number | null; repsSugeridas: number | null; texto: string };
  desempenoAnterior: { pesoKg: number; reps: number; rir: number | null }[];
}

export interface SessionContextRecord {
  sessionLogId: string; // keyPath
  sessionTemplateId: string | null;
  nombreSesion: string;
  numeroSemana: number | null;
  exercises: ExerciseContext[];
}

export type OutboxMethod = "PUT" | "DELETE" | "POST";

export interface OutboxRecord {
  seq?: number; // autoIncrement, defines drain order
  eventId: string; // uuid, idempotency key echoed to the server
  method: OutboxMethod;
  url: string;
  body: unknown;
  timestampCliente: number; // epoch ms
  intentos: number;
  nextAttemptAt: number; // epoch ms
  permanentError: string | null;
}
