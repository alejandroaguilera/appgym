import type { ExerciseContext } from "@/lib/db/types";

export const BLOCK_ESTADO_LABEL: Record<string, string> = {
  BORRADOR: "Borrador",
  ACTIVO: "Activo",
  COMPLETADO: "Completado",
  ARCHIVADO: "Archivado",
};

function rango(min: number, max: number | null): string {
  return max != null && max !== min ? `${min}-${max}` : `${min}`;
}

export function unidadRepsCorta(unidadReps: "REPS" | "SEGUNDOS"): string {
  return unidadReps === "SEGUNDOS" ? "seg" : "reps";
}

// "10-12 reps", "30-45 seg" o, con rangos distintos por serie (Fase 2),
// "4-6 → 20 reps". Series consecutivas con el mismo rango se muestran una vez.
export function formatRepsRange(
  exercise: Pick<ExerciseContext, "repsMin" | "repsMax" | "unidadReps" | "repsPorSerie">
): string {
  const { repsMin, repsMax, unidadReps, repsPorSerie } = exercise;
  const unidad = unidadRepsCorta(unidadReps);
  if (repsPorSerie && repsPorSerie.length > 0) {
    const tramos: string[] = [];
    for (const r of repsPorSerie) {
      const t = rango(r.min, r.max);
      if (tramos[tramos.length - 1] !== t) tramos.push(t);
    }
    return `${tramos.join(" → ")} ${unidad}`;
  }
  return `${rango(repsMin, repsMax)} ${unidad}`;
}

// RIR 0 se dice "al fallo": es como lo escribe el programa y evita leer un
// cero como "sin dato". Con RIR por serie: "RIR 1 → al fallo".
export function formatRirValor(rir: number): string {
  return rir === 0 ? "al fallo" : `RIR ${rir}`;
}

export function formatRir(
  exercise: Pick<ExerciseContext, "rirObjetivo" | "rirPorSerie">
): string | null {
  const { rirObjetivo, rirPorSerie } = exercise;
  if (rirPorSerie && rirPorSerie.length > 0) {
    const tramos: string[] = [];
    for (const r of rirPorSerie) {
      const t = formatRirValor(r);
      if (tramos[tramos.length - 1] !== t) tramos.push(t);
    }
    return tramos.join(" → ");
  }
  return rirObjetivo != null ? formatRirValor(rirObjetivo) : null;
}

function mmss(seg: number): string {
  const min = Math.floor(seg / 60);
  const resto = seg % 60;
  return `${min}:${String(resto).padStart(2, "0")}`;
}

// Con tope: "1-2 min", "1:30-2:30 min". El mínimo es cuando avisa el
// temporizador; el máximo, hasta cuándo se puede estirar el descanso.
export function formatDescanso(descansoSeg: number, descansoMaxSeg?: number | null): string {
  if (descansoMaxSeg != null && descansoMaxSeg > descansoSeg) {
    if (descansoSeg % 60 === 0 && descansoMaxSeg % 60 === 0) return `${descansoSeg / 60}-${descansoMaxSeg / 60} min`;
    return `${mmss(descansoSeg)}-${mmss(descansoMaxSeg)} min`;
  }
  if (descansoSeg < 60) return `${descansoSeg} s`;
  if (descansoSeg % 60 === 0) return `${descansoSeg / 60} min`;
  return `${mmss(descansoSeg)} min`;
}

// Banda del score de recuperación, con los mismos cortes que la app del
// reloj de Alejandro: verde ≥ 67, amarillo 34-66, rojo ≤ 33.
export function bandaRecuperacion(pct: number): "verde" | "amarillo" | "rojo" {
  if (pct >= 67) return "verde";
  if (pct >= 34) return "amarillo";
  return "rojo";
}
