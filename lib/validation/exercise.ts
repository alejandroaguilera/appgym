import { z } from "zod";
import { GRUPOS_MUSCULARES } from "@/lib/muscle-groups";

export const PATRONES_MOVIMIENTO = [
  "EMPUJE_HORIZONTAL",
  "EMPUJE_VERTICAL",
  "JALON_HORIZONTAL",
  "JALON_VERTICAL",
  "DOMINANTE_RODILLA",
  "DOMINANTE_CADERA",
  "AISLAMIENTO",
  "CORE",
  "CORRECTIVO",
] as const;

export const EQUIPOS = ["BARRA", "MANCUERNA", "POLEA", "MAQUINA", "PESO_CORPORAL", "BANDA"] as const;

// Alta de ejercicio: la usa el importador de planes (scripts/plan-import.ts)
// cuando el plan editado por fuera trae un ejercicio que todavía no está en el
// catálogo. Sin esto, cada ejercicio nuevo obligaba a entrar a la base a mano.
export const exerciseCreateSchema = z.object({
  nombre: z.string().min(1),
  grupoMuscularPrimario: z.enum(GRUPOS_MUSCULARES),
  patronMovimiento: z.enum(PATRONES_MOVIMIENTO),
  equipo: z.enum(EQUIPOS),
  alias: z.array(z.string()).default([]),
  gruposSecundarios: z.array(z.string()).default([]),
  unilateral: z.boolean().default(false),
  incrementoMinimoKg: z.number().positive().default(2.5),
  instrucciones: z.string().nullable().optional(),
  videoUrl: z.string().nullable().optional(),
});

export type ExerciseCreateInput = z.infer<typeof exerciseCreateSchema>;

export const exercisePatchSchema = z.object({
  nombre: z.string().min(1).optional(),
  grupoMuscularPrimario: z.enum(GRUPOS_MUSCULARES).optional(),
  gruposSecundarios: z.array(z.string()).optional(),
  instrucciones: z.string().nullable().optional(),
  videoUrl: z.string().nullable().optional(),
});

export type ExercisePatchInput = z.infer<typeof exercisePatchSchema>;
