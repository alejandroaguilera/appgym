import { z } from "zod";

export const sessionLogSchema = z.object({
  id: z.string().uuid(),
  atletaId: z.string(),
  scheduledSessionId: z.string().nullable(),
  sessionTemplateId: z.string().nullable(),
  iniciadaEn: z.string().datetime(),
  finalizadaEn: z.string().datetime().nullable(),
  estado: z.enum(["EN_PROGRESO", "COMPLETADA", "ABANDONADA"]),
  duracionActivaSeg: z.number().int().nullable(),
  energia1a5: z.number().int().min(1).max(5).nullable(),
  // Opcional además de nullable: un evento encolado en el outbox por una
  // versión anterior de la app no trae el campo, y rechazarlo con 400 lo
  // dejaría como error permanente (la sesión nunca sincronizaría).
  recuperacionPct: z.number().int().min(0).max(100).nullable().optional(),
  suenoHorasPrevias: z.number().nullable(),
  pesoCorporalKg: z.number().nullable(),
  notas: z.string().nullable(),
});

export type SessionLogInput = z.infer<typeof sessionLogSchema>;
