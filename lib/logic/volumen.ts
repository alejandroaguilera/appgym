// Las series de calentamiento no cuentan para volumen ni PRs (spec §5.7/§6.2).
// Este where-fragment y la suma se repetían en dashboard-stats, closeSession y
// (con esta ronda) el listado de sesiones — centralizados aquí.
//
// OJO: "no calentamiento" incluye las bajadas de un drop set (tipo DROPSET).
// Es el filtro correcto para TONELAJE y para "esta sesión tiene trabajo real",
// pero no para CONTAR series ni para PRs: para eso está SET_DE_TRABAJO.
export const SET_NO_CALENTAMIENTO = { tipo: { not: "CALENTAMIENTO" } } as const;

// Qué es "una serie de trabajo" (Bloque 4, §11). Las bajadas de un drop set
// suman tonelaje pero no son una serie más del plan ni compiten por PRs: si
// lo hicieran, un aislamiento 2 × 12 con drop set contaría 4 series y la
// adherencia y el conteo del coach saldrían inflados.
export const TIPOS_SERIE_DE_TRABAJO = ["TRABAJO", "FALLO"] as const;
export const SET_DE_TRABAJO: { tipo: { in: ("TRABAJO" | "FALLO")[] } } = { tipo: { in: ["TRABAJO", "FALLO"] } };

export function esSerieDeTrabajo(tipo: string): boolean {
  return tipo === "TRABAJO" || tipo === "FALLO";
}

export interface SetParaVolumen {
  pesoKg: number;
  reps: number;
  // En un ejercicio unilateral se registra el peso de UN lado y las reps de
  // UN lado, así que el trabajo real es el doble (Bloque 4, §8.3). Opcional
  // para que un llamador que no cargó el ejercicio siga compilando — pero
  // entonces cuenta sencillo, así que todo cálculo de volumen debe traerlo.
  exercise?: { unilateral?: boolean | null } | null;
}

export function volumenSetKg(s: SetParaVolumen): number {
  return s.pesoKg * s.reps * (s.exercise?.unilateral ? 2 : 1);
}

export function sumVolumenKg(sets: SetParaVolumen[]): number {
  return sets.reduce((sum, s) => sum + volumenSetKg(s), 0);
}

interface SetConGrupo extends SetParaVolumen {
  exercise: { grupoMuscularPrimario: string; unilateral?: boolean | null };
}

// Compartido por dashboard-stats (histórico total) y el resumen de
// historial/entrenamiento (mismo cálculo, mismo alcance histórico total) —
// antes vivía duplicado como un loop inline en la ruta de dashboard-stats.
export function computeVolumenPorGrupo(sets: SetConGrupo[]): Map<string, number> {
  const volumenPorGrupo = new Map<string, number>();
  for (const s of sets) {
    const grupo = s.exercise.grupoMuscularPrimario;
    volumenPorGrupo.set(grupo, (volumenPorGrupo.get(grupo) ?? 0) + volumenSetKg(s));
  }
  return volumenPorGrupo;
}

export interface GrupoVolumen {
  grupo: string;
  volumenKg: number;
}

// Grupo con más (o, invertido, menos) volumen entre los que YA tienen al
// menos una serie registrada — no puede detectar grupos nunca entrenados
// (haría falta cruzar contra el catálogo completo de familias musculares).
export function pickGrupoExtremo(
  volumenPorGrupo: Map<string, number>,
  tipo: "max" | "min"
): GrupoVolumen | null {
  let resultado: GrupoVolumen | null = null;
  for (const [grupo, volumenKg] of volumenPorGrupo) {
    const mejor =
      !resultado || (tipo === "max" ? volumenKg > resultado.volumenKg : volumenKg < resultado.volumenKg);
    if (mejor) resultado = { grupo, volumenKg };
  }
  return resultado;
}
