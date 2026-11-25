import { z } from "zod";

export const equivalenciaCreateSchema = z.object({
  // UUID generado en el cliente: el alta viaja por el outbox y puede llegar
  // dos veces (drenado + reintento). Con id propio el segundo es un no-op.
  id: z.string().uuid(),
  exerciseOrigenId: z.string().min(1),
  exerciseSustitutoId: z.string().min(1).nullable(),
  motivo: z.enum(["SIN_EQUIPO", "OCUPADO", "MOLESTIA", "PREFERENCIA"]),
  // COACH no entra por aquí: esas las crea el MCP (ajustar_equivalencia).
  origen: z.enum(["CHAT_IA", "SUSTITUCION_MANUAL"]),
  // Mismo tope que un mensaje del chat (app/api/ai/equivalencia): lo que el
  // chat aceptó tiene que poder guardarse.
  preguntaUsuario: z.string().max(1200).nullable().optional(),
  respuestaIa: z.string().max(4000).nullable().optional(),
  propuestaFueraCatalogo: z.string().max(200).nullable().optional(),
  sessionLogId: z.string().nullable().optional(),
});

export type EquivalenciaCreateInput = z.infer<typeof equivalenciaCreateSchema>;
