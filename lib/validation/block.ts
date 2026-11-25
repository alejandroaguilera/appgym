import { z } from "zod";

export const templateExerciseSchema = z.object({
  id: z.string().optional(),
  exerciseId: z.string(),
  orden: z.number().int(),
  seriesObjetivo: z.number().int().min(1),
  repsMin: z.number().int().min(1),
  repsMax: z.number().int().nullable(),
  unidadReps: z.enum(["REPS", "SEGUNDOS"]).default("REPS"),
  rirObjetivo: z.number().int().min(0).max(4).nullable(),
  descansoSeg: z.number().int().min(0),
  notas: z.string().nullable().optional(),
  agrupacion: z.string().nullable().optional(),
  esOpcional: z.boolean().default(false),
  condicion: z.string().nullable().optional(),
  // Prescripción Min-Max (Bloque 4). El editor manual de bloques no tiene
  // controles para esto: lo recibe del GET y lo devuelve intacto, para que
  // guardar un bloque a mano no borre lo que el coach prescribió por MCP.
  rirPorSerie: z.array(z.number().int().min(0).max(4)).default([]),
  calentamientosMin: z.number().int().min(0).max(4).nullable().optional(),
  calentamientosMax: z.number().int().min(0).max(4).nullable().optional(),
  sustitutosIds: z.array(z.string()).max(3).default([]),
  descansoMaxSeg: z.number().int().min(0).nullable().optional(),
  tecnicaUltimaSerie: z
    .enum(["PARCIALES_ESTIRAMIENTO", "DROP_SET", "MYO_REPS", "PAUSA_ESTATICA"])
    .nullable()
    .optional(),
  repsPorSerie: z
    .array(z.object({ min: z.number().int().min(1), max: z.number().int().min(1) }))
    .nullable()
    .optional(),
});

type TemplateExerciseInput = z.infer<typeof templateExerciseSchema>;

// Los campos de un TemplateExercise tal como los escribe Prisma, compartido
// por POST y PUT de /api/blocks. Vivía copiado en las dos rutas; con los
// campos del Bloque 4 una copia desincronizada borraría prescripción.
export function templateExerciseData(te: TemplateExerciseInput) {
  return {
    exerciseId: te.exerciseId,
    orden: te.orden,
    seriesObjetivo: te.seriesObjetivo,
    repsMin: te.repsMin,
    repsMax: te.repsMax,
    unidadReps: te.unidadReps,
    rirObjetivo: te.rirObjetivo,
    descansoSeg: te.descansoSeg,
    notas: te.notas,
    agrupacion: te.agrupacion,
    esOpcional: te.esOpcional,
    condicion: te.condicion,
    rirPorSerie: te.rirPorSerie,
    calentamientosMin: te.calentamientosMin ?? null,
    calentamientosMax: te.calentamientosMax ?? null,
    sustitutosIds: te.sustitutosIds,
    descansoMaxSeg: te.descansoMaxSeg ?? null,
    tecnicaUltimaSerie: te.tecnicaUltimaSerie ?? null,
    repsPorSerie: te.repsPorSerie ?? undefined,
  };
}

export const sessionTemplateSchema = z.object({
  id: z.string().optional(),
  clave: z.string().min(1).max(1),
  nombre: z.string().min(1),
  orden: z.number().int(),
  notas: z.string().nullable().optional(),
  duracionEstimadaMin: z.number().int().nullable().optional(),
  templateExercises: z.array(templateExerciseSchema),
});

export const weekOverrideSchema = z.object({
  numeroSemana: z.number().int().min(1),
  deltaSeries: z.number().int().default(0),
  rirObjetivo: z.number().int().min(0).max(4).nullable(),
  nota: z.string().nullable().optional(),
});

export const blockSchema = z.object({
  nombre: z.string().min(1),
  fechaInicio: z.string(),
  fechaFin: z.string(),
  estado: z.enum(["BORRADOR", "ACTIVO", "COMPLETADO", "ARCHIVADO"]).default("BORRADOR"),
  notas: z.string().nullable().optional(),
  sessionTemplates: z.array(sessionTemplateSchema),
  weekOverrides: z.array(weekOverrideSchema),
});

export type BlockInput = z.infer<typeof blockSchema>;
